import { randomBytes, randomInt } from "node:crypto";
import { Router, type IRouter, type Request, type Response } from "express";
import { and, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { childrenTable, db, gatesTable, gateVisitsTable, orgsTable, vansTable } from "@workspace/db";
import { absencesOn, isAbsent } from "../lib/faltas";
import { allowed, ipOf } from "./achados";
import { addNotification, brTime, driverPhotoUrl, lastBandEvents, meters, ownedChild, ownerId, type Point } from "./elo";
import { clean } from "./loja";
import { siteOrigin } from "./parceiros";

/**
 * Onde o transporte pega a criança: casa, condomínio ou ponto de encontro. No condomínio entra a portaria:
 * o morador já autorizou o transporte ao conectar a criança; o porteiro vê quem está vindo e libera a entrada.
 * A família e o motorista ficam sabendo na hora.
 */
const router: IRouter = Router();
type Gate = typeof gatesTable.$inferSelect;
type Van = typeof vansTable.$inferSelect;
export const HOME_KINDS = ["casa", "condominio", "ponto"] as const;
const NEAR_M = 700;
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const newGateCode = () => Array.from({ length: 6 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");
const parse = (raw: unknown) => { const c = String(raw ?? "").trim().toUpperCase().replace(/[^A-Z0-9]/g, ""); return /^[A-Z0-9]{6}$/.test(c) ? c : null; };
async function gateByCode(raw: unknown) { const code = parse(raw); if (!code) return undefined; const [g] = await db.select().from(gatesTable).where(eq(gatesTable.code, code)); return g; }
const gateUrl = (req: Request, g: Gate) => `${siteOrigin(req)}/portaria/${g.code}?k=${encodeURIComponent(g.key)}`;
const periodNow = () => (Number(brTime().time.slice(0, 2)) < 12 ? "manha" : "tarde") as "manha" | "tarde";

/** Situação de hoje em cada portaria, para o motorista e para os pais. */
export async function gateStatus(gateIds: number[], vanId: number) {
  if (!gateIds.length) return new Map<number, { name: string; status: string; byName: string | null; time: string | null }>();
  const gates = await db.select().from(gatesTable).where(inArray(gatesTable.id, gateIds));
  const visits = await db.select().from(gateVisitsTable).where(and(inArray(gateVisitsTable.gateId, gateIds), eq(gateVisitsTable.vanId, vanId), eq(gateVisitsTable.date, brTime().date), eq(gateVisitsTable.period, periodNow())));
  return new Map(gates.map((g) => { const v = visits.find((x) => x.gateId === g.id); return [g.id, { name: g.name, status: v?.status ?? "esperado", byName: v?.byName ?? null, time: v?.decidedAt ? brTime(v.decidedAt).time : null }]; }));
}

/** O transporte está chegando perto do condomínio: aparece na tela da portaria com aviso sonoro. */
export async function gateNear(van: Van, pos: Point) {
  const kids = await db.select({ id: childrenTable.id, gateId: childrenTable.gateId, lat: childrenTable.homeLat, lng: childrenTable.homeLng }).from(childrenTable).where(and(eq(childrenTable.vanId, van.id), isNotNull(childrenTable.gateId)));
  if (!kids.length) return;
  const { date } = brTime(), period = periodNow();
  const absent = await absencesOn(kids.map((k) => k.id), date);
  const near = new Set(kids.filter((k) => k.lat != null && k.lng != null && !isAbsent(absent.get(k.id), period) && meters(pos, [k.lat, k.lng]) <= NEAR_M).map((k) => k.gateId!));
  for (const gateId of near) await db.insert(gateVisitsTable).values({ gateId, vanId: van.id, date, period, status: "chegando", nearAt: new Date() })
    .onConflictDoUpdate({ target: [gateVisitsTable.gateId, gateVisitsTable.vanId, gateVisitsTable.date, gateVisitsTable.period], set: { nearAt: new Date(), status: "chegando" }, setWhere: eq(gateVisitsTable.status, "esperado") });
}

/* ---------- Pais ---------- */

async function mine(req: Request, res: Response) {
  const userId = await ownerId(req, res); if (!userId) return null;
  const child = await ownedChild(Number(req.params.childId), userId);
  if (!child) { res.status(404).json({ error: "Criança não encontrada" }); return null; }
  return { userId, child };
}
async function placeOf(req: Request, child: typeof childrenTable.$inferSelect, userId: number) {
  const [g] = child.gateId ? await db.select().from(gatesTable).where(eq(gatesTable.id, child.gateId)) : [];
  const today = g && child.vanId ? (await gateStatus([g.id], child.vanId)).get(g.id) ?? null : null;
  return {
    kind: child.homeKind, unit: child.homeUnit, note: child.homeNote, label: child.homeLabel, set: child.homeLat != null, hasVan: child.vanId !== null,
    // O link abre a tela do porteiro: só quem criou a portaria recebe. Os outros moradores usam o código.
    gate: g ? { name: g.name, code: g.code, url: g.createdBy === userId ? gateUrl(req, g) : null, active: !!g.lastSeenAt, today } : null,
  };
}

router.get("/children/:childId/embarque", async (req, res): Promise<void> => {
  const m = await mine(req, res); if (!m) return;
  res.json(await placeOf(req, m.child, m.userId));
});

router.put("/children/:childId/embarque", async (req, res): Promise<void> => {
  const m = await mine(req, res); if (!m) return;
  const b = req.body ?? {};
  const kind = HOME_KINDS.find((k) => k === b.kind);
  if (!kind) { res.status(400).json({ error: "Escolha casa, condomínio ou ponto de encontro." }); return; }
  const [child] = await db.update(childrenTable).set({
    homeKind: kind, homeUnit: kind === "condominio" ? clean(b.unit, 60) || null : null, homeNote: clean(b.note, 160) || null,
    ...(kind === "condominio" ? {} : { gateId: null }),
  }).where(eq(childrenTable.id, m.child.id)).returning();
  res.json(await placeOf(req, child, m.userId));
});

/** Cria a portaria do condomínio ou entra numa que já existe, pelo código. */
router.post("/children/:childId/portaria", async (req, res): Promise<void> => {
  const m = await mine(req, res); if (!m) return;
  if (!allowed(`portaria:${m.userId}`, 20, 60 * 60_000)) { res.status(429).json({ error: "Muitas tentativas. Aguarde alguns minutos." }); return; }
  if (m.child.homeLat == null || m.child.homeLng == null) { res.status(400).json({ error: "Marque primeiro o endereço no mapa." }); return; }
  let gate: Gate | undefined;
  if (req.body?.code) {
    gate = await gateByCode(req.body.code);
    if (!gate) { res.status(404).json({ error: "Código da portaria não encontrado." }); return; }
    if (gate.lat != null && gate.lng != null && meters([gate.lat, gate.lng], [m.child.homeLat, m.child.homeLng]) > 1500) { res.status(400).json({ error: `O endereço marcado fica longe de ${gate.name}. Confira o código e o mapa.` }); return; }
  } else {
    const name = clean(req.body?.name, 80);
    if (name.length < 3) { res.status(400).json({ error: "Informe o nome do condomínio." }); return; }
    [gate] = await db.insert(gatesTable).values({ code: newGateCode(), key: randomBytes(12).toString("base64url"), name, lat: m.child.homeLat, lng: m.child.homeLng, createdBy: m.userId }).returning();
  }
  const [child] = await db.update(childrenTable).set({ gateId: gate.id, homeKind: "condominio" }).where(eq(childrenTable.id, m.child.id)).returning();
  res.status(201).json(await placeOf(req, child, m.userId));
});
router.delete("/children/:childId/portaria", async (req, res): Promise<void> => {
  const m = await mine(req, res); if (!m) return;
  const [child] = await db.update(childrenTable).set({ gateId: null }).where(eq(childrenTable.id, m.child.id)).returning();
  res.json(await placeOf(req, child, m.userId));
});

/* ---------- Porteiro (o link do morador é a chave) ---------- */

async function guard(req: Request, res: Response) {
  if (!allowed(`porteiro:${ipOf(req)}`, 1500, 60 * 60_000)) { res.status(429).json({ error: "Muitas consultas. Aguarde um minuto." }); return null; }
  const g = await gateByCode(req.params.code);
  if (!g || String(req.get("x-gate-key") ?? "") !== g.key) { res.status(403).json({ error: "Este link não vale mais. Peça outro ao morador." }); return null; }
  if (!g.lastSeenAt || Date.now() - g.lastSeenAt.getTime() > 60_000) await db.update(gatesTable).set({ lastSeenAt: new Date() }).where(eq(gatesTable.id, g.id));
  return g;
}

router.get("/portaria/:code", async (req, res): Promise<void> => {
  const g = await guard(req, res); if (!g) return;
  const { date, time } = brTime(), period = periodNow();
  const kids = await db.select().from(childrenTable).where(and(eq(childrenTable.gateId, g.id), isNotNull(childrenTable.vanId))).orderBy(childrenTable.name);
  const ids = kids.map((k) => k.id), vanIds = [...new Set(kids.map((k) => k.vanId!))];
  const vans = vanIds.length ? await db.select().from(vansTable).where(inArray(vansTable.id, vanIds)) : [];
  const orgIds = [...new Set(vans.map((v) => v.orgId).filter((x): x is number => x !== null))];
  const orgs = new Map((orgIds.length ? await db.select({ id: orgsTable.id, name: orgsTable.name }).from(orgsTable).where(inArray(orgsTable.id, orgIds)) : []).map((o) => [o.id, o.name]));
  const [absent, last, visits]: [Awaited<ReturnType<typeof absencesOn>>, Awaited<ReturnType<typeof lastBandEvents>>, (typeof gateVisitsTable.$inferSelect)[]] = await Promise.all([absencesOn(ids, date), lastBandEvents(ids), vanIds.length ? db.select().from(gateVisitsTable).where(eq(gateVisitsTable.gateId, g.id)).orderBy(desc(gateVisitsTable.id)).limit(40) : []]);
  const row = visits.filter((v) => v.date === date && v.period === period);
  const RANK: Record<string, number> = { chegando: 0, esperado: 1, liberado: 2, negado: 3 };
  res.json({
    name: g.name, time, period,
    vans: vans.map((v) => {
      const visit = row.find((x) => x.vanId === v.id);
      const live = !!v.locationAt && Date.now() - v.locationAt.getTime() < 3 * 60_000;
      const at: Point | null = g.lat != null && g.lng != null ? [g.lat, g.lng] : null;
      const list = kids.filter((k) => k.vanId === v.id && !isAbsent(absent.get(k.id), period));
      return {
        id: v.id, driverName: v.driverName, photoUrl: driverPhotoUrl(v), plate: v.plate, model: v.model, tipo: v.tipo, company: v.orgId ? orgs.get(v.orgId) ?? null : null, badge: v.badgeCode,
        live, meters: live && at && v.lat != null && v.lng != null ? Math.round(meters([v.lat, v.lng], at)) : null,
        status: visit?.status ?? "esperado", byName: visit?.byName ?? null, decidedAt: visit?.decidedAt ? brTime(visit.decidedAt).time : null,
        kids: list.map((k) => ({ name: (k.preferredName || k.name).split(" ")[0], unit: k.homeUnit, done: last.get(k.id)?.type === (period === "manha" ? "board" : "alight") })),
      };
    }).filter((v) => v.kids.length).sort((a, b) => RANK[a.status] - RANK[b.status] || (a.meters ?? 1e9) - (b.meters ?? 1e9)),
    log: visits.filter((v) => v.decidedAt).slice(0, 20).map((v) => ({ id: v.id, driverName: vans.find((x) => x.id === v.vanId)?.driverName ?? "Transporte", status: v.status, byName: v.byName, date: v.date, time: brTime(v.decidedAt!).time })),
  });
});

router.post("/portaria/:code/decisao", async (req, res): Promise<void> => {
  const g = await guard(req, res); if (!g) return;
  const vanId = Number(req.body?.vanId) || 0, ok = req.body?.ok === true, byName = clean(req.body?.byName, 40) || "Portaria";
  const kids = await db.select().from(childrenTable).where(and(eq(childrenTable.gateId, g.id), eq(childrenTable.vanId, vanId)));
  const [van] = kids.length ? await db.select().from(vansTable).where(eq(vansTable.id, vanId)) : [];
  if (!van) { res.status(404).json({ error: "Este transporte não busca ninguém aqui." }); return; }
  const { date, time } = brTime(), period = periodNow(), status = ok ? "liberado" : "negado";
  await db.insert(gateVisitsTable).values({ gateId: g.id, vanId, date, period, status, byName, decidedAt: new Date() })
    .onConflictDoUpdate({ target: [gateVisitsTable.gateId, gateVisitsTable.vanId, gateVisitsTable.date, gateVisitsTable.period], set: { status, byName, decidedAt: new Date() } });
  const absent = await absencesOn(kids.map((k) => k.id), date);
  const families = [...new Set(kids.filter((k) => !isAbsent(absent.get(k.id), period)).map((k) => k.familyId))];
  await Promise.all(families.map((id) => addNotification(id, ok ? "A portaria liberou a entrada" : "A portaria não liberou a entrada", `${van.driverName} · ${g.name}, às ${time}. ${byName} respondeu.`, "van", `portaria:${g.id}:${vanId}:${date}:${period}:${status}`)));
  res.json({ ok: true });
});

export default router;
