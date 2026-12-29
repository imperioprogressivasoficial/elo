import { createHmac, timingSafeEqual } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { aparelhosTable, db } from "@workspace/db";
import { mandaApple } from "./apple";
import { mandaGoogle } from "./google";
import type { Veiculo } from "./veiculo";
import { logger } from "./logger";
import { sendPush, sendPushVan } from "./push";

/**
 * Cartão da viagem: a barra grande que fica na tela bloqueada e anda sozinha.
 * App da loja: cartão nativo (iPhone e Android). Navegador do Android: aviso com imagem, trocado no lugar, sem som.
 * Navegador do iPhone: a Apple não deixa trocar aviso sem barulho, então ali seguem só os avisos de cada etapa.
 */
export type Cartao = {
  id: string; viagem: string; para: "pais" | "motorista"; titulo: string; texto: string; selo: string;
  /** Quanto da perna atual já foi, de 0 a 100. */ pct: number; /** Chegada prevista, em segundos. */ chegada: number;
  destino: "casa" | "escola"; nome: string; foto: string | null; url: string; fim?: boolean;
  /** Paradas que ainda vêm antes. */ antes: number; tipo: Veiculo; /** Desenho do veículo na cor cadastrada: /avisos/<pintura>.webp. */ pintura: string; motorista: string; fotoMotorista: string | null; placa: string; modelo: string;
};
export type Pessoa = { userId: number } | { vanId: number };
type Guardado = { cartao: Cartao; inicio: number; perna: string; at: number; enviado: Cartao | null; enviadoEm: number };
const vivos = new Map<string, Guardado>();
/** Quem arrastou o cartão para fora não quer vê-lo de novo nesta viagem. */
const fechados = new Set<string>();
export const fechouCartao = (endpoint: string, id: string) => { const v = vivos.get(id)?.cartao.viagem; if (v) { if (fechados.size > 20_000) fechados.clear(); fechados.add(`${endpoint}|${id}|${v}`); } };
export const cartaoVivo = (id: string) => { const g = vivos.get(id); return g && !g.cartao.fim && Date.now() - g.at < 3 * 60_000 ? g.cartao : null; };

/** Guarda a situação de agora. A barra só anda para a frente, mesmo que o trânsito aumente a previsão. */
export function anotaCartao(c: Omit<Cartao, "pct" | "chegada">, perna: string, segundos: number): Cartao {
  const antes = vivos.get(c.id), mesma = antes?.perna === perna && !antes.cartao.fim, inicio = mesma ? antes.inicio : Date.now(), andou = (Date.now() - inicio) / 1000;
  const pct = Math.min(97, Math.max(mesma ? antes.cartao.pct : 0, Math.round((andou / Math.max(1, andou + segundos)) * 100)));
  const cartao: Cartao = { ...c, pct, chegada: Math.round(Date.now() / 1000 + segundos) };
  if (vivos.size > 5000) for (const [k, g] of vivos) if (Date.now() - g.at > 3_600_000) vivos.delete(k);
  vivos.set(c.id, { cartao, inicio, perna, at: Date.now(), enviado: mesma ? antes.enviado : null, enviadoEm: antes?.enviadoEm ?? 0 });
  return cartao;
}
/** O cartão acabou: a criança desceu ou o motorista encerrou. `web` falso quando já vai um aviso com som no mesmo lugar. */
export async function encerraCartao(id: string, quem: () => Promise<Pessoa[]>, titulo: string, texto: string, web = true) {
  const g = vivos.get(id); if (!g || g.cartao.fim) return;
  g.cartao = { ...g.cartao, titulo, texto, pct: 100, chegada: Math.round(Date.now() / 1000), fim: true }; await soltaCartao(id, quem, web);
}
/** Manda só quando a pessoa veria diferença: outro texto, outro minuto de chegada ou a van andou na barra. */
export async function soltaCartao(id: string, quem: () => Promise<Pessoa[]>, web = true) {
  const g = vivos.get(id); if (!g) return;
  const { cartao: c, enviado: e } = g, mudou = !e || e.titulo !== c.titulo || e.texto !== c.texto || e.fim !== c.fim, andou = !!e && c.pct - e.pct >= 4;
  if (!mudou && !andou) return;
  // Só o minuto mudou: espera um pouco para não gastar bateria. Mudou de etapa: vai na hora.
  if (e && e.texto === c.texto && !c.fim && Date.now() - g.enviadoEm < 40_000) return;
  g.enviado = c; g.enviadoEm = Date.now();
  await Promise.all((await quem()).map((p) => entrega(p, c, !e || e.texto !== c.texto, web)));
}

const BUNDLE: Record<string, string> = { pais: "br.com.imperioprogressivas.elo", motorista: "br.com.imperioprogressivas.elo.motorista", escola: "br.com.imperioprogressivas.elo.escola", educacao: "br.com.imperioprogressivas.elo.educacao" };
const deles = (p: Pessoa) => ("userId" in p ? eq(aparelhosTable.userId, p.userId) : eq(aparelhosTable.vanId, p.vanId));
const tira = (id: number) => db.delete(aparelhosTable).where(eq(aparelhosTable.id, id)).then(() => undefined, () => undefined);
async function entrega(p: Pessoa, c: Cartao, urgente: boolean, web: boolean) {
  // Cartão de iPhone vive no máximo 8 horas: token mais velho que isso é de outro dia.
  const aparelhos = (await db.select().from(aparelhosTable).where(deles(p))).filter((a) => a.tipo !== "ios-viagem" || Date.now() - a.createdAt.getTime() < 8 * 3_600_000), nativos = new Set(aparelhos.map((a) => a.endpoint).filter(Boolean));
  const naTela = { titulo: c.titulo, texto: c.texto, selo: c.selo, pct: c.pct, chegada: c.chegada, antes: c.antes }, agora = Math.floor(Date.now() / 1000), abertos = aparelhos.filter((a) => a.tipo === "ios-viagem" && a.cartao === c.id);
  const envios: Promise<unknown>[] = aparelhos.filter((a) => a.tipo === "android").map(async (a) => {
    const r = await mandaGoogle(a.token, { ...Object.fromEntries(Object.entries({ ...c, foto: fotoAssinada(c.foto) }).map(([k, v]) => [k, String(v ?? "")])), fim: c.fim ? "1" : "" }, urgente);
    if (r === "morto") await tira(a.id);
  });
  for (const a of abertos) envios.push((async () => {
    const r = await mandaApple({ token: a.token, bundle: BUNDLE[a.app] ?? BUNDLE.pais, teste: a.teste, tipo: "liveactivity", urgente, corpo: { aps: { timestamp: agora, event: c.fim ? "end" : "update", "content-state": naTela, ...(c.fim ? { "dismissal-date": agora + 120 } : { "stale-date": agora + 300 }) } } });
    if (r === "morto" || c.fim) await tira(a.id);
  })());
  // Cartão ainda fechado neste iPhone: abre à distância, uma vez por viagem.
  if (!c.fim) for (const a of aparelhos.filter((x) => x.tipo === "ios-inicio" && !abertos.some((b) => b.segredo === x.segredo) && !fechados.has(`${x.token}|${c.id}|${c.viagem}`))) {
    fechados.add(`${a.token}|${c.id}|${c.viagem}`);
    envios.push((async () => {
      const r = await mandaApple({ token: a.token, bundle: BUNDLE[a.app] ?? BUNDLE.pais, teste: a.teste, tipo: "liveactivity", urgente: true, corpo: { aps: { timestamp: agora, event: "start", "input-push-token": 1, "content-state": naTela, "attributes-type": "ViagemAttributes", attributes: { id: c.id, viagem: c.viagem, para: c.para, destino: c.destino, nome: c.nome, tipo: c.tipo, motorista: c.motorista, placa: c.placa, modelo: c.modelo, foto: fotoAssinada(c.foto), fotoMotorista: c.fotoMotorista ?? "" }, alert: { title: c.titulo, body: c.texto } } } });
      if (r === "morto") await tira(a.id);
    })());
  }
  const aviso = { title: c.titulo, body: c.texto, url: c.url, tag: c.id, foto: c.foto ?? undefined, vivo: c, silencio: true };
  if (web) envios.push(("userId" in p ? sendPush(p.userId, aviso, naTelaDo(c, nativos)) : sendPushVan(p.vanId, aviso, naTelaDo(c, nativos))));
  await Promise.all(envios).catch((error) => logger.warn({ err: error }, "Cartão da viagem não enviado"));
}
const naTelaDo = (c: Cartao, nativos: Set<string | null>) => (endpoint: string) => !endpoint.includes("push.apple.com") && !nativos.has(endpoint) && !fechados.has(`${endpoint}|${c.id}|${c.viagem}`);

/** Chegou um transporte na escola: o widget dela no Android busca a situação de novo, sem barulho. */
export async function acordaWidget(orgId: number) {
  for (const a of await db.select().from(aparelhosTable).where(and(eq(aparelhosTable.orgId, orgId), eq(aparelhosTable.tipo, "android")))) if ((await mandaGoogle(a.token, { widget: "1", id: "widget" })) === "morto") await tira(a.id);
}
/** Avisos comuns no iPhone com o app da loja: ali não existe o aviso do navegador. */
export async function avisaIphone(userId: number, a: { title: string; body: string; url?: string; tag?: string }) {
  const todos = await db.select().from(aparelhosTable).where(and(eq(aparelhosTable.userId, userId), eq(aparelhosTable.tipo, "ios")));
  // Aviso do Educação sai no app do Educação, e o do transporte no app do transporte. Só um dos dois instalado: sai nele.
  const edu = !!a.url?.startsWith("/educacao"), certos = todos.filter((x) => (x.app === "educacao") === edu), lista = certos.length ? certos : todos;
  await Promise.all(lista.map(async (x) => { if ((await mandaApple({ token: x.token, bundle: BUNDLE[x.app] ?? BUNDLE.pais, teste: x.teste, tipo: "alert", urgente: true, corpo: { aps: { alert: { title: a.title, body: a.body }, sound: "default", "thread-id": a.tag ?? "elo" }, url: a.url ?? "/" } })) === "morto") await tira(x.id); }));
}
/** Token do cartão que o iPhone acabou de abrir, às vezes com o app fechado: quem prova que é ele é o segredo do cadastro. */
export async function tokenDoCartao(segredo: string, cartao: string, token: string) {
  const [dono] = await db.select().from(aparelhosTable).where(and(eq(aparelhosTable.segredo, segredo), inArray(aparelhosTable.tipo, ["ios", "ios-inicio"]))).limit(1); if (!dono) return false;
  await db.delete(aparelhosTable).where(and(eq(aparelhosTable.segredo, segredo), eq(aparelhosTable.tipo, "ios-viagem"), eq(aparelhosTable.cartao, cartao)));
  await db.insert(aparelhosTable).values({ userId: dono.userId, vanId: dono.vanId, app: dono.app, teste: dono.teste, segredo, tipo: "ios-viagem", cartao, token }).onConflictDoNothing();
  const g = vivos.get(cartao); if (g) g.enviado = null; // o cartão novo recebe a situação de agora na próxima posição
  return true;
}

/* O app Android busca a foto sem estar logado: o endereço vale por uma hora e só para aquela foto. */
const selo = (path: string, exp: number) => createHmac("sha256", process.env.SESSION_SECRET ?? "elo-local-development").update(`foto-cartao:${path}:${exp}`).digest("hex").slice(0, 40);
export function fotoAssinada(foto: string | null): string {
  if (!foto) return ""; if (!foto.startsWith("/api/storage/objects/")) return foto;
  const path = foto.slice("/api/storage".length), exp = Math.floor(Date.now() / 3_600_000 + 2) * 3600; // mesmo endereço na hora toda: o celular não baixa de novo
  return `/api/cartao/foto${path.slice("/objects".length)}?exp=${exp}&s=${selo(path, exp)}`;
}
export const fotoConfere = (path: string, exp: number, s: string) => { const certo = selo(path, exp); return exp * 1000 > Date.now() && s.length === certo.length && timingSafeEqual(Buffer.from(s), Buffer.from(certo)); };
