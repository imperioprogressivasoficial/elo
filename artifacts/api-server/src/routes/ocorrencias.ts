import { Router, type IRouter } from "express";
import { and, desc, eq, gt, inArray, isNull, or } from "drizzle-orm";
import { childrenTable, db, vanLogTable, vansTable } from "@workspace/db";
import { getUser } from "../lib/auth";
import { addNotification, brTime, familyOwnerId, ownerId, vanByCode } from "./elo";
import { allowed } from "./achados";

/**
 * Livro de ocorrências da van. O motorista registra em dois toques o que aconteceu no trajeto; a família da criança
 * recebe na hora, com hora e local, e marca "ciente". Nada é apagado: vira o histórico do transporte.
 */
const router: IRouter = Router();

/** Tipos de ocorrência. `alert`: chega sempre (não dá para desligar). `van`: pode valer para a van toda. */
export const KINDS = {
  atraso: { label: "Atraso no trajeto", van: true, alert: false },
  objeto: { label: "Esqueceu um objeto na van", van: false, alert: false },
  comportamento: { label: "Comportamento", van: false, alert: false },
  saude: { label: "Passou mal ou se machucou", van: false, alert: true },
  veiculo: { label: "Problema no veículo", van: true, alert: false },
  outro: { label: "Outro", van: true, alert: false },
} as const;
type Kind = keyof typeof KINDS;
const isKind = (k: unknown): k is Kind => typeof k === "string" && k in KINDS;
const clean = (raw: unknown, max: number) => String(raw ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const nameOf = (kid: typeof childrenTable.$inferSelect) => kid.preferredName || kid.name;
const LINK = (id: number) => `/ocorrencias?id=${id}`;

type Row = typeof vanLogTable.$inferSelect;
function view(row: Row, kids: Map<number, typeof childrenTable.$inferSelect>) {
  const kid = row.childId ? kids.get(row.childId) : undefined;
  return {
    id: row.id, kind: row.kind, label: isKind(row.kind) ? KINDS[row.kind].label : "Ocorrência", alert: isKind(row.kind) && KINDS[row.kind].alert,
    note: row.note, driverName: row.driverName, childId: row.childId, childName: kid ? nameOf(kid) : null, childPhotoUrl: kid?.photoUrl ?? null,
    lat: row.lat, lng: row.lng, ackAt: row.ackAt, ackBy: row.ackBy, createdAt: row.createdAt, ...brTime(row.createdAt),
  };
}
async function kidsById(ids: (number | null)[]) {
  const list = [...new Set(ids.filter((id): id is number => typeof id === "number"))];
  const rows = list.length ? await db.select().from(childrenTable).where(inArray(childrenTable.id, list)) : [];
  return new Map(rows.map((kid) => [kid.id, kid]));
}

/* ---------- Motorista ---------- */
router.get("/driver/:code/ocorrencias", async (req, res): Promise<void> => {
  const van = await vanByCode(req.params.code);
  if (!van) { res.status(404).json({ error: "Van não encontrada" }); return; }
  const rows = await db.select().from(vanLogTable)
    .where(and(eq(vanLogTable.vanId, van.id), gt(vanLogTable.createdAt, new Date(Date.now() - 7 * 86_400_000))))
    .orderBy(desc(vanLogTable.createdAt)).limit(40);
  const kids = await kidsById(rows.map((row) => row.childId));
  res.json({ kinds: Object.entries(KINDS).map(([id, k]) => ({ id, label: k.label, van: k.van, alert: k.alert })), items: rows.map((row) => view(row, kids)) });
});

router.post("/driver/:code/ocorrencias", async (req, res): Promise<void> => {
  const van = await vanByCode(req.params.code);
  if (!van) { res.status(404).json({ error: "Van não encontrada" }); return; }
  const kind = req.body?.kind;
  if (!isKind(kind)) { res.status(400).json({ error: "Escolha o tipo da ocorrência" }); return; }
  const note = clean(req.body?.note, 400);
  const ids = Array.isArray(req.body?.childIds) ? [...new Set((req.body.childIds as unknown[]).map(Number).filter(Number.isInteger))].slice(0, 30) : [];
  const kids = ids.length ? await db.select().from(childrenTable).where(and(inArray(childrenTable.id, ids), eq(childrenTable.vanId, van.id))) : [];
  if (ids.length && kids.length !== ids.length) { res.status(404).json({ error: "Criança não vinculada a esta van" }); return; }
  if (!kids.length && !KINDS[kind].van) { res.status(400).json({ error: "Escolha a criança" }); return; }
  if (kind === "outro" && note.length < 3) { res.status(400).json({ error: "Escreva o que aconteceu" }); return; }
  if (!allowed(`vanlog:${van.id}`, 30, 60 * 60_000)) { res.status(429).json({ error: "Muitas ocorrências seguidas. Aguarde alguns minutos." }); return; }

  const fresh = van.locationAt && Date.now() - van.locationAt.getTime() < 15 * 60_000;
  const base = { vanId: van.id, kind, note, driverName: van.driverName, lat: fresh ? van.lat : null, lng: fresh ? van.lng : null };
  const rows = await db.insert(vanLogTable).values(kids.length ? kids.map((kid) => ({ ...base, childId: kid.id })) : [{ ...base, childId: null }]).returning();
  const { time } = brTime();
  const label = KINDS[kind].label;
  const said = note ? `: “${note}”` : ".";
  // Aviso que não pode ser desligado (saúde) usa um tipo sem grupo de preferência.
  const type = KINDS[kind].alert ? "vanalert" : "van";
  if (kids.length) {
    for (const row of rows) {
      const kid = kids.find((k) => k.id === row.childId)!;
      await addNotification(kid.familyId, `${nameOf(kid)}: ${label.toLowerCase()}`, `${van.driverName} registrou às ${time}${said}`, type, `vanlog-${row.id}`, LINK(row.id));
    }
  } else {
    const families = [...new Set((await db.select({ familyId: childrenTable.familyId }).from(childrenTable).where(eq(childrenTable.vanId, van.id))).map((k) => k.familyId))];
    for (const familyId of families) await addNotification(familyId, `Van: ${label.toLowerCase()}`, `${van.driverName} registrou às ${time}${said}`, type, `vanlog-${rows[0].id}`, LINK(rows[0].id));
  }
  const map = new Map(kids.map((kid) => [kid.id, kid]));
  res.status(201).json({ items: rows.map((row) => view(row, map)) });
});

/* ---------- Família ---------- */
/** Ocorrências das crianças da família e as da van toda das vans em que elas andam (últimos 60 dias). */
router.get("/ocorrencias", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const root = await familyOwnerId(userId);
  const kids = await db.select().from(childrenTable).where(eq(childrenTable.familyId, root));
  const kidIds = kids.map((kid) => kid.id);
  const vanIds = [...new Set(kids.map((kid) => kid.vanId).filter((id): id is number => typeof id === "number"))];
  const since = new Date(Date.now() - 60 * 86_400_000);
  const scope = [
    kidIds.length ? inArray(vanLogTable.childId, kidIds) : undefined,
    vanIds.length ? and(isNull(vanLogTable.childId), inArray(vanLogTable.vanId, vanIds)) : undefined,
  ].filter(Boolean);
  const rows = scope.length ? await db.select().from(vanLogTable).where(and(gt(vanLogTable.createdAt, since), or(...scope))).orderBy(desc(vanLogTable.createdAt)).limit(80) : [];
  const vans = vanIds.length ? await db.select({ id: vansTable.id, driverName: vansTable.driverName, code: vansTable.code }).from(vansTable).where(inArray(vansTable.id, vanIds)) : [];
  res.json({ items: rows.map((row) => view(row, new Map(kids.map((kid) => [kid.id, kid])))), vans: vans.map((v) => ({ id: v.id, driverName: v.driverName })) });
});

router.post("/ocorrencias/:id/ciente", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const id = Number(req.params.id);
  const [row] = Number.isInteger(id) ? await db.select().from(vanLogTable).where(eq(vanLogTable.id, id)) : [];
  const [kid] = row?.childId ? await db.select().from(childrenTable).where(eq(childrenTable.id, row.childId)) : [];
  if (!row || !kid || kid.familyId !== await familyOwnerId(userId)) { res.status(404).json({ error: "Ocorrência não encontrada" }); return; }
  if (row.ackAt) { res.json({ ackAt: row.ackAt, ackBy: row.ackBy }); return; }
  const me = await getUser(userId);
  const by = (me?.name ?? "Família").trim().split(/\s+/)[0];
  const [saved] = await db.update(vanLogTable).set({ ackAt: new Date(), ackBy: by }).where(and(eq(vanLogTable.id, id), isNull(vanLogTable.ackAt))).returning();
  res.json({ ackAt: saved?.ackAt ?? row.ackAt, ackBy: saved?.ackBy ?? row.ackBy });
});

export default router;
