import { createHash, randomBytes, randomInt } from "node:crypto";
import { Router, type IRouter, type Request, type Response } from "express";
import { and, asc, desc, eq, gt, gte, inArray, lt, ne, or, sql } from "drizzle-orm";
import { childrenTable, db, eduAparelhosTable, eduAulasTable, eduCodigosTable, eduMinhasTable, eduPerfisTable, eduUsosTable, notificationsTable, usersTable, type EduApp, type EduErro, type EduEstado, type EduPergunta, type EduRegras } from "@workspace/db";
import { getSessionUserId, getUser } from "../lib/auth";
import { allowed, ipOf } from "../lib/limite";
import { sendPush } from "../lib/push";
import { avisaIphone } from "../lib/cartao";
import { emiteMudanca } from "../lib/vivo";

/**
 * ELO Educação. Os pais põem as regras; o celular da criança conta o tempo, bloqueia e dá a aula sozinho, até sem internet.
 * O aparelho pergunta de tempos em tempos (/edu/aparelho/sync): leva o que aconteceu e traz as regras novas.
 */
const router: IRouter = Router();
export const TEMAS = ["biblia", "familia", "valores", "emocoes", "dinheiro", "matematica", "portugues", "ciencias", "ingles", "logica", "digital", "crescer", "conversa", "protecao"], DA_TURMA = ["conversa", "protecao"];
const VALORES = ["honestidade", "respeito", "responsabilidade", "gratidao", "paciencia", "generosidade", "amizade", "gentileza"], MAX_MINHAS = 60;
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/, PACOTE = /^[A-Za-z][\w.]{1,150}$/, DIA = /^\d{4}-\d{2}-\d{2}$/;
const resumo = (s: string) => createHash("sha256").update(s).digest("hex");
const diaBahia = (d = new Date()) => new Date(d.getTime() - 3 * 3_600_000).toISOString().slice(0, 10);
const inteiro = (v: unknown, min: number, max: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : null);
const texto = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max) : "");
const anos = (nasc: string | null) => { if (!nasc) return null; const h = diaBahia(), a = Number(h.slice(0, 4)) - Number(nasc.slice(0, 4)); return h.slice(5) < nasc.slice(5) ? a - 1 : a; };
const padrao = (nasc: string | null): EduRegras => { const a = anos(nasc); return { uso: 30, aula: 5, limite: 120, dias: [0, 1, 2, 3, 4, 5, 6], inicio: "07:00", fim: "20:30", temas: [...TEMAS], turma: 1, faixa: a === null ? 1 : a <= 6 ? 0 : a <= 9 ? 1 : 2, apps: {} }; };

type Eu = { id: number; raiz: number; cuida: boolean };
async function eu(req: Request, res: Response): Promise<Eu | null> {
  const id = await getSessionUserId(req), u = id ? await getUser(id) : null;
  if (!u) { res.status(401).json({ error: "Sessão necessária" }); return null; }
  return { id: u.id, raiz: u.familyOwnerId ?? u.id, cuida: u.role === "caregiver" };
}
/** A criança é desta família? Para mudar regra, só os pais. */
async function filho(req: Request, res: Response, muda = false) {
  const p = await eu(req, res); if (!p) return null;
  if (muda && p.cuida) { res.status(403).json({ error: "Somente os pais podem fazer isso." }); return null; }
  const id = Number(req.params.childId);
  const [c] = Number.isInteger(id) && id > 0 && id < 2 ** 31 ? await db.select().from(childrenTable).where(and(eq(childrenTable.id, id), eq(childrenTable.familyId, p.raiz))) : [];
  if (!c) { res.status(404).json({ error: "Criança não encontrada" }); return null; }
  return { ...p, c };
}
async function perfil(c: { id: number; birthDate: string | null }) {
  const [p] = await db.select().from(eduPerfisTable).where(eq(eduPerfisTable.childId, c.id));
  if (p && !p.regras.turma) {
    const regras: EduRegras = { ...p.regras, temas: [...new Set([...p.regras.temas, ...DA_TURMA])], turma: 1 };
    await db.update(eduPerfisTable).set({ regras }).where(eq(eduPerfisTable.childId, c.id)); return { ...p, regras };
  }
  if (p) return p;
  await db.insert(eduPerfisTable).values({ childId: c.id, regras: padrao(c.birthDate) }).onConflictDoNothing();
  return (await db.select().from(eduPerfisTable).where(eq(eduPerfisTable.childId, c.id)))[0];
}
const familia = (raiz: number) => db.select({ id: usersTable.id, role: usersTable.role, prefs: usersTable.notifyPrefs }).from(usersTable).where(or(eq(usersTable.id, raiz), eq(usersTable.familyOwnerId, raiz)));
/** As telas abertas dos pais buscam de novo. */
const mudou = (raiz: number) => { familia(raiz).then((l) => l.forEach((p) => emiteMudanca(p.id))).catch(() => undefined); };
async function avisa(raiz: number, title: string, message: string) {
  await Promise.all((await familia(raiz)).filter((p) => p.role !== "caregiver").map(async (p) => {
    await db.insert(notificationsTable).values({ userId: p.id, title, message, type: "educacao", link: "/educacao" });
    if (p.prefs?.push === false) return; const a = { title, body: message, url: "/educacao", tag: "educacao" };
    sendPush(p.id, a).catch(() => undefined); avisaIphone(p.id, a).catch(() => undefined);
  }));
}

/** Um dia inteiro sem sinal: o celular pode estar desligado ou o ELO pode ter sido apagado dele. Avisa uma vez, até o aparelho voltar. */
export async function sumidos() {
  const l = await db.select().from(eduAparelhosTable).where(and(lt(eduAparelhosTable.vistoEm, new Date(Date.now() - 24 * 3_600_000)), sql`${eduAparelhosTable.estado}->>'sumiu' is null`)).limit(200);
  for (const a of l) {
    await db.update(eduAparelhosTable).set({ estado: { ...a.estado, sumiu: true } }).where(eq(eduAparelhosTable.id, a.id));
    const [k] = await db.select().from(childrenTable).where(eq(childrenTable.id, a.childId)); if (!k) continue;
    await avisa(k.familyId, "Celular sem sinal há um dia", `${a.nome}, de ${k.preferredName || k.name}, não fala com o ELO desde ontem. Ele pode estar desligado ou sem internet. Confira também se o ELO Educação continua instalado nele.`);
  }
  return l.length ? `${l.length} ${l.length === 1 ? "celular sem sinal" : "celulares sem sinal"}` : "Tudo em dia";
}

/* ---------- Pais ---------- */
router.get("/edu", async (req, res): Promise<void> => {
  const p = await eu(req, res); if (!p) return;
  const kids = await db.select().from(childrenTable).where(eq(childrenTable.familyId, p.raiz)).orderBy(asc(childrenTable.id));
  const ids = kids.map((k) => k.id), hoje = diaBahia();
  if (!ids.length) { res.json({ cuida: p.cuida, filhos: [] }); return; }
  const [perfis, aparelhos, usos, aulas] = await Promise.all([
    Promise.all(kids.map(perfil)),
    db.select().from(eduAparelhosTable).where(inArray(eduAparelhosTable.childId, ids)).orderBy(asc(eduAparelhosTable.id)),
    db.select({ childId: eduUsosTable.childId, s: sql<number>`sum(${eduUsosTable.segundos})::int` }).from(eduUsosTable).where(and(inArray(eduUsosTable.childId, ids), eq(eduUsosTable.dia, hoje))).groupBy(eduUsosTable.childId),
    db.select({ childId: eduAulasTable.childId, n: sql<number>`count(*)::int` }).from(eduAulasTable).where(and(inArray(eduAulasTable.childId, ids), gte(eduAulasTable.em, new Date(`${hoje}T03:00:00Z`)))).groupBy(eduAulasTable.childId),
  ]);
  res.json({
    cuida: p.cuida,
    filhos: kids.map((k, i) => ({
      id: k.id, nome: k.preferredName || k.name, foto: k.photoUrl, idade: anos(k.birthDate),
      regras: perfis[i].regras, pausado: perfis[i].pausado, extraAte: perfis[i].extraAte && perfis[i].extraAte > new Date() ? perfis[i].extraAte : null, temPin: !!perfis[i].pinHash,
      hoje: { segundos: usos.find((u) => u.childId === k.id)?.s ?? 0, aulas: aulas.find((a) => a.childId === k.id)?.n ?? 0 },
      aparelhos: aparelhos.filter((a) => a.childId === k.id).map((a) => ({ id: a.id, nome: a.nome, apps: a.apps, estado: a.estado, vistoEm: a.vistoEm })),
    })),
  });
});

router.put("/edu/:childId/regras", async (req, res): Promise<void> => {
  const f = await filho(req, res, true); if (!f) return;
  const atual = (await perfil(f.c)).regras, b = (req.body ?? {}) as Partial<EduRegras>, r: EduRegras = { ...atual };
  const uso = inteiro(b.uso, 1, 600), aula = inteiro(b.aula, 1, 120), limite = inteiro(b.limite, 0, 900), faixa = inteiro(b.faixa, 0, 2);
  if (uso !== null) r.uso = uso; if (aula !== null) r.aula = aula; if (limite !== null) r.limite = limite; if (faixa !== null) r.faixa = faixa;
  if (Array.isArray(b.dias)) r.dias = [...new Set(b.dias.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort();
  if (typeof b.inicio === "string" && HORA.test(b.inicio)) r.inicio = b.inicio;
  if (typeof b.fim === "string" && HORA.test(b.fim)) r.fim = b.fim;
  if (r.inicio >= r.fim) { res.status(400).json({ error: "A hora de terminar precisa ser depois da hora de começar." }); return; }
  if (Array.isArray(b.temas)) { r.temas = TEMAS.filter((t) => b.temas!.includes(t)); if (!r.temas.length) { res.status(400).json({ error: "Deixe pelo menos um tema ligado." }); return; } }
  if (["crista", "nossa", "nenhuma"].includes(String(b.fe))) r.fe = b.fe;
  if (Array.isArray(b.foco)) r.foco = TEMAS.filter((t) => b.foco!.includes(t));
  if (Array.isArray(b.valores)) r.valores = VALORES.filter((t) => b.valores!.includes(t));
  if (b.pronto === true) r.pronto = true;
  if (b.apps && typeof b.apps === "object" && !Array.isArray(b.apps)) r.apps = Object.fromEntries(Object.entries(b.apps).filter(([p, v]) => PACOTE.test(p) && ["livre", "diversao", "fechado"].includes(v)).slice(0, 600));
  await db.update(eduPerfisTable).set({ regras: r }).where(eq(eduPerfisTable.childId, f.c.id));
  mudou(f.raiz); res.json({ regras: r });
});

router.post("/edu/:childId/agora", async (req, res): Promise<void> => {
  const f = await filho(req, res, true); if (!f) return;
  await perfil(f.c);
  const acao = req.body?.acao, min = inteiro(req.body?.minutos, 1, 720) ?? 30;
  const v = acao === "bloquear" ? { pausado: true, extraAte: null } : acao === "liberar" ? { pausado: false, extraAte: new Date(Date.now() + min * 60_000) } : acao === "normal" ? { pausado: false, extraAte: null } : null;
  if (!v) { res.status(400).json({ error: "Ação desconhecida" }); return; }
  await db.update(eduPerfisTable).set(v).where(eq(eduPerfisTable.childId, f.c.id));
  mudou(f.raiz); res.json(v);
});

router.put("/edu/:childId/pin", async (req, res): Promise<void> => {
  const f = await filho(req, res, true); if (!f) return;
  const pin = String(req.body?.pin ?? "");
  if (!/^\d{4,6}$/.test(pin)) { res.status(400).json({ error: "O PIN tem de 4 a 6 números." }); return; }
  await perfil(f.c); const sal = randomBytes(8).toString("hex");
  await db.update(eduPerfisTable).set({ pinSal: sal, pinHash: resumo(sal + pin) }).where(eq(eduPerfisTable.childId, f.c.id));
  res.json({ ok: true });
});

const LETRAS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
router.post("/edu/:childId/codigo", async (req, res): Promise<void> => {
  const f = await filho(req, res, true); if (!f) return;
  if (!allowed(`edu-cod-${f.raiz}`, 30, 3_600_000)) { res.status(429).json({ error: "Muitos códigos em pouco tempo. Tente daqui a pouco." }); return; }
  const p = await perfil(f.c);
  if (!p.pinHash) { res.status(409).json({ error: "Crie primeiro o PIN dos pais." }); return; }
  await db.delete(eduCodigosTable).where(or(lt(eduCodigosTable.expiraEm, new Date()), eq(eduCodigosTable.childId, f.c.id)));
  const codigo = Array.from({ length: 6 }, () => LETRAS[randomInt(LETRAS.length)]).join(""), expiraEm = new Date(Date.now() + 15 * 60_000);
  await db.insert(eduCodigosTable).values({ codigo, childId: f.c.id, expiraEm });
  res.json({ codigo, expiraEm });
});

router.delete("/edu/:childId/aparelhos/:id", async (req, res): Promise<void> => {
  const f = await filho(req, res, true); if (!f) return;
  const id = Number(req.params.id);
  if (Number.isInteger(id) && id > 0 && id < 2 ** 31) await db.delete(eduAparelhosTable).where(and(eq(eduAparelhosTable.id, id), eq(eduAparelhosTable.childId, f.c.id)));
  mudou(f.raiz); res.json({ ok: true });
});

/* Aulas que a família escreve: servem para a religião e os valores da casa, do jeito dela. */
const varias = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\r/g, "").replace(/[\u0000-\u0009\u000b-\u001f]/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, max) : "");
function leMinha(b: Record<string, unknown>): { tema: string; titulo: string; texto: string; perguntas: EduPergunta[] } | string {
  const titulo = texto(b.titulo, 80), corpo = varias(b.texto, 1500), tema = String(b.tema);
  if (!TEMAS.includes(tema)) return "Escolha o tema da aula.";
  if (titulo.length < 2) return "Dê um nome para a aula.";
  if (corpo.length < 10) return "Escreva o texto da aula.";
  const perguntas = (Array.isArray(b.perguntas) ? b.perguntas.slice(0, 5) : []).map((x: Record<string, unknown>) => ({ p: texto(x?.p, 200), c: texto(x?.c, 100), e: (Array.isArray(x?.e) ? x.e : []).map((y: unknown) => texto(y, 100)).filter(Boolean).slice(0, 3) }));
  if (!perguntas.length) return "Escreva pelo menos uma pergunta.";
  for (const q of perguntas) { if (!q.p || !q.c || !q.e.length) return "Cada pergunta precisa da resposta certa e de pelo menos uma errada."; if (new Set([q.c, ...q.e].map((y) => y.toLowerCase())).size !== q.e.length + 1) return "As respostas de uma pergunta precisam ser diferentes."; }
  return { tema, titulo, texto: corpo, perguntas };
}
router.get("/edu/:childId/minhas", async (req, res): Promise<void> => {
  const f = await filho(req, res); if (!f) return;
  res.json(await db.select({ id: eduMinhasTable.id, tema: eduMinhasTable.tema, titulo: eduMinhasTable.titulo, texto: eduMinhasTable.texto, perguntas: eduMinhasTable.perguntas }).from(eduMinhasTable).where(eq(eduMinhasTable.childId, f.c.id)).orderBy(desc(eduMinhasTable.id)));
});
router.post("/edu/:childId/minhas", async (req, res): Promise<void> => {
  const f = await filho(req, res, true); if (!f) return;
  const v = leMinha(req.body ?? {}); if (typeof v === "string") { res.status(400).json({ error: v }); return; }
  const [n] = await db.select({ n: sql<number>`count(*)::int` }).from(eduMinhasTable).where(eq(eduMinhasTable.childId, f.c.id));
  if (n.n >= MAX_MINHAS) { res.status(409).json({ error: `São até ${MAX_MINHAS} aulas por criança. Apague uma para escrever outra.` }); return; }
  // A mesma aula pode servir para os irmãos.
  const irmaos = req.body?.todos === true ? await db.select({ id: childrenTable.id }).from(childrenTable).where(eq(childrenTable.familyId, f.raiz)) : [{ id: f.c.id }];
  await db.insert(eduMinhasTable).values(irmaos.map((k) => ({ childId: k.id, ...v })));
  mudou(f.raiz); res.status(201).json({ ok: true });
});
router.put("/edu/:childId/minhas/:id", async (req, res): Promise<void> => {
  const f = await filho(req, res, true); if (!f) return;
  const v = leMinha(req.body ?? {}), id = Number(req.params.id); if (typeof v === "string") { res.status(400).json({ error: v }); return; }
  const l = Number.isInteger(id) && id > 0 && id < 2 ** 31 ? await db.update(eduMinhasTable).set(v).where(and(eq(eduMinhasTable.id, id), eq(eduMinhasTable.childId, f.c.id))).returning({ id: eduMinhasTable.id }) : [];
  if (!l.length) { res.status(404).json({ error: "Aula não encontrada" }); return; }
  mudou(f.raiz); res.json({ ok: true });
});
router.delete("/edu/:childId/minhas/:id", async (req, res): Promise<void> => {
  const f = await filho(req, res, true); if (!f) return;
  const id = Number(req.params.id);
  if (Number.isInteger(id) && id > 0 && id < 2 ** 31) await db.delete(eduMinhasTable).where(and(eq(eduMinhasTable.id, id), eq(eduMinhasTable.childId, f.c.id)));
  mudou(f.raiz); res.json({ ok: true });
});

/** Como a criança está em cada matéria: 4 semanas, certas, erradas e o que ela errou. */
router.get("/edu/:childId/evolucao", async (req, res): Promise<void> => {
  const f = await filho(req, res); if (!f) return;
  const hoje = Date.parse(`${diaBahia()}T03:00:00Z`) + 86_400_000, desde = new Date(hoje - 28 * 86_400_000);
  const l = await db.select().from(eduAulasTable).where(and(eq(eduAulasTable.childId, f.c.id), gte(eduAulasTable.em, desde))).orderBy(desc(eduAulasTable.em)).limit(3000);
  const temas = TEMAS.map((tema) => {
    const a = l.filter((x) => x.tema === tema), soma = (q: typeof a) => ({ aulas: q.length, acertos: q.reduce((s, x) => s + x.acertos, 0), total: q.reduce((s, x) => s + x.total, 0) });
    return { tema, ...soma(a), minutos: Math.round(a.reduce((s, x) => s + x.segundos, 0) / 60), semanas: [3, 2, 1, 0].map((w) => soma(a.filter((x) => { const d = hoje - x.em.getTime(); return d > w * 7 * 86_400_000 && d <= (w + 1) * 7 * 86_400_000; }))),
      erros: a.flatMap((x) => x.erros.map((e) => ({ ...e, titulo: x.titulo, em: x.em }))).slice(0, 30), feitas: a.slice(0, 40).map((x) => ({ aula: x.aula, titulo: x.titulo, acertos: x.acertos, total: x.total, em: x.em })) };
  }).filter((t) => t.aulas);
  res.json({ temas });
});

router.get("/edu/:childId/relatorio", async (req, res): Promise<void> => {
  const f = await filho(req, res); if (!f) return;
  const n = req.query.dias === "30" ? 30 : 7, desde = diaBahia(new Date(Date.now() - (n - 1) * 86_400_000));
  const [usos, aulas, aparelhos] = await Promise.all([
    db.select().from(eduUsosTable).where(and(eq(eduUsosTable.childId, f.c.id), gte(eduUsosTable.dia, desde))),
    db.select().from(eduAulasTable).where(and(eq(eduAulasTable.childId, f.c.id), gte(eduAulasTable.em, new Date(`${desde}T03:00:00Z`)))).orderBy(desc(eduAulasTable.em)).limit(2000),
    db.select({ apps: eduAparelhosTable.apps }).from(eduAparelhosTable).where(eq(eduAparelhosTable.childId, f.c.id)),
  ]);
  const nomes = new Map(aparelhos.flatMap((a) => a.apps.map((x) => [x.p, x.n] as const))), porApp = new Map<string, number>();
  for (const u of usos) for (const [p, s] of Object.entries(u.apps)) porApp.set(p, (porApp.get(p) ?? 0) + s);
  const temas = new Map<string, { aulas: number; acertos: number; total: number }>();
  for (const a of aulas) { const t = temas.get(a.tema) ?? { aulas: 0, acertos: 0, total: 0 }; t.aulas++; t.acertos += a.acertos; t.total += a.total; temas.set(a.tema, t); }
  res.json({
    dias: Array.from({ length: n }, (_, i) => { const dia = diaBahia(new Date(Date.now() - (n - 1 - i) * 86_400_000)); return { dia, segundos: usos.filter((u) => u.dia === dia).reduce((s, u) => s + u.segundos, 0), aulas: aulas.filter((a) => diaBahia(a.em) === dia).length }; }),
    apps: [...porApp].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([p, segundos]) => ({ nome: nomes.get(p) ?? p, segundos })),
    temas: [...temas].map(([tema, t]) => ({ tema, ...t })).sort((a, b) => b.aulas - a.aulas),
    ultimas: aulas.slice(0, 20).map((a) => ({ titulo: a.titulo, tema: a.tema, acertos: a.acertos, total: a.total, em: a.em })),
  });
});

/* ---------- Celular da criança ---------- */
type Corpo = { versao?: unknown; dia?: unknown; estado?: Partial<EduEstado>; apps?: unknown; usos?: unknown; aulas?: unknown };
async function pacote(childId: number, aparelhoId: number, dia: string) {
  const [c] = await db.select().from(childrenTable).where(eq(childrenTable.id, childId)), p = await perfil(c);
  const [o] = await db.select({ s: sql<number>`coalesce(sum(${eduUsosTable.segundos}), 0)::int` }).from(eduUsosTable).where(and(eq(eduUsosTable.childId, childId), eq(eduUsosTable.dia, dia), ne(eduUsosTable.aparelhoId, aparelhoId)));
  const minhas = (await db.select().from(eduMinhasTable).where(eq(eduMinhasTable.childId, childId)).orderBy(asc(eduMinhasTable.id)).limit(MAX_MINHAS))
    .map((m) => ({ id: `minha-${m.id}`, t: m.tema, f: p.regras.faixa, n: m.titulo, c: m.texto.split(/\n+/).map((x) => x.trim()).filter(Boolean), q: m.perguntas.map((x) => ({ p: x.p, r: [x.c, ...x.e], e: `A resposta certa é: ${x.c}.` })) }));
  return { minhas, crianca: c.preferredName || c.name, regras: p.regras, pausado: p.pausado, extraAte: p.extraAte?.getTime() ?? 0, pin: p.pinHash ? { sal: p.pinSal, hash: p.pinHash } : null, outros: o?.s ?? 0, agora: Date.now() };
}
router.post("/edu/aparelho/entrar", async (req, res): Promise<void> => {
  if (!allowed(`edu-entra-${ipOf(req)}`, 12, 10 * 60_000)) { res.status(429).json({ error: "Muitas tentativas. Espere 10 minutos." }); return; }
  const codigo = String(req.body?.codigo ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);
  const [c] = codigo.length === 6 ? await db.delete(eduCodigosTable).where(and(eq(eduCodigosTable.codigo, codigo), gt(eduCodigosTable.expiraEm, new Date()))).returning() : [];
  if (!c) { res.status(404).json({ error: "Código errado ou vencido. Gere outro no celular dos pais." }); return; }
  const segredo = randomBytes(32).toString("hex");
  const [a] = await db.insert(eduAparelhosTable).values({ childId: c.childId, nome: texto(req.body?.nome, 60) || "Celular", segredoHash: resumo(segredo) }).returning();
  const [k] = await db.select({ raiz: childrenTable.familyId }).from(childrenTable).where(eq(childrenTable.id, c.childId)); mudou(k.raiz);
  res.json({ segredo, ...(await pacote(c.childId, a.id, diaBahia())) });
});

router.post("/edu/aparelho/sync", async (req, res): Promise<void> => {
  const s = req.get("x-aparelho") ?? "";
  const [a] = /^[a-f0-9]{64}$/.test(s) ? await db.select().from(eduAparelhosTable).where(eq(eduAparelhosTable.segredoHash, resumo(s))) : [];
  // Só esta resposta solta o celular: qualquer outro erro mantém as regras que ele já tem.
  if (!a) { res.status(410).json({ removido: true }); return; }
  const b = (req.body ?? {}) as Corpo, e = b.estado ?? {}, dia = typeof b.dia === "string" && DIA.test(b.dia) ? b.dia : diaBahia();
  const estado: EduEstado = { protecao: e.protecao === true, motivo: texto(e.motivo, 20) || null, falta: inteiro(e.falta, 0, 86_400), bateria: inteiro(e.bateria, 0, 100) };
  const apps: EduApp[] | null = Array.isArray(b.apps) ? b.apps.slice(0, 400).flatMap((x: { p?: unknown; n?: unknown; e?: unknown }) => (typeof x?.p === "string" && PACOTE.test(x.p) ? [{ p: x.p, n: texto(x.n, 60) || x.p, ...(x.e === true && { e: true }) }] : [])) : null;
  await db.update(eduAparelhosTable).set({ vistoEm: new Date(), estado, versao: texto(b.versao, 20) || a.versao, ...(apps && { apps }) }).where(eq(eduAparelhosTable.id, a.id));
  // O aparelho manda sempre o total do dia, nunca a diferença: repetir o envio não soma duas vezes.
  const perto = (d: string) => Math.abs(Date.parse(`${d}T12:00:00Z`) - Date.now()) < 40 * 86_400_000;
  for (const u of (Array.isArray(b.usos) ? b.usos.slice(-14) : []) as { dia?: unknown; segundos?: unknown; apps?: unknown }[]) {
    const seg = inteiro(u?.segundos, 0, 86_400); if (typeof u?.dia !== "string" || !DIA.test(u.dia) || !perto(u.dia) || seg === null) continue;
    const pa = Object.fromEntries(Object.entries((u.apps ?? {}) as Record<string, unknown>).slice(0, 300).flatMap(([p, v]) => { const x = inteiro(v, 0, 86_400); return PACOTE.test(p) && x ? [[p, x] as const] : []; }));
    await db.insert(eduUsosTable).values({ childId: a.childId, aparelhoId: a.id, dia: u.dia, segundos: seg, apps: pa })
      .onConflictDoUpdate({ target: [eduUsosTable.aparelhoId, eduUsosTable.dia], set: { segundos: seg, apps: pa } });
  }
  const aulas = (Array.isArray(b.aulas) ? b.aulas.slice(0, 50) : []).flatMap((x: Record<string, unknown>) => {
    const total = inteiro(x?.total, 1, 50), acertos = inteiro(x?.acertos, 0, 50), segundos = inteiro(x?.segundos, 0, 7200), em = inteiro(x?.em, 0, Date.now() + 60_000), chave = texto(x?.chave, 60), tema = String(x?.tema);
    return total === null || acertos === null || segundos === null || em === null || !chave || !TEMAS.includes(tema) || em < Date.now() - 60 * 86_400_000 ? [] : [{ childId: a.childId, chave, aula: texto(x.aula, 60), titulo: texto(x.titulo, 120), tema, total, acertos: Math.min(acertos, total), segundos, em: new Date(em), erros: (Array.isArray(x.erros) ? x.erros.slice(0, 12) : []).flatMap((y: Partial<Record<keyof EduErro, unknown>>): EduErro[] => { const p = texto(y?.p, 200), m = texto(y?.m, 100), c = texto(y?.c, 100); return p && m && c ? [{ p, m, c }] : []; }) }];
  });
  if (aulas.length) await db.insert(eduAulasTable).values(aulas).onConflictDoNothing();
  const [k] = await db.select({ raiz: childrenTable.familyId, nome: childrenTable.name, apelido: childrenTable.preferredName }).from(childrenTable).where(eq(childrenTable.id, a.childId));
  if (aulas.length || estado.protecao !== a.estado.protecao || estado.motivo !== (a.estado.motivo ?? null)) mudou(k.raiz);
  if (a.estado.protecao && !estado.protecao) await avisa(k.raiz, "Bloqueio desligado", `O bloqueio do ELO Educação foi desligado em ${a.nome}, de ${k.apelido || k.nome}. Ligue de novo no aparelho.`);
  res.json(await pacote(a.childId, a.id, dia));
});

export default router;
