import { Router, type IRouter } from "express";
import { and, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { childrenTable, db, notificationsTable, ordersTable, partnerPayoutsTable, partnersTable, settingsTable, usersTable, vansTable } from "@workspace/db";
import { covers, paidOrders, planState, type Cover, type PlanKind } from "../lib/plano";
import { sessionOrg } from "../lib/painel";
import { sendEmail } from "../lib/email";
import { logger } from "../lib/logger";
import { addNotification, brTime, DEMO_DOMAIN, familyOwnerId, ownerId, vanByCode } from "./elo";
import { MONTHLY_CENTS } from "../lib/precos";
import { createOrder, openOrder, PLANS, setting, type Customer } from "./loja";
import { statement } from "./parceiros";

/**
 * Recorrência: situação do plano de cada criança, renovação pelo app, avisos antes de vencer e mensalidade do motorista.
 * A InfinitePay não tem cobrança automática no checkout: a família recebe o aviso e paga pelo link (Pix ou cartão).
 * Plano vencido não desliga nada: segurança da criança não é bloqueada por pagamento. O app avisa até renovar.
 */
const router: IRouter = Router();
type Order = typeof ordersTable.$inferSelect;
const group = (list: Cover[]) => { const m = new Map<string, Cover[]>(); for (const c of list) m.set(c.bandCode, [...(m.get(c.bandCode) ?? []), c]); return m; };

async function familyKids(userId: number) {
  const rootId = await familyOwnerId(userId);
  return { rootId, kids: await db.select().from(childrenTable).where(eq(childrenTable.familyId, rootId)).orderBy(childrenTable.id) };
}

router.get("/plano", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const { kids } = await familyKids(userId);
  const orders = await paidOrders();
  const byBand = group(covers(orders));
  const bands = new Set(kids.map((k) => k.bandCode).filter(Boolean));
  const paid = orders.filter((o) => o.items.some((i) => bands.has(i.bandCode))).sort((a, b) => b.paidAt!.getTime() - a.paidAt!.getTime());
  res.json({
    prices: { anual: PLANS.anual.cents, mensal: MONTHLY_CENTS },
    children: kids.map((k) => ({ id: k.id, name: k.preferredName || k.name, photoUrl: k.photoUrl, ...planState(k.bandCode ? byBand.get(k.bandCode) ?? [] : []) })),
    payments: paid.slice(0, 24).map((o) => ({ code: o.code, at: o.paidAt, cents: o.totalCents, method: o.captureMethod, receiptUrl: o.receiptUrl })),
  });
});

router.post("/plano/renovar", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, userId));
  if (!user || user.role === "caregiver") { res.status(403).json({ error: "Só os pais renovam o plano." }); return; }
  const plan: PlanKind | null = req.body?.plan === "anual" ? "anual" : req.body?.plan === "mensal" ? "mensal" : null;
  const wanted = new Set((Array.isArray(req.body?.childIds) ? req.body.childIds : []).map(Number));
  const kids = (await familyKids(userId)).kids.filter((k) => wanted.has(k.id) && k.bandCode);
  if (!plan || !kids.length) { res.status(400).json({ error: "Escolha o plano e a criança." }); return; }
  const orders = (await paidOrders()).sort((a, b) => b.paidAt!.getTime() - a.paidAt!.getTime());
  const of = (band: string) => orders.find((o) => o.items.some((i) => i.bandCode === band && !i.onlyCard));
  const last = kids.map((k) => of(k.bandCode!));
  if (last.some((o) => !o)) { res.status(400).json({ error: "Esta criança ainda não tem plano. Peça a pulseira primeiro." }); return; }
  // Quem indicou continua ganhando na renovação. Indicações diferentes vão em pagamentos separados.
  const partners = new Set(last.map((o) => o!.partnerId));
  if (partners.size > 1) { res.status(409).json({ error: "Renove uma criança por vez: elas entraram por códigos diferentes." }); return; }
  const from = last[0]!;
  const customer: Customer = { customerName: user.name, phone: user.phone.replace(/[^\d+]/g, ""), email: user.email, cep: from.cep, street: from.street, number: from.number, complement: from.complement, neighborhood: from.neighborhood, city: from.city, state: from.state };
  const items = kids.map((k) => ({ childName: k.preferredName || k.name, color: k.bandColor ?? "tiffany", size: k.bandSize ?? "", bandCode: k.bandCode!, card: false, plan, renew: true }));
  res.status(201).json(await createOrder(req, customer, items, from.partnerId));
});

/* ---------- Mensalidade do motorista ---------- */

async function driverDue(vanId: number) {
  const [p] = await db.select().from(partnersTable).where(eq(partnersTable.vanId, vanId));
  if (!p) return null;
  const s = await statement(p);
  const open = s.months.filter((m) => m.closed && m.settledCents === null);
  return { partner: p, months: open.map((m) => m.month), dueCents: Math.max(0, -s.balanceCents) };
}
const feeItem = (due: { partner: typeof partnersTable.$inferSelect; months: string[] }, name: string) => ({ childName: `Mensalidade ${name}`, color: "", size: "", bandCode: "", card: false, onlyCard: true, driverFee: [String(due.partner.id), ...due.months] });
const feeCustomer = (customerName: string, phone: string, email = ""): Customer => ({ customerName, phone, email, cep: "", street: "", number: "", complement: "", neighborhood: "", city: "", state: "" });
const payOn = async () => !!(await setting("infinitepay_handle"));
const PAY_OFF = "O pagamento pelo app ainda não está ligado. O ELO vai avisar você.";

router.get("/driver/:code/mensalidade", async (req, res): Promise<void> => {
  const van = (await vanByCode(req.params.code))!;
  const due = van.isDemo ? null : await driverDue(van.id);
  res.json({ dueCents: due?.dueCents ?? 0, months: due?.dueCents ? due.months : [], payOn: await payOn() });
});
/** O que faltou para cobrir a mensalidade depois dos ganhos. Pagou, os meses fechados ficam acertados. */
router.post("/driver/:code/mensalidade", async (req, res): Promise<void> => {
  const van = (await vanByCode(req.params.code))!;
  const due = van.isDemo ? null : await driverDue(van.id);
  if (!due || due.dueCents < 100) { res.status(400).json({ error: "Nada para pagar agora." }); return; }
  if (!(await payOn())) { res.status(503).json({ error: PAY_OFF }); return; }
  res.status(201).json(await openOrder(req, feeCustomer(due.partner.name, due.partner.phone), [feeItem(due, van.driverName)], due.dueCents, [{ description: `Mensalidade ELO Transporte: ${van.driverName}`, price: due.dueCents, quantity: 1 }]));
});

/** Empresa: um pagamento só para todos os veículos que ficaram devendo. */
async function fleetDue(orgId: number) {
  const out = [];
  for (const van of await db.select().from(vansTable).where(eq(vansTable.orgId, orgId)).orderBy(vansTable.id)) { const due = await driverDue(van.id); if (due && due.dueCents >= 100) out.push({ ...due, name: van.driverName }); }
  return out;
}
router.get("/painel/mensalidade", async (req, res): Promise<void> => {
  const org = await sessionOrg(req, res); if (!org) return;
  const list = org.kind === "empresa" && !org.isDemo ? await fleetDue(org.id) : [];
  res.json({ dueCents: list.reduce((n, d) => n + d.dueCents, 0), vans: list.map((d) => ({ name: d.name, dueCents: d.dueCents })), payOn: await payOn() });
});
router.post("/painel/mensalidade", async (req, res): Promise<void> => {
  const org = await sessionOrg(req, res); if (!org) return;
  const list = org.kind === "empresa" && !org.isDemo ? await fleetDue(org.id) : [];
  if (!list.length) { res.status(400).json({ error: "Nada para pagar agora." }); return; }
  if (!(await payOn())) { res.status(503).json({ error: PAY_OFF }); return; }
  res.status(201).json(await openOrder(req, feeCustomer(org.contactName, org.phone, org.email), list.map((d) => feeItem(d, d.name)), list.reduce((n, d) => n + d.dueCents, 0), list.map((d) => ({ description: `Mensalidade ELO Transporte: ${d.name}`, price: d.dueCents, quantity: 1 }))));
});

/** Depois do pagamento confirmado: acerta os meses do motorista ou avisa a família que renovou. */
export async function afterPaid(order: Order) {
  try {
    for (const item of order.items) if (item.driverFee?.length) {
      const [id, ...months] = item.driverFee;
      const [p] = await db.select().from(partnersTable).where(eq(partnersTable.id, Number(id)));
      if (!p) continue;
      const s = await statement(p);
      for (const m of s.months.filter((x) => months.includes(x.month) && x.settledCents === null)) await db.insert(partnerPayoutsTable).values({ partnerId: p.id, month: m.month, cents: m.netCents, note: `Pago pelo pedido ${order.code}` }).onConflictDoNothing();
    }
    const bands = order.items.filter((i) => i.renew).map((i) => i.bandCode);
    if (!bands.length) return;
    const kids = await db.select().from(childrenTable).where(inArray(childrenTable.bandCode, bands));
    const byBand = group(covers(await paidOrders()));
    for (const k of kids) { const p = planState(byBand.get(k.bandCode!) ?? []); if (p.until) await addNotification(k.familyId, "Plano renovado", `${k.preferredName || k.name} está com o ELO em dia até ${day(p.until)}.`, "plan", `renovado:${order.code}:${k.id}`, "/plano"); }
  } catch (err) { logger.warn({ err, code: order.code }, "Acerto depois do pagamento falhou"); }
}

const day = (d: Date) => new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "America/Bahia" }).format(d);

/** Avisa 7 dias antes, na véspera e quando vence. Cada aviso sai uma vez; no app e, com e-mail configurado, por e-mail. */
export async function planReminders(now = new Date()) {
  const hour = Number(brTime(now).time.slice(0, 2));
  if (hour < 8 || hour >= 20) return;
  const byBand = group(covers(await paidOrders()));
  const bands = [...byBand.keys()];
  if (!bands.length) return;
  const kids = await db.select().from(childrenTable).where(inArray(childrenTable.bandCode, bands));
  for (const k of kids) {
    const p = planState(byBand.get(k.bandCode!)!, now);
    if (!p.until || p.days === null || p.days > 7 || p.days < -30) continue;
    const step = p.days <= 0 ? "venceu" : p.days === 1 ? "vespera" : "semana";
    const key = `plano:${k.id}:${p.until.toISOString().slice(0, 10)}:${step}`;
    const [sent] = await db.select({ id: notificationsTable.id }).from(notificationsTable).where(eq(notificationsTable.eventKey, key)).limit(1);
    if (sent) continue;
    const name = k.preferredName || k.name;
    const [title, text] = step === "venceu" ? [`O plano de ${name} venceu`, "Renove pelo app para continuar em dia."] : [`O plano de ${name} vence ${step === "vespera" ? "amanhã" : `em ${day(p.until)}`}`, "Renove em um minuto, por Pix ou cartão."];
    await addNotification(k.familyId, title, text, "plan", key, "/plano");
    const [u] = await db.select({ email: usersTable.email }).from(usersTable).where(eq(usersTable.id, k.familyId));
    if (u && !u.email.endsWith(DEMO_DOMAIN)) await sendEmail(u.email, title, text, process.env.PUBLIC_APP_URL ? { label: "Renovar", url: `${process.env.PUBLIC_APP_URL.replace(/\/+$/, "")}/plano` } : undefined).catch((err) => logger.warn({ err }, "E-mail de renovação falhou"));
  }
}

/* ---------- Administrador: receita de verdade, só do que já foi pago ---------- */

router.get("/admin/receita", async (_req, res): Promise<void> => {
  const orders = await paidOrders();
  const byBand = group(covers(orders));
  const now = new Date();
  let anual = 0, mensal = 0, expired = 0, soon = 0;
  for (const list of byBand.values()) { const p = planState(list, now); if (p.state === "vencido") { expired++; continue; } if (p.plan === "anual") anual++; else mensal++; if (p.state === "vencendo") soon++; }
  const month = brTime(now).date.slice(0, 7);
  const months = new Map<string, { cents: number; orders: number; renewals: number }>();
  for (const o of orders) { const m = brTime(o.paidAt!).date.slice(0, 7), cur = months.get(m) ?? { cents: 0, orders: 0, renewals: 0 }; months.set(m, { cents: cur.cents + o.totalCents, orders: cur.orders + 1, renewals: cur.renewals + (o.items.some((i) => i.renew) ? 1 : 0) }); }
  const drivers = await db.select({ id: partnersTable.id }).from(partnersTable).where(and(eq(partnersTable.kind, "motorista"), eq(partnersTable.active, true)));
  const pending = await db.select({ cents: ordersTable.totalCents }).from(ordersTable).where(eq(ordersTable.status, "pending"));
  const [handle] = await db.select().from(settingsTable).where(eq(settingsTable.key, "infinitepay_handle"));
  const vans = await db.select({ id: vansTable.id }).from(vansTable).where(and(eq(vansTable.isDemo, false), isNotNull(vansTable.locationAt)));
  res.json({
    month, active: { anual, mensal, soon, expired }, drivers: drivers.length, vansUsed: vans.length,
    // Mensalidade equivalente: anual dividido por 12 + mensal. É o contratado hoje, não previsão.
    monthlyCents: Math.round(anual * PLANS.anual.cents / 12) + mensal * MONTHLY_CENTS,
    months: [...months].map(([m, v]) => ({ month: m, ...v })).sort((a, b) => b.month.localeCompare(a.month)).slice(0, 12),
    pending: { orders: pending.length, cents: pending.reduce((n, o) => n + o.cents, 0) }, paymentsOn: !!handle?.value,
  });
});

export default router;
