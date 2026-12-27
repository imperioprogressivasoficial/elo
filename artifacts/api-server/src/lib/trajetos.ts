import { eq, inArray } from "drizzle-orm";
import { childrenTable, db, trajetosTable, vansTable } from "@workspace/db";

/** Trajetos do motorista: qual vale agora, quem vai nele e a hora de cada escola. */
export type Trajeto = typeof trajetosTable.$inferSelect;
type VanRow = typeof vansTable.$inferSelect;
type Kid = typeof childrenTable.$inferSelect;
/** O veículo com o trajeto de agora. Sem trajetos montados fica vazio e vale a escolha simples de ida ou volta. */
export type VanViva = VanRow & { trajeto?: Trajeto | null; trajetoDesde?: Date; trajetoDia?: string };

const relogio = (d = new Date()) => { const p = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bahia", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d), g = (t: string) => p.find((x) => x.type === t)!.value; return { dia: `${g("year")}-${g("month")}-${g("day")}`, min: Number(g("hour")) * 60 + Number(g("minute")) }; };
const semana = (dia: string) => new Date(`${dia}T12:00:00Z`).getUTCDay();
const mais = (dia: string, n: number) => new Date(Date.parse(`${dia}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export const minutos = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));

type ComEscola = Pick<Kid, "schoolId" | "schoolLat" | "schoolLng"> & { escolaKey?: string };
/** A mesma escola, venha do código dela ou do endereço que os pais escreveram. */
export const escolaDe = (k: ComEscola) => k.escolaKey ?? (k.schoolId ? `o${k.schoolId}` : k.schoolLat != null && k.schoolLng != null ? `${k.schoolLat.toFixed(3)},${k.schoolLng.toFixed(3)}` : "sem");

/** Hora da escola da criança neste trajeto. Trajeto salvo antes de a escola entrar no ELO guarda a hora pelo endereço: vale a mais perto. */
export function horaDe(t: Pick<Trajeto, "horas" | "hora">, k: ComEscola): string {
  const certa = t.horas[escolaDe(k)] ?? (k.schoolId ? t.horas[`o${k.schoolId}`] : undefined); if (certa) return certa;
  if (k.schoolLat != null && k.schoolLng != null) for (const [e, h] of Object.entries(t.horas)) { const [a, b] = e.split(",").map(Number); if (a && b && Math.hypot((a - k.schoolLat) * 111_000, (b - k.schoolLng) * 108_000) < 250) return h; }
  return t.hora;
}

export const listaTrajetos = async (vanIds: number[]) => (vanIds.length ? (await db.select().from(trajetosTable).where(inArray(trajetosTable.vanId, vanIds))).sort((a, b) => a.hora.localeCompare(b.hora) || a.id - b.id) : []);

/** O que o motorista escolheu, enquanto durar. Senão, o próximo do dia que ainda não foi feito; senão, o primeiro do próximo dia. */
export function trajetoDeAgora(van: VanRow, lista: Trajeto[]): { t: Trajeto; desde: Date; dia: string } | null {
  if (!lista.length) return null;
  const { dia, min } = relogio(), aoVivo = !!van.locationAt && Date.now() - van.locationAt.getTime() < 30 * 60_000;
  const escolhido = lista.find((t) => t.id === van.trajetoId);
  if (escolhido && van.sentidoAt && escolhido.feitoEm !== dia && relogio(van.sentidoAt).dia === dia && (aoVivo || Date.now() - van.sentidoAt.getTime() < 2 * 3600_000)) return { t: escolhido, desde: van.sentidoAt, dia };
  const hoje = lista.filter((t) => t.dias.includes(semana(dia)) && t.feitoEm !== dia);
  // Depois da hora da escola ainda pode estar rodando: a ida tolera 1 h; a volta, 2 h.
  const t = hoje.find((x) => Math.max(minutos(x.hora), ...Object.values(x.horas).map(minutos)) + (x.sentido === "ida" ? 60 : 120) >= min);
  if (t) return { t, desde: new Date(Date.now() - Math.max(0, min - (minutos(t.hora) - 180)) * 60_000), dia };
  for (let n = 1; n <= 7; n++) { const d = mais(dia, n), prox = lista.find((x) => x.dias.includes(semana(d))); if (prox) return { t: prox, desde: new Date(), dia: d }; }
  return { t: lista[0], desde: new Date(), dia };
}
export async function comTrajeto<T extends VanRow>(van: T): Promise<T & VanViva> {
  const v = van as T & VanViva; if (v.isDemo) return v;
  const agora = trajetoDeAgora(v, await listaTrajetos([v.id]));
  v.trajeto = agora?.t ?? null; v.trajetoDesde = agora?.desde; v.trajetoDia = agora?.dia;
  return v;
}
/** A criança está no trajeto de agora? Quem já embarcou sempre está. */
export const vaiAgora = (van: VanViva, kidId: number, aBordo: boolean) => !van.trajeto || aBordo || van.trajeto.kids.includes(kidId);

/** Trajetos que rodam hoje e ainda não foram encerrados. */
export function deHoje(lista: Trajeto[]) { const { dia, min } = relogio(); return { dia, min, lista: lista.filter((t) => t.dias.includes(semana(dia)) && t.feitoEm !== dia) }; }

/** O que a tela recebe de cada trajeto. */
export function mostra(lista: Trajeto[], kids: (ComEscola & { id: number })[]) {
  const { dia } = relogio(), tem = new Map(kids.map((k) => [k.id, k]));
  return lista.map((t) => ({ id: t.id, vanId: t.vanId, sentido: t.sentido, hora: t.hora, horas: Object.fromEntries(t.kids.flatMap((id) => (tem.has(id) ? [[escolaDe(tem.get(id)!), horaDe(t, tem.get(id)!)]] : []))) as Record<string, string>, dias: t.dias, kids: t.kids.filter((id) => tem.has(id)), hoje: t.dias.includes(semana(dia)), feito: t.feitoEm === dia }));
}

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
/** Confere o que veio da tela. `kids`: as crianças do veículo, já com o endereço da escola. */
export function leTrajeto(body: Record<string, unknown>, kids: Kid[]) {
  const sentido = body.sentido === "ida" || body.sentido === "volta" ? body.sentido : null; if (!sentido) return { error: "Escolha ida ou volta." };
  const dias = [...new Set(Array.isArray(body.dias) ? body.dias.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6) : [])].sort(); if (!dias.length) return { error: "Escolha os dias." };
  const quem = new Set(Array.isArray(body.kids) ? body.kids.map(Number) : []), vao = kids.filter((k) => quem.has(k.id)); if (!vao.length) return { error: "Escolha quem vai neste trajeto." };
  const veio = (body.horas ?? {}) as Record<string, unknown>, horas: Record<string, string> = {};
  for (const e of new Set(vao.map(escolaDe))) { const h = String(veio[e] ?? ""); if (!HORA.test(h)) return { error: "Falta o horário de uma escola." }; horas[e] = h; }
  return { values: { sentido: sentido as "ida" | "volta", dias, kids: vao.map((k) => k.id), horas, hora: Object.values(horas).sort()[0] } };
}
/** A criança saiu do veículo: sai também dos trajetos dele. Trajeto sem ninguém deixa de existir. */
export async function tiraDosTrajetos(vanId: number, kidId: number) {
  for (const t of await listaTrajetos([vanId])) if (t.kids.includes(kidId)) {
    const kids = t.kids.filter((k) => k !== kidId);
    if (kids.length) await db.update(trajetosTable).set({ kids }).where(eq(trajetosTable.id, t.id)); else await db.delete(trajetosTable).where(eq(trajetosTable.id, t.id));
  }
}
