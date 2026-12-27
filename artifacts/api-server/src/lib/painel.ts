import { randomBytes } from "node:crypto";
import type { Request, Response } from "express";
import { and, eq, gt, inArray } from "drizzle-orm";
import { childrenTable, db, orgSessionsTable, orgsTable, vanArrivalsTable, vansTable } from "@workspace/db";
import { absencesOn, isAbsent, type Absence } from "./faltas";
import { brTime, contaVerificada, demoLive, driverPhotoUrl, lastBandEvents, meters, paraFamilia, sentidoDe, withSchool } from "../routes/elo";
import { naGaragem } from "./garagem";
import { comTrajeto } from "./trajetos";

export type Org = typeof orgsTable.$inferSelect;
type Kid = typeof childrenTable.$inferSelect;
type VanRow = typeof vansTable.$inferSelect;
const COOKIE = "elo_painel";
const DAYS = 14;

export async function createOrgSession(orgId: number, res: Response) {
  const id = randomBytes(32).toString("hex");
  const maxAge = DAYS * 86_400_000;
  await db.insert(orgSessionsTable).values({ id, orgId, expiresAt: new Date(Date.now() + maxAge) });
  res.cookie(COOKIE, id, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge });
}
export const orgSessionIdOf = (req: Request) => String(req.cookies?.[COOKIE] ?? "");
export async function destroyOrgSession(req: Request, res: Response) {
  const id = req.cookies?.[COOKIE];
  if (id) await db.delete(orgSessionsTable).where(eq(orgSessionsTable.id, String(id)));
  res.clearCookie(COOKIE);
}
/** Escola ou empresa logada no painel. Responde 401 quando não há sessão. */
export async function sessionOrg(req: Request, res: Response): Promise<Org | null> {
  const id = req.cookies?.[COOKIE];
  const [row] = id ? await db.select({ org: orgsTable }).from(orgSessionsTable).innerJoin(orgsTable, eq(orgSessionsTable.orgId, orgsTable.id))
    .where(and(eq(orgSessionsTable.id, String(id)), gt(orgSessionsTable.expiresAt, new Date()), eq(orgsTable.active, true))) : [];
  if (!row) { res.status(401).json({ error: "Entre com o e-mail e a senha." }); return null; }
  return row.org;
}

/** O que esta conta enxerga: a escola, as crianças que os pais conectaram; a empresa, as crianças dos veículos dela. */
export async function orgScope(org: Org): Promise<{ kids: Kid[]; vans: VanRow[] }> {
  if (org.kind === "escola") {
    const kids = await db.select().from(childrenTable).where(eq(childrenTable.schoolId, org.id)).orderBy(childrenTable.name);
    const ids = [...new Set(kids.map((k) => k.vanId).filter((id): id is number => id !== null))];
    return { kids, vans: ids.length ? await db.select().from(vansTable).where(inArray(vansTable.id, ids)).orderBy(vansTable.id) : [] };
  }
  const vans = await db.select().from(vansTable).where(eq(vansTable.orgId, org.id)).orderBy(vansTable.id);
  return { vans, kids: vans.length ? await db.select().from(childrenTable).where(inArray(childrenTable.vanId, vans.map((v) => v.id))).orderBy(childrenTable.name) : [] };
}

export type DayStatus = "van" | "escola" | "casa" | "falta" | "aguardando";
/** Onde a criança está agora, pelas leituras de hoje. De manhã desembarcar é chegar à escola; à tarde, chegar em casa. */
export function dayStatus(last: { type: "board" | "alight"; time: string; lat?: number | null; lng?: number | null } | undefined, absence: Absence | undefined, hour: number, kid?: Kid, periodo?: "manha" | "tarde"): DayStatus {
  if (last?.type === "board") return "van";
  // Quem já foi lido hoje está onde a leitura diz. "Não vai na volta" não tira ninguém de dentro da escola.
  if (!last) return isAbsent(absence, periodo ?? (hour < 12 ? "manha" : "tarde")) ? "falta" : "aguardando";
  // Com o lugar da leitura, vale o mais perto; sem ele, a hora.
  if (kid && last.lat != null && last.lng != null && kid.homeLat != null && kid.homeLng != null && kid.schoolLat != null && kid.schoolLng != null) {
    return meters([last.lat, last.lng], [kid.schoolLat, kid.schoolLng]) < meters([last.lat, last.lng], [kid.homeLat, kid.homeLng]) ? "escola" : "casa";
  }
  return Number(last.time.slice(0, 2)) < 12 ? "escola" : "casa";
}

const LIVE_MS = 3 * 60_000;
/** Posição ao vivo (o veículo de demonstração anda sozinho). Sem trajeto aberto, `live` é falso. */
export function vanLive(van: VanRow) {
  const v = van.isDemo ? demoLive(van).van : van;
  const live = !!v.locationAt && v.lat !== null && v.lng !== null && Date.now() - v.locationAt.getTime() < LIVE_MS;
  return { live, lat: v.lat, lng: v.lng, heading: v.heading, speed: v.speed, locationAt: v.locationAt };
}

/** Situação do dia de cada criança e de cada veículo. */
export async function dayBoard(kids: Kid[], vans: VanRow[], schoolId?: number) {
  const { date, time } = brTime();
  const hour = Number(time.slice(0, 2));
  const ids = kids.map((k) => k.id);
  const [last, absent, arrivals] = await Promise.all([lastBandEvents(ids), absencesOn(ids, date), vans.length ? db.select().from(vanArrivalsTable).where(and(inArray(vanArrivalsTable.vanId, vans.map((v) => v.id)), eq(vanArrivalsTable.date, date), ...(schoolId ? [eq(vanArrivalsTable.schoolId, schoolId)] : []))) : Promise.resolve([] as (typeof vanArrivalsTable.$inferSelect)[])]);
  // "Só a ida" vale enquanto a van faz a ida, seja de manhã ou de tarde.
  const periodos = new Map((await Promise.all(vans.map(async (v) => [v.id, sentidoDe(await comTrajeto(v)).periodo] as const))));
  const status = new Map((await withSchool(kids)).map((k) => [k.id, dayStatus(last.get(k.id), absent.get(k.id), hour, k, k.vanId ? periodos.get(k.vanId) : undefined)]));
  return {
    date, time, last, absent, status,
    vans: vans.map((van) => {
      const mine = kids.filter((k) => k.vanId === van.id);
      const arrival = arrivals.filter((a) => a.vanId === van.id && (Number(brTime(a.arrivedAt).time.slice(0, 2)) < 12) === (hour < 12)).sort((a, b) => b.arrivedAt.getTime() - a.arrivedAt.getTime())[0];
      return { id: van.id, code: van.code, driverName: van.driverName, driverPhone: van.driverPhone, driverPhotoUrl: driverPhotoUrl(van), arrivedAt: arrival ? brTime(arrival.arrivedAt).time : null, arrivedLabel: arrival?.label ?? null, plate: van.plate, model: van.model, tipo: van.tipo, cor: van.cor, ...vanLive(schoolId ? paraFamilia(van) : van), naGaragem: naGaragem(van), verified: contaVerificada(van), saiuAs: van.locationAt && van.saiuEm ? brTime(van.saiuEm).time : null, children: mine.length, onboard: mine.filter((k) => status.get(k.id) === "van").length };
    }),
  };
}
