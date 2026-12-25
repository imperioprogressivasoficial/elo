import { Router, type IRouter } from "express";
import { and, desc, eq, inArray } from "drizzle-orm";
import { aparelhosTable, childrenTable, db, orgsTable, vansTable } from "@workspace/db";
import { brTime, destaViagem, familyOwnerId, lastBandEvents, withSchool } from "./elo";
import { allowed } from "./achados";
import { cartaoVivo, fotoAssinada, type Cartao } from "../lib/cartao";
import { absencesOn, isAbsent } from "../lib/faltas";
import { dayBoard, dayStatus, orgScope } from "../lib/painel";
import { comTrajeto, escolaDe, listaTrajetos, minutos, type Trajeto } from "../lib/trajetos";
import { falaVeiculo } from "../lib/veiculo";

/**
 * O widget da tela inicial dos três apps. O celular não está logado: quem prova que é ele é o segredo do cadastro.
 * A resposta traz só o que o widget mostra, já escrito. Quem desenha é o app (store/android e store/ios).
 */
const router: IRouter = Router();

type Tom = "van" | "ok" | "falta" | "nada";
type Linha = { id: string; nome: string; texto: string; foto: string; tom: Tom; /** O que se lê primeiro na linha do motorista. */ hora: string };
type Widget = {
  app: string; entrar: boolean; url: string;
  /** Em quantos segundos vale buscar de novo. */ voltar: number; /** Hora desta resposta. */ hora: string;
  viagem: Cartao | null; rotulo: string; grande: string; texto: string; depois: string; nome: string; foto: string; linhas: Linha[];
};
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const maiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const DIAS = ["no domingo", "na segunda", "na terça", "na quarta", "na quinta", "na sexta", "no sábado"];

/** O próximo horário de escola, a partir de agora, em até sete dias. */
function proximo(lista: Trajeto[], hora: (t: Trajeto) => string | undefined, pula: (t: Trajeto) => boolean = () => false) {
  const { date, time } = brTime(), agora = minutos(time), hoje = new Date(`${date}T12:00:00Z`).getUTCDay();
  for (let n = 0; n <= 7; n++) {
    const dia = (hoje + n) % 7;
    const cabem = lista.map((t) => ({ t, h: hora(t) })).filter((x): x is { t: Trajeto; h: string } => !!x.h && x.t.dias.includes(dia) && (n > 0 || (x.t.feitoEm !== date && minutos(x.h) >= agora && !pula(x.t)))).sort((a, b) => a.h.localeCompare(b.h));
    if (cabem[0]) return { ...cabem[0], quando: n === 0 ? "" : n === 1 ? " amanhã" : ` ${DIAS[dia]}`, hoje: n === 0 };
  }
  return null;
}

async function dosPais(userId: number): Promise<Partial<Widget>> {
  const kids = await withSchool(await db.select().from(childrenTable).where(eq(childrenTable.familyId, await familyOwnerId(userId))).orderBy(childrenTable.id));
  if (!kids.length) return { rotulo: "ELO Criança", grande: "Cadastre seu filho", texto: "Toque para começar" };
  const { date, time } = brTime(), ids = kids.map((k) => k.id), vanIds = [...new Set(kids.map((k) => k.vanId).filter((v): v is number => v !== null))];
  const [last, faltas, lista, vans] = await Promise.all([lastBandEvents(ids), absencesOn(ids, date), listaTrajetos(vanIds), vanIds.length ? db.select().from(vansTable).where(inArray(vansTable.id, vanIds)) : Promise.resolve([] as (typeof vansTable.$inferSelect)[])]);
  const todos = kids.map((k) => {
    const nome = k.preferredName || k.name, ev = last.get(k.id), falta = faltas.get(k.id), viagem = cartaoVivo(`viagem:${k.id}`), van = vans.find((v) => v.id === k.vanId);
    // "Em casa" ou "Na escola" só quando a pulseira foi lida com o lugar conhecido. Sem isso, conta apenas o que houve.
    const lugar = ev?.type === "alight" && ev.lat != null && ev.lng != null && k.homeLat != null && k.schoolLat != null ? dayStatus(ev, undefined, 0, k) : null;
    const tarde = Number(time.slice(0, 2)) >= 12, naoVai = ev?.type !== "board" && isAbsent(falta, tarde ? "tarde" : "manha");
    const estado: { grande: string; texto: string; tom: Tom } = ev?.type === "board" ? { grande: van ? maiuscula(falaVeiculo(van).no) : "No transporte", texto: `Embarcou às ${ev.time}`, tom: "van" }
      : naoVai ? { grande: "Hoje não vai", texto: "O motorista foi avisado", tom: "falta" }
      : ev ? { grande: lugar === "escola" ? "Na escola" : lugar === "casa" ? "Em casa" : "Desembarcou", texto: lugar ? `Desembarcou às ${ev.time}` : `Às ${ev.time}`, tom: "ok" }
      : { grande: k.vanId ? "Sem leitura hoje" : "Sem transporte", texto: k.vanId ? "Esperando a pulseira" : "Conecte o transporte no app", tom: "nada" };
    const p = proximo(lista.filter((t) => t.vanId === k.vanId && t.kids.includes(k.id)), (t) => t.horas[escolaDe(k)] ?? t.hora, (t) => isAbsent(falta, t.sentido === "ida" ? "manha" : "tarde"));
    const depois = p && estado.tom !== "van" ? `${p.t.sentido === "ida" ? "Entra na escola" : "Sai da escola"} às ${p.h}${p.quando}` : "";
    return { id: k.id, nome, foto: fotoAssinada(k.photoUrl?.startsWith("/objects/") ? `/api/storage${k.photoUrl}` : k.photoUrl), viagem, depois, linha: estado.tom === "van" || lugar ? `${estado.grande} desde as ${ev!.time}` : estado.tom === "ok" ? `${estado.grande} às ${ev!.time}` : estado.grande, ...estado };
  });
  // Quem está em viagem vem primeiro; depois, quem está a bordo sem previsão.
  const peso = (x: (typeof todos)[number]) => (x.viagem ? 0 : x.tom === "van" ? 1 : 2);
  todos.sort((a, b) => peso(a) - peso(b) || a.id - b.id); const um = todos[0], v = um.viagem;
  return {
    url: v || um.tom === "van" ? "/trajeto" : "/", viagem: v && { ...v, foto: fotoAssinada(v.foto), fotoMotorista: v.fotoMotorista ?? "" }, rotulo: um.nome, nome: um.nome, foto: um.foto, grande: um.grande, texto: um.texto, depois: um.depois,
    linhas: todos.slice(0, 6).map((x) => ({ id: `c${x.id}`, nome: x.nome, foto: x.foto, tom: x.viagem ? "van" : x.tom, texto: x.viagem ? x.viagem.titulo : x.linha, hora: "" })),
  };
}

async function doMotorista(vanId: number): Promise<Partial<Widget>> {
  const [bruta] = await db.select().from(vansTable).where(eq(vansTable.id, vanId)); if (!bruta) return { entrar: true };
  const van = await comTrajeto(bruta), { date } = brTime(), [lista, kids] = await Promise.all([listaTrajetos([vanId]), db.select({ id: childrenTable.id }).from(childrenTable).where(eq(childrenTable.vanId, vanId))]);
  const ids = kids.map((k) => k.id), [faltas, last] = await Promise.all([absencesOn(ids, date), lastBandEvents(ids)]), dia = new Date(`${date}T12:00:00Z`).getUTCDay(), url = `/motorista/${van.code}`;
  const vao = (t: Trajeto, hoje: boolean) => { const dele = t.kids.filter((id) => ids.includes(id)), fora = hoje ? dele.filter((id) => isAbsent(faltas.get(id), t.sentido === "ida" ? "manha" : "tarde")).length : 0; return `${plural(dele.length - fora, "aluno", "alunos")}${fora ? `, ${fora} não ${fora === 1 ? "vai" : "vão"}` : ""}`; };
  const linhas: Linha[] = lista.filter((t) => t.dias.includes(dia)).slice(0, 6).map((t) => ({ id: `t${t.id}`, nome: t.sentido === "ida" ? "Ida para a escola" : "Volta para casa", texto: t.feitoEm === date ? "Feito" : vao(t, true), foto: "", tom: t.feitoEm === date ? "ok" : "nada", hora: t.hora }));
  const viagem = cartaoVivo(`viagem-van:${vanId}`), aBordo = [...last.values()].filter((e) => e.type === "board" && destaViagem(e, van)).length;
  if (viagem) return { url, viagem: { ...viagem, fotoMotorista: "" }, rotulo: "Em trajeto", grande: viagem.selo, texto: viagem.texto, depois: aBordo ? `${aBordo} a bordo` : "", linhas };
  if (aBordo) return { url, rotulo: "A bordo agora", grande: String(aBordo), texto: aBordo === 1 ? "aluno" : "alunos", depois: "Abra para seguir o trajeto", linhas };
  const p = proximo(lista, (t) => t.hora);
  if (!p) return { url, rotulo: ids.length === 1 ? "Aluno" : "Alunos", grande: String(ids.length), texto: lista.length ? "Nenhum trajeto nos próximos dias" : "Monte seu primeiro trajeto", linhas };
  return { url, rotulo: p.t.sentido === "ida" ? "Na escola até" : "Saída da escola", grande: p.h, texto: `${vao(p.t, p.hoje)}${p.quando}`, depois: p.t.sentido === "ida" ? "Ida para a escola" : "Volta para casa", linhas };
}

async function daEscola(orgId: number): Promise<Partial<Widget>> {
  const [org] = await db.select().from(orgsTable).where(and(eq(orgsTable.id, orgId), eq(orgsTable.active, true))); if (!org) return { entrar: true };
  const { kids, vans } = await orgScope(org), b = await dayBoard(kids, vans, org.kind === "escola" ? org.id : undefined), conta = (s: string) => [...b.status.values()].filter((x) => x === s).length;
  const naRua = b.vans.filter((v) => v.live), aBordo = conta("van"), faltas = conta("falta"), peso = (v: (typeof b.vans)[number]) => (v.live && !v.arrivedAt ? 0 : v.arrivedAt ? 1 : 2);
  const linhas: Linha[] = [...b.vans].sort((x, y) => peso(x) - peso(y) || x.id - y.id).slice(0, 6).map((v) => ({
    id: `v${v.id}`, nome: v.driverName, foto: v.driverPhotoUrl ?? "", hora: v.plate ?? "", tom: v.arrivedAt ? "ok" : v.live ? "van" : "nada",
    texto: v.arrivedAt ? `Chegou às ${v.arrivedAt}` : v.live ? (v.onboard ? `A caminho, ${v.onboard} a bordo` : "A caminho") : v.onboard ? `${v.onboard} a bordo` : "Fora de trajeto",
  }));
  const depois = [aBordo ? `${aBordo} no transporte` : "", faltas ? plural(faltas, "falta", "faltas") : ""].filter(Boolean).join(" · ");
  if (org.kind === "escola") return { url: "/painel", rotulo: "Na escola", grande: String(conta("escola")), texto: kids.length ? `de ${plural(kids.length, "aluno", "alunos")}` : "Nenhum aluno ligado", depois, linhas };
  return { url: "/painel", rotulo: "Em trajeto", grande: String(naRua.length), texto: vans.length ? `de ${plural(vans.length, "veículo", "veículos")}` : "Nenhum veículo ligado", depois, linhas };
}

const URL_DO_APP: Record<string, string> = { pais: "/", motorista: "/motorista", escola: "/painel" };
router.post("/widget", async (req, res): Promise<void> => {
  const segredo = String(req.body?.segredo ?? ""), app = String(req.body?.app ?? "");
  if (!/^[A-Za-z0-9_-]{32}$/.test(segredo) || !URL_DO_APP[app]) { res.status(400).json({ error: "Aparelho inválido" }); return; }
  if (!allowed(`widget:${segredo}`, 150, 60 * 60_000) || !allowed(`widget-ip:${req.ip}`, 3000, 60 * 60_000)) { res.status(429).json({ error: "Aguarde um minuto." }); return; }
  const [a] = await db.select().from(aparelhosTable).where(and(eq(aparelhosTable.segredo, segredo), eq(aparelhosTable.app, app), inArray(aparelhosTable.tipo, ["widget", "android", "ios", "ios-inicio"]))).orderBy(desc(aparelhosTable.createdAt)).limit(1);
  const dados: Partial<Widget> = !a ? { entrar: true } : app === "pais" && a.userId ? await dosPais(a.userId) : app === "motorista" && a.vanId ? await doMotorista(a.vanId) : app === "escola" && a.orgId ? await daEscola(a.orgId) : { entrar: true };
  const w: Widget = { app, entrar: false, url: URL_DO_APP[app], voltar: dados.viagem ? 180 : dados.url === "/trajeto" ? 300 : 900, hora: brTime().time, viagem: null, rotulo: "", grande: "", texto: "", depois: "", nome: "", foto: "", linhas: [], ...dados };
  res.setHeader("Cache-Control", "no-store"); res.json(w);
});
export default router;
