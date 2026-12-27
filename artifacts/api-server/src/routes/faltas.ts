import { Router, type IRouter } from "express";
import { and, asc, eq, gte, like } from "drizzle-orm";
import { absencesTable, childrenTable, db, routinesTable, vansTable } from "@workspace/db";
import { getUser } from "../lib/auth";
import { PERIODS } from "../lib/faltas";
import { sendPushVan } from "../lib/push";
import { listaTrajetos, minutos } from "../lib/trajetos";
import { addNotification, brTime, idParam, meters, ownedChild, ownerId, withSchool } from "./elo";

/** "Hoje não vai": a família avisa a falta com um toque e o motorista vê na lista, sem parar na porta à toa. */
const router: IRouter = Router();

const MAX_DAYS = 60;
export const addDays = (date: string, days: number) => {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
const validDate = (raw: unknown): raw is string => {
  if (typeof raw !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(raw) || Number.isNaN(Date.parse(`${raw}T12:00:00Z`))) return false;
  const today = brTime().date;
  return raw >= today && raw <= addDays(today, MAX_DAYS);
};
const view = (row: typeof absencesTable.$inferSelect) => ({
  date: row.date, period: row.period, note: row.note, byName: row.byName, seenAt: row.seenAt ? brTime(row.seenAt) : null,
});
const labelOf = (child: typeof childrenTable.$inferSelect) => child.preferredName || child.name;
function dayText(date: string) {
  const today = brTime().date;
  if (date === today) return "hoje";
  if (date === addDays(today, 1)) return "amanhã";
  return `em ${date.slice(8, 10)}/${date.slice(5, 7)}`;
}
const PERIOD_TEXT: Record<string, string> = { dia: "", ida: " na ida", volta: " na volta" };

async function driverOf(child: typeof childrenTable.$inferSelect) {
  if (!child.vanId) return null;
  const [van] = await db.select({ driverName: vansTable.driverName, code: vansTable.code }).from(vansTable).where(eq(vansTable.id, child.vanId));
  return van ?? null;
}

router.get("/children/:childId/faltas", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const child = await ownedChild(Number(idParam(req.params.childId)), userId);
  if (!child) { res.status(404).json({ error: "Criança não encontrada" }); return; }
  const rows = await db.select().from(absencesTable).where(and(eq(absencesTable.childId, child.id), gte(absencesTable.date, brTime().date))).orderBy(asc(absencesTable.date));
  res.json({ today: brTime().date, driverName: (await driverOf(child))?.driverName ?? null, items: rows.map(view) });
});

router.put("/children/:childId/faltas", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const child = await ownedChild(Number(idParam(req.params.childId)), userId);
  if (!child) { res.status(404).json({ error: "Criança não encontrada" }); return; }
  const { date, period } = req.body ?? {};
  if (!validDate(date)) { res.status(400).json({ error: `Escolha um dia entre hoje e os próximos ${MAX_DAYS} dias` }); return; }
  if (!PERIODS.includes(period)) { res.status(400).json({ error: "Escolha o dia todo, só a ida ou só a volta" }); return; }
  const driver = await driverOf(child), driverName = driver?.driverName;
  if (!driver || !child.vanId) { res.status(409).json({ error: `${labelOf(child)} ainda não está ligado a um transporte` }); return; }
  // Já embarcou nesse período: não dá para dizer que não vai.
  if (date === brTime().date) {
    const boards = await db.select({ time: routinesTable.time, lat: routinesTable.lat, lng: routinesTable.lng }).from(routinesTable)
      .where(and(eq(routinesTable.childId, child.id), eq(routinesTable.date, date), eq(routinesTable.category, "transport"), like(routinesTable.title, "Embarcou%")));
    // Ida ou volta: pelo lugar do embarque (perto de casa é ida); sem ele, pelo trajeto do motorista; por último, pela hora.
    const [kid] = await withSchool([child]), trajetos = (await listaTrajetos(child.vanId ? [child.vanId] : [])).filter((t) => t.kids.includes(child.id));
    const ehIda = ({ time, lat, lng }: (typeof boards)[number]) => {
      if (lat != null && lng != null && kid.homeLat != null && kid.homeLng != null && kid.schoolLat != null && kid.schoolLng != null) return meters([lat, lng], [kid.homeLat, kid.homeLng]) < meters([lat, lng], [kid.schoolLat, kid.schoolLng]);
      const perto = trajetos.map((t) => ({ t, d: Math.abs(minutos(t.hora) - minutos(time)) })).sort((a, b) => a.d - b.d)[0];
      return perto && perto.d <= 120 ? perto.t.sentido === "ida" : Number(time.slice(0, 2)) < 12;
    };
    const hit = boards.find((b) => period === "dia" || ehIda(b) === (period === "ida"));
    if (hit) { res.status(409).json({ error: `${labelOf(child)} já embarcou hoje às ${hit.time}.${period === "dia" && ehIda(hit) ? " Se for o caso, marque só a volta." : ""}` }); return; }
  }
  const note = String(req.body?.note ?? "").replace(/\s+/g, " ").trim().slice(0, 140) || null;
  const byName = (await getUser(userId))?.name?.split(" ")[0] || "Família";
  const set = { period: String(period), note, byName, seenAt: null, createdAt: new Date() };
  const [tinha] = await db.select().from(absencesTable).where(and(eq(absencesTable.childId, child.id), eq(absencesTable.date, date)));
  const antes = tinha && tinha.period !== period ? [...tinha.antes, { period: tinha.period, note: tinha.note, at: tinha.createdAt.toISOString() }].slice(-10) : tinha?.antes ?? [];
  const [row] = await db.insert(absencesTable).values({ childId: child.id, date, ...set }).onConflictDoUpdate({ target: [absencesTable.childId, absencesTable.date], set: { ...set, antes } }).returning();
  await addNotification(child.familyId, `${labelOf(child)} não vai ${dayText(date)}${PERIOD_TEXT[period]}`, `${byName} avisou. ${driverName} vê na lista do transporte.`, "van", `falta:${row.id}:${row.createdAt.getTime()}`, "/trajeto");
  // O motorista fica sabendo na hora, mesmo com o app fechado.
  if (date <= addDays(brTime().date, 1)) sendPushVan(child.vanId, { title: `${labelOf(child)} não vai ${dayText(date)}${PERIOD_TEXT[period]}`, body: `${byName} avisou${note ? `: ${note}` : "."} A parada sai da rota.`, url: `/motorista/${driver.code}/alunos`, tag: `falta-${child.id}` }).catch(() => undefined);
  res.json(view(row));
});

router.delete("/children/:childId/faltas/:date", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const child = await ownedChild(Number(idParam(req.params.childId)), userId);
  if (!child) { res.status(404).json({ error: "Criança não encontrada" }); return; }
  const date = String(req.params.date);
  const [row] = await db.delete(absencesTable).where(and(eq(absencesTable.childId, child.id), eq(absencesTable.date, date))).returning();
  if (row) {
    const byName = (await getUser(userId))?.name?.split(" ")[0] || "Família";
    const driver = await driverOf(child);
    if (driver && child.vanId && date <= addDays(brTime().date, 1)) sendPushVan(child.vanId, { title: `${labelOf(child)} vai ${dayText(date)}`, body: `${byName} desfez a falta. A parada voltou para a rota.`, url: `/motorista/${driver.code}/alunos`, tag: `falta-${child.id}` }).catch(() => undefined);
    await addNotification(child.familyId, `${labelOf(child)} vai ${dayText(date)}`, `${byName} desfez o aviso de falta. O nome voltou para a lista do transporte.`, "van", `falta-desfeita:${row.id}:${Date.now()}`, "/trajeto");
  }
  res.json({ ok: true });
});

export default router;
