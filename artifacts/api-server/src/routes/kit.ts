import { Router, type IRouter } from "express";
import { and, desc, eq, inArray, ne } from "drizzle-orm";
import { db, ordersTable, orgsTable, partnersTable, settingsTable, vanKitsTable, vansTable } from "@workspace/db";
import { vanByCode } from "./elo";
import { clean } from "./loja";

/**
 * Brindes do motorista. Trouxe a primeira família: ganha o adesivo. Bateu a meta: ganha o kit (crachá, blusa, etc.).
 * Metas, itens e custos são definidos no painel do administrador. Sem meta definida, o kit não é prometido a ninguém.
 */
const router: IRouter = Router();
type KitRules = { adesivoMeta: number; kitMeta: number | null; itens: string[] };
const DEFAULTS: KitRules = { adesivoMeta: 1, kitMeta: 10, itens: ["Crachá", "Blusa", "Pulseira", "Caneta", "Caderno"] };
const LEVELS = ["adesivo", "kit"] as const;
type Level = (typeof LEVELS)[number];

async function readSetting<T>(key: string, fallback: T): Promise<T> {
  const [row] = await db.select().from(settingsTable).where(eq(settingsTable.key, key));
  if (!row) return fallback;
  try { return { ...fallback, ...(JSON.parse(row.value) as T) }; } catch { return fallback; }
}
async function saveSetting(key: string, data: unknown) {
  const value = JSON.stringify(data);
  await db.insert(settingsTable).values({ key, value }).onConflictDoUpdate({ target: settingsTable.key, set: { value } });
}

/** Famílias que pagaram pelo código do motorista, por veículo. Para o kit só conta quem já passou dos 30 dias de desistência. */
async function familiesByVan(vanIds: number[], settled = false) {
  const out = new Map<number, number>();
  if (!vanIds.length) return out;
  const limit = Date.now() - 30 * 86_400_000;
  const rows = await db.select({ vanId: partnersTable.vanId, email: ordersTable.email, paidAt: ordersTable.paidAt }).from(ordersTable).innerJoin(partnersTable, eq(ordersTable.partnerId, partnersTable.id))
    .where(and(inArray(partnersTable.vanId, vanIds), ne(ordersTable.status, "pending"), ne(ordersTable.status, "canceled")));
  for (const id of vanIds) out.set(id, new Set(rows.filter((r) => r.vanId === id && (!settled || (r.paidAt !== null && r.paidAt.getTime() <= limit))).map((r) => r.email.toLowerCase())).size);
  return out;
}
const goalOf = (rules: KitRules, level: Level) => (level === "adesivo" ? rules.adesivoMeta : rules.kitMeta);

router.get("/driver/:code/kit", async (req, res): Promise<void> => {
  const van = (await vanByCode(req.params.code))!;
  const rules = await readSetting("kit", DEFAULTS);
  const families = van.isDemo ? 1 : (await familiesByVan([van.id])).get(van.id) ?? 0;
  const settled = van.isDemo ? 0 : (await familiesByVan([van.id], true)).get(van.id) ?? 0;
  const sent = await db.select().from(vanKitsTable).where(eq(vanKitsTable.vanId, van.id));
  res.json({ families, items: rules.itens, levels: LEVELS.filter((l) => goalOf(rules, l) !== null).map((level) => { const goal = goalOf(rules, level)!; const count = level === "kit" ? settled : families; const row = sent.find((s) => s.level === level); return { level, goal, count, reached: count >= goal, request: row ? { status: row.status, trackingCode: row.trackingCode } : null }; }) });
});

router.post("/driver/:code/kit", async (req, res): Promise<void> => {
  const van = (await vanByCode(req.params.code))!;
  if (van.isDemo) { res.status(403).json({ error: "Na demonstração nada é enviado." }); return; }
  const level = LEVELS.find((l) => l === req.body?.level);
  const rules = await readSetting("kit", DEFAULTS);
  const goal = level ? goalOf(rules, level) : null;
  if (!level || goal === null) { res.status(400).json({ error: "Brinde inválido." }); return; }
  if (((await familiesByVan([van.id], level === "kit")).get(van.id) ?? 0) < goal) { res.status(403).json({ error: "Você ainda não chegou nesta meta." }); return; }
  const b = req.body ?? {};
  const digits = (raw: unknown, max: number) => String(raw ?? "").replace(/\D/g, "").slice(0, max);
  const address = { name: clean(b.name, 120), phone: digits(b.phone, 13), cep: digits(b.cep, 8), street: clean(b.street, 160), number: clean(b.number, 20), complement: clean(b.complement, 80), neighborhood: clean(b.neighborhood, 80), city: clean(b.city, 80), state: clean(b.state, 2).toUpperCase(), ...(level === "kit" ? { size: clean(b.size, 4).toUpperCase() } : {}) };
  if (address.name.length < 3 || address.phone.length < 10 || address.cep.length !== 8 || !address.street || !address.number || !address.neighborhood || !address.city || address.state.length !== 2) { res.status(400).json({ error: "Preencha o endereço completo." }); return; }
  if (level === "kit" && !address.size) { res.status(400).json({ error: "Escolha o tamanho da blusa." }); return; }
  const [row] = await db.insert(vanKitsTable).values({ vanId: van.id, level, address }).onConflictDoNothing().returning();
  if (!row) { res.status(409).json({ error: "Este brinde já foi pedido." }); return; }
  res.status(201).json({ ok: true });
});

/* ---------- Administrador (a chave é conferida em admin.ts, no /admin) ---------- */

router.get("/admin/kits", async (_req, res): Promise<void> => {
  const rules = await readSetting("kit", DEFAULTS);
  const vans = await db.select().from(vansTable).where(eq(vansTable.isDemo, false)).orderBy(desc(vansTable.createdAt));
  const families = await familiesByVan(vans.map((v) => v.id));
  const orgs = new Map((await db.select({ id: orgsTable.id, name: orgsTable.name }).from(orgsTable)).map((o) => [o.id, o.name]));
  const kits = await db.select().from(vanKitsTable).orderBy(desc(vanKitsTable.createdAt));
  const name = new Map(vans.map((v) => [v.id, v.driverName]));
  res.json({
    rules,
    kits: kits.filter((k) => name.has(k.vanId)).map((k) => ({ id: k.id, level: k.level, status: k.status, driverName: name.get(k.vanId), address: k.address, trackingCode: k.trackingCode, createdAt: k.createdAt, sentAt: k.sentAt })),
    drivers: vans.map((v) => ({ id: v.id, driverName: v.driverName, org: v.orgId ? orgs.get(v.orgId) ?? null : null, families: families.get(v.id) ?? 0, badge: v.badgeCode })),
  });
});
router.patch("/admin/kits/:id", async (req, res): Promise<void> => {
  const sent = req.body?.sent === true;
  const [row] = await db.update(vanKitsTable).set({ status: sent ? "enviado" : "pedido", trackingCode: sent ? clean(req.body?.trackingCode, 40) || null : null, sentAt: sent ? new Date() : null }).where(eq(vanKitsTable.id, Number(req.params.id) || 0)).returning();
  if (!row) { res.status(404).json({ error: "Envio não encontrado" }); return; }
  res.json({ ok: true });
});
router.put("/admin/kit-regras", async (req, res): Promise<void> => {
  const goal = (raw: unknown) => { const n = Number(raw); return Number.isInteger(n) && n >= 1 && n <= 1000 ? n : NaN; };
  const b = req.body ?? {};
  const rules: KitRules = { adesivoMeta: goal(b.adesivoMeta), kitMeta: b.kitMeta === null || b.kitMeta === "" ? null : goal(b.kitMeta), itens: (Array.isArray(b.itens) ? b.itens : []).map((i: unknown) => clean(i, 40)).filter(Boolean).slice(0, 12) };
  if (Number.isNaN(rules.adesivoMeta) || Number.isNaN(rules.kitMeta)) { res.status(400).json({ error: "A meta é um número de famílias, a partir de 1." }); return; }
  await saveSetting("kit", rules);
  res.json(rules);
});

/** Custos digitados pelo administrador, em centavos (percentuais em centésimos). O servidor só guarda; a conta é feita na tela. */
router.get("/admin/custos", async (_req, res): Promise<void> => { res.json(await readSetting<Record<string, number>>("custos", {})); });
router.put("/admin/custos", async (req, res): Promise<void> => {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries((req.body ?? {}) as Record<string, unknown>).slice(0, 60)) if (/^[a-zA-Z0-9]{1,40}$/.test(k) && typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 1_000_000_00) out[k] = v;
  await saveSetting("custos", out);
  res.json(out);
});

export default router;
