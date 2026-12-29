import { sumidos } from "../routes/edu";
import { falaVeiculo } from "./veiculo";
import { randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { chmod, mkdir, readdir, rename, rm, stat, statfs } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";
import { createGzip } from "node:zlib";
import { and, eq, gte, inArray, isNotNull, lt, sql } from "drizzle-orm";
import { absencesTable, childrenTable, db, orgSessionsTable, orgsTable, passwordResetsTable, pool, routinesTable, sessionsTable, settingsTable, vansTable } from "@workspace/db";
import { addNotification, brTime, DEMO_DOMAIN, stillOnboard } from "../routes/elo";
import { planReminders } from "../routes/plano";
import { emailConfig, sendEmail } from "./email";
import { logger } from "./logger";
import { sendPushVan } from "./push";
import { deHoje, listaTrajetos, minutos, trajetoDeAgora, type Trajeto } from "./trajetos";

/**
 * Cuidados de rotina do ELO. O n8n chama de fora a cada 2 minutos; se ele parar, o servidor faz sozinho.
 * Cada rotina só roda quando está na hora dela, então chamar várias vezes não repete nada.
 */
type Feito = { em: string; ok: boolean; texto: string; ms: number };
const MIN = 60_000, HORA = 60 * MIN;
const uploads = () => path.resolve(process.env.STORAGE_DIR || "./data/uploads");
const pasta = () => path.join(uploads(), ".copias");
const semDemo = (email: string | null | undefined) => !!email && !email.endsWith(DEMO_DOMAIN);

async function le<T>(chave: string, vazio: T): Promise<T> {
  const [r] = await db.select().from(settingsTable).where(eq(settingsTable.key, chave));
  try { return r ? (JSON.parse(r.value) as T) : vazio; } catch { return vazio; }
}
const guarda = (chave: string, v: unknown) => db.insert(settingsTable).values({ key: chave, value: JSON.stringify(v) }).onConflictDoUpdate({ target: settingsTable.key, set: { value: JSON.stringify(v) } });

/** Avisa uma vez por dia sobre o mesmo assunto, mesmo se o servidor reiniciar. */
async function umaVez(chave: string, faz: () => Promise<unknown>) {
  const dia = brTime().date, antes = await le<{ dia: string; ja: string[] }>("infra:avisos", { dia, ja: [] });
  const hoje = antes.dia === dia ? antes : { dia, ja: [] };
  if (hoje.ja.includes(chave)) return 0;
  // Anota só depois de enviar: se falhar no meio, tenta de novo no próximo minuto (cada família recebe uma vez só).
  await faz(); await guarda("infra:avisos", { dia, ja: [...hoje.ja, chave] }); return 1;
}

/** Cópia do banco inteiro, uma linha por registro, compactada. Guarda as 7 últimas, fora do alcance da internet. */
async function copia() {
  const dir = pasta(); await mkdir(dir, { recursive: true, mode: 0o700 });
  const nome = `elo-${brTime().date}.jsonl.gz`, tmp = path.join(dir, `.${randomUUID()}`), c = await pool.connect();
  let linhas = 0;
  try {
    // Uma transação só de leitura: todas as tabelas saem do mesmo instante.
    await c.query("begin isolation level repeatable read read only");
    const { rows: tabelas } = await c.query<{ tablename: string }>("select tablename from pg_tables where schemaname='public' order by 1");
    const tudo = async function* () {
      for (const { tablename } of tabelas) {
        yield `${JSON.stringify({ tabela: tablename })}\n`;
        await c.query(`declare lote no scroll cursor for select row_to_json(t)::text as l from "${tablename.replace(/"/g, '""')}" t`);
        for (;;) { const { rows } = await c.query<{ l: string }>("fetch 500 from lote"); if (!rows.length) break; linhas += rows.length; yield `${rows.map((r) => r.l).join("\n")}\n`; }
        await c.query("close lote");
      }
    };
    await pipeline(Readable.from(tudo()), createGzip(), createWriteStream(tmp, { mode: 0o600 }));
    await c.query("commit");
  } catch (e) { await c.query("rollback").catch(() => undefined); await rm(tmp, { force: true }); throw e; } finally { c.release(); }
  await rename(tmp, path.join(dir, nome)); await chmod(path.join(dir, nome), 0o600);
  const velhas = (await readdir(dir)).filter((f) => /^elo-\d{4}-\d\d-\d\d\.jsonl\.gz$/.test(f)).sort().slice(0, -7);
  for (const f of velhas) await rm(path.join(dir, f), { force: true });
  return `${linhas} registros guardados`;
}

async function limpeza() {
  const agora = new Date();
  const a = await db.delete(sessionsTable).where(lt(sessionsTable.expiresAt, agora)).returning({ id: sessionsTable.id });
  const b = await db.delete(orgSessionsTable).where(lt(orgSessionsTable.expiresAt, agora)).returning({ id: orgSessionsTable.id });
  const c = await db.delete(passwordResetsTable).where(and(isNotNull(passwordResetsTable.expiresAt), lt(passwordResetsTable.expiresAt, new Date(Date.now() - 7 * 24 * HORA)))).returning({ id: passwordResetsTable.id });
  return `${a.length + b.length + c.length} acessos vencidos apagados`;
}

/**
 * A família só recebe o aviso de atraso se este trajeto rodou no último dia marcado. Sem isso, férias, feriado e quem ainda
 * não usa o app todo dia virariam um aviso falso por manhã.
 */
function rodouDaUltimaVez(t: { dias: number[]; feitoEm: string | null }, dia: string) {
  if (!t.feitoEm) return false;
  for (let n = 1; n <= 7; n++) { const d = new Date(Date.parse(`${dia}T12:00:00Z`) - n * 24 * HORA); if (t.dias.includes(d.getUTCDay())) return t.feitoEm >= d.toISOString().slice(0, 10); }
  return false;
}
async function avisaFamilias(van: typeof vansTable.$inferSelect, t: Trajeto, emOutro: boolean, dia: string, faltam: { childId: number; period: string }[]) {
  const vao = t.kids.filter((id) => !faltam.some((f) => f.childId === id && (f.period === "dia" || f.period === t.sentido)));
  if (!vao.length) return;
  // Embarque marcado há pouco: ele está rodando, só não tocou em iniciar.
  const lidas = await db.select({ id: routinesTable.childId }).from(routinesTable).where(and(inArray(routinesTable.childId, vao), eq(routinesTable.vanId, van.id), eq(routinesTable.category, "transport"), gte(routinesTable.createdAt, new Date(Date.now() - 90 * MIN)))).limit(1);
  if (lidas.length) return;
  const O = falaVeiculo(van).O, quem = van.driverName.split(" ")[0], quando = t.sentido === "ida" ? "A ida" : "A volta";
  for (const k of await db.select().from(childrenTable).where(and(inArray(childrenTable.id, vao), eq(childrenTable.vanId, van.id))))
    await addNotification(k.familyId, `${O} de ${k.preferredName || k.name} ainda não saiu`, `${quando} das ${hhmm(t.hora)} não começou. ${emOutro ? `${quem} está em outro trajeto.` : `O motorista já recebeu o aviso.`} Quando sair, você recebe outro aviso.`, "van", `atraso:${t.id}:${k.id}:${dia}`, "/trajeto");
}

const hhmm = (h: string) => h.replace(":00", "h").replace(":", "h");
/** Ajuda no trajeto: lembra a hora de sair, avisa se não saiu e percebe quando a localização parou no caminho. */
async function trajetos() {
  const vans = (await db.select().from(vansTable)).filter((v) => !v.isDemo);
  const todos = await listaTrajetos(vans.map((v) => v.id)), { dia, min, lista: hoje } = deHoje(todos);
  const faltam = hoje.length ? await db.select().from(absencesTable).where(eq(absencesTable.date, dia)) : [];
  const orgs = new Map((await db.select().from(orgsTable)).map((o) => [o.id, o]));
  let n = 0;
  // Um veículo com problema não segura o aviso dos outros.
  for (const van of vans) try {
    const url = `/motorista/${van.code}`, meus = todos.filter((t) => t.vanId === van.id), vivo = trajetoDeAgora(van, meus);
    const rodando = !!vivo && van.trajetoId === vivo.t.id && !!van.sentidoAt && vivo.desde.getTime() === van.sentidoAt.getTime();
    for (const t of hoje.filter((x) => x.vanId === van.id)) {
      // Todo mundo faltando: não há o que lembrar.
      if (t.kids.every((id) => faltam.some((f) => f.childId === id && (f.period === "dia" || f.period === t.sentido)))) continue;
      if (rodando && vivo!.t.id === t.id) continue;
      const falta = minutos(t.hora) - min, nome = t.sentido === "ida" ? "Ida para a escola" : "Volta para casa", quantos = `${t.kids.length} ${t.kids.length === 1 ? "criança" : "crianças"}`;
      // O motorista é avisado antes da família: dá tempo de iniciar e ninguém se assusta à toa.
      const [lembra, atraso, familia] = t.sentido === "ida" ? [60, 30, 20] : [20, -5, -15];
      if (falta <= lembra && falta > atraso) n += await umaVez(`hora:${t.id}`, () => sendPushVan(van.id, { title: `${nome} às ${hhmm(t.hora)}`, body: `${quantos} neste trajeto. Toque para abrir e iniciar.`, url, tag: "trajeto" }));
      if (falta <= atraso && falta > atraso - 60) n += await umaVez(`atraso:${t.id}`, async () => {
        await sendPushVan(van.id, { title: `${nome} ainda não começou`, body: `Estava marcada para ${hhmm(t.hora)}. Toque para iniciar.`, url, tag: "trajeto" });
        const org = van.orgId ? orgs.get(van.orgId) : null;
        if (org?.active && semDemo(org.email)) await sendEmail(org.email, `${van.driverName}: trajeto das ${hhmm(t.hora)} não começou`, `${nome}, ${quantos}. O motorista ainda não iniciou no aplicativo. Vale ligar para ele.`).catch((err) => logger.warn({ err }, "E-mail de atraso falhou"));
      });
      if (falta <= familia && falta > familia - 60 && rodouDaUltimaVez(t, dia)) n += await umaVez(`atraso-pais:${t.id}`, () => avisaFamilias(van, t, rodando, dia, faltam));
    }
    // Criança a bordo e a localização parou de chegar: o celular fechou o app ou ficou sem sinal.
    const parado = van.locationAt ? Date.now() - van.locationAt.getTime() : Infinity;
    if (parado > 5 * MIN && parado < 60 * MIN && (await stillOnboard(van.id)).length) n += await umaVez(`gps:${van.id}:${van.locationAt!.getTime()}`, () => sendPushVan(van.id, { title: "A localização parou", body: `As famílias não estão vendo ${falaVeiculo(van).o}. Toque para abrir o ELO.`, url, tag: "gps" }));
  } catch (err) { logger.error({ err, van: van.id }, "Avisos do trajeto deste veículo falharam"); }
  return n ? `${n} avisos enviados` : "Tudo em dia";
}

/** Sexta à noite: como foi a semana de cada criança no transporte, só com o que foi lido de verdade. */
async function semanal() {
  const { date, time } = brTime(), d = new Date(`${date}T12:00:00Z`);
  if (d.getUTCDay() !== 5 || Number(time.slice(0, 2)) < 18) return "Sai na sexta à noite";
  const desde = new Date(d.getTime() - 4 * 24 * HORA).toISOString().slice(0, 10);
  const lidas = await db.select({ childId: routinesTable.childId, date: routinesTable.date }).from(routinesTable).where(and(eq(routinesTable.category, "transport"), gte(routinesTable.date, desde), isNotNull(routinesTable.vanId)));
  const dias = new Map<number, Set<string>>(); for (const r of lidas) dias.set(r.childId, (dias.get(r.childId) ?? new Set()).add(r.date));
  if (!dias.size) return "Ninguém usou o transporte nesta semana";
  const kids = await db.select().from(childrenTable).where(inArray(childrenTable.id, [...dias.keys()]));
  const faltas = await db.select().from(absencesTable).where(and(inArray(absencesTable.childId, kids.map((k) => k.id)), gte(absencesTable.date, desde)));
  for (const k of kids) {
    const n = dias.get(k.id)!.size, f = new Set(faltas.filter((x) => x.childId === k.id && x.date <= date).map((x) => x.date)).size;
    await addNotification(k.familyId, `A semana de ${k.preferredName || k.name}`, `${n} ${n === 1 ? "dia" : "dias"} de transporte${f ? ` e ${f} ${f === 1 ? "falta avisada" : "faltas avisadas"}` : ""}. Veja as viagens no Histórico.`, "summary", `semana:${k.id}:${date}`, "/rotina");
  }
  return `${kids.length} famílias avisadas`;
}

/** Nome, de quanto em quanto tempo e o que faz. */
const ROTINAS: { nome: string; titulo: string; cada: number; faz: () => Promise<string> }[] = [
  { nome: "trajetos", titulo: "Avisos do trajeto", cada: MIN, faz: trajetos },
  { nome: "renovacao", titulo: "Aviso de renovação do plano", cada: HORA, faz: async () => { await planReminders(); return "Planos conferidos"; } },
  { nome: "semana", titulo: "Resumo da semana para os pais", cada: HORA, faz: semanal },
  { nome: "educacao", titulo: "Celulares sem sinal no ELO Educação", cada: HORA, faz: sumidos },
  { nome: "copia", titulo: "Cópia de segurança", cada: 24 * HORA, faz: copia },
  { nome: "limpeza", titulo: "Limpeza de acessos vencidos", cada: 24 * HORA, faz: limpeza },
];

let andando: Promise<{ nome: string; ok: boolean; texto: string }[]> | null = null, chamada = 0;
/** Roda o que está na hora. Duas chamadas juntas fazem o trabalho uma vez só. */
export function rodaRotinas() {
  chamada = Date.now();
  return (andando ??= (async () => {
    const feitas: { nome: string; ok: boolean; texto: string }[] = [], ultimas = await le<Record<string, Feito>>("infra:rotinas", {});
    for (const r of ROTINAS) {
      const u = ultimas[r.nome], espera = u && !u.ok ? Math.min(r.cada, 10 * MIN) : r.cada;
      if (u && Date.now() - new Date(u.em).getTime() < espera - 5000) continue;
      const t0 = Date.now(); let ok = true, texto = "";
      try { texto = await r.faz(); } catch (err) { ok = false; texto = "Não terminou"; logger.error({ err, rotina: r.nome }, "Rotina falhou"); }
      ultimas[r.nome] = { em: new Date().toISOString(), ok, texto, ms: Date.now() - t0 };
      await guarda("infra:rotinas", ultimas); feitas.push({ nome: r.nome, ok, texto });
    }
    return feitas;
  })().finally(() => { andando = null; }));
}

/** O servidor assume quando ninguém de fora chama há 5 minutos. */
export function cuidaSozinho() {
  chamada = Date.now();
  setInterval(() => { if (Date.now() - chamada > 5 * MIN) rodaRotinas().then(() => { chamada = 0; }).catch((err) => logger.warn({ err }, "Rotinas falharam")); }, MIN).unref();
}

type Item = { nome: string; ok: boolean; texto: string };
const fora = new Map<string, { em: number; ok: boolean }>();
/** Serviço de fora: confere no máximo a cada 10 minutos. */
async function responde(nome: string, url: string) {
  const g = fora.get(nome); if (g && Date.now() - g.em < (g.ok ? 10 : 2) * MIN) return g.ok;
  const ok = await fetch(url, { signal: AbortSignal.timeout(8000) }).then((r) => { void r.body?.cancel(); return r.ok; }).catch(() => false);
  fora.set(nome, { em: Date.now(), ok }); return ok;
}

/** Como está o ELO agora. `grave`: o app parou para as pessoas. Sem nenhum dado de pessoa. */
export async function saude() {
  const itens: Item[] = [], t0 = Date.now();
  const banco = await Promise.race([db.execute(sql`select 1`).then(() => true, () => false), new Promise<boolean>((r) => setTimeout(() => r(false), 5000).unref())]), ms = Date.now() - t0;
  itens.push({ nome: "Banco de dados", ok: banco && ms < 1500, texto: !banco ? "Não respondeu" : ms < 1500 ? "Respondendo bem" : "Respondendo devagar" });
  const [disco, mapa, rotas, ultimas] = await Promise.all([
    mkdir(uploads(), { recursive: true }).then(() => statfs(uploads())).then((d) => Math.round((Number(d.bavail) / Number(d.blocks)) * 100)).catch(() => null),
    responde("mapa", "https://tiles.openfreemap.org/planet"), responde("rotas", `${(process.env.OSRM_URL || "https://router.project-osrm.org").replace(/\/$/, "")}/nearest/v1/driving/-38.5,-12.97?number=1`),
    banco ? le<Record<string, Feito>>("infra:rotinas", {}).catch(() => ({}) as Record<string, Feito>) : ({} as Record<string, Feito>),
  ]);
  const livre = Math.round((os.freemem() / os.totalmem()) * 100);
  itens.push({ nome: "Espaço em disco", ok: disco === null || disco >= 10, texto: disco === null ? "Sem leitura" : `${disco}% livre` }, { nome: "Memória", ok: livre >= 4, texto: `${livre}% livre` });
  itens.push({ nome: "Mapa", ok: mapa, texto: mapa ? "No ar" : "Fora do ar" }, { nome: "Cálculo de rotas", ok: rotas, texto: rotas ? "No ar" : "Fora do ar" });
  if (banco) for (const r of ROTINAS) {
    const u = ultimas[r.nome], idade = u ? Date.now() - new Date(u.em).getTime() : 0, atrasada = !!u && idade > r.cada + Math.max(15 * MIN, r.cada * 0.25);
    itens.push({ nome: r.titulo, ok: !u || (u.ok && !atrasada), texto: !u ? "Ainda não rodou" : !u.ok ? "Falhou, tenta de novo sozinha" : atrasada ? "Atrasada" : u.texto });
  }
  return { status: !banco ? "grave" : itens.every((i) => i.ok) ? "ok" : "alerta", quando: new Date().toISOString(), itens, rotinas: ultimas };
}
/** Para a tela do administrador: as cópias guardadas e o e-mail. */
export async function detalhes() {
  const nomes = (await readdir(pasta()).catch(() => [] as string[])).filter((f) => f.endsWith(".gz")).sort().reverse();
  return { copias: await Promise.all(nomes.map(async (f) => ({ dia: f.slice(4, 14), bytes: (await stat(path.join(pasta(), f))).size }))), email: !!(await emailConfig()), ligadoHa: Math.round(process.uptime()) };
}
