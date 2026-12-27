import { Router, type IRouter } from "express";
import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { childrenTable, db, notificationsTable, ordersTable, partnersTable, usersTable, vansTable } from "@workspace/db";
import { covers, ligaPlanos, novoCodigoDoPlano, paidOrders, planState, type Cover } from "../lib/plano";
import { sessionOrg } from "../lib/painel";
import { sendEmail } from "../lib/email";
import { logger } from "../lib/logger";
import { addNotification, brTime, DEMO_DOMAIN, familyOwnerId, ownerId, vanByCode } from "./elo";
import { MONTHLY_CENTS } from "../lib/precos";
import { createOrder, kiwifyOn, type Customer } from "./loja";
import { kiwifyData, MAX_KIDS } from "../lib/kiwify";
import { referralPartnerId, statement } from "./parceiros";

/**
 * Recorrência: situação do plano de cada criança, renovação pelo app, avisos antes de vencer e mensalidade do motorista.
 * A Kiwify cobra a assinatura sozinha. Aqui só renova quem está sem assinatura ativa (cancelou ou o pagamento não passou).
 * Plano vencido não desliga nada: segurança da criança não é bloqueada por pagamento. O app avisa até renovar.
 */
const router: IRouter = Router();
type Order = typeof ordersTable.$inferSelect;
const group = (list: Cover[]) => { const m = new Map<string, Cover[]>(); for (const c of list) m.set(c.bandCode, [...(m.get(c.bandCode) ?? []), c]); return m; };

/** Crianças (pelo código do plano) pela situação da última assinatura paga: ativa cobra sozinha; atrasada espera o pagamento pelo link da Kiwify. */
function bandsBy(orders: Order[], situacao: "active" | "late") {
  const last = new Map<string, Order>();
  for (const o of [...orders].sort((a, b) => a.paidAt!.getTime() - b.paidAt!.getTime())) for (const i of o.items) if (i.bandCode && !i.onlyCard) last.set(i.bandCode, o);
  return new Set([...last].filter(([, o]) => kiwifyData(o.checkoutData)?.subscription === situacao).map(([band]) => band));
}

async function familyKids(userId: number) {
  const rootId = await familyOwnerId(userId);
  return { rootId, kids: await db.select().from(childrenTable).where(eq(childrenTable.familyId, rootId)).orderBy(childrenTable.id) };
}

router.get("/plano", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const { rootId } = await familyKids(userId), sobrando = await ligaPlanos(rootId), { kids } = await familyKids(userId);
  const orders = await paidOrders();
  const byBand = group(covers(orders)), auto = bandsBy(orders, "active"), late = bandsBy(orders, "late");
  const bands = new Set(kids.map((k) => k.bandCode).filter(Boolean));
  const paid = orders.filter((o) => o.items.some((i) => bands.has(i.bandCode))).sort((a, b) => b.paidAt!.getTime() - a.paidAt!.getTime());
  res.json({
    // Pago no site com um nome que não bate com nenhuma criança: a família escolhe de quem é.
    sobrando, prices: { mensal: MONTHLY_CENTS },
    children: kids.map((k) => ({ id: k.id, name: k.preferredName || k.name, photoUrl: k.photoUrl, auto: !!k.bandCode && auto.has(k.bandCode), late: !!k.bandCode && late.has(k.bandCode), ...planState(k.bandCode ? byBand.get(k.bandCode) ?? [] : []) })),
    payments: paid.slice(0, 24).map((o) => ({ code: o.code, at: o.paidAt, cents: o.totalCents, method: o.captureMethod, receiptUrl: o.receiptUrl })),
  });
});

/** Plano pago no site que ficou sem criança: a família diz de quem é. */
router.post("/plano/usar", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const { rootId, kids } = await familyKids(userId), id = Number(req.body?.childId);
  if (!kids.some((k) => k.id === id)) { res.status(404).json({ error: "Criança não encontrada" }); return; }
  const antes = await ligaPlanos(rootId);
  if (!antes || (await ligaPlanos(rootId, id)) === antes) { res.status(409).json({ error: "Esta criança já tem plano, ou não há plano pago esperando." }); return; }
  res.json({ ok: true });
});

/** Assinar ou renovar pelo app: a criança já está escolhida, então o plano entra nela assim que o pagamento cai. */
router.post("/plano/renovar", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, userId));
  if (!user || user.role === "caregiver") { res.status(403).json({ error: "Só os pais cuidam do plano." }); return; }
  const wanted = new Set((Array.isArray(req.body?.childIds) ? req.body.childIds : []).map(Number)), { kids: todas } = await familyKids(userId);
  const kids = todas.filter((k) => wanted.has(k.id));
  if (!kids.length) { res.status(400).json({ error: "Escolha a criança." }); return; }
  if (kids.length > MAX_KIDS) { res.status(400).json({ error: `Até ${MAX_KIDS} crianças por vez.` }); return; }
  const orders = (await paidOrders()).sort((a, b) => b.paidAt!.getTime() - a.paidAt!.getTime()), auto = bandsBy(orders, "active"), late = bandsBy(orders, "late");
  if (kids.some((k) => k.bandCode && auto.has(k.bandCode))) { res.status(409).json({ error: "Este plano já renova sozinho. Não precisa pagar de novo." }); return; }
  // A assinatura segue aberta na Kiwify: um pedido novo cobraria a família duas vezes.
  if (kids.some((k) => k.bandCode && late.has(k.bandCode))) { res.status(409).json({ error: "O pagamento deste mês está em aberto. Use o link que a Kiwify mandou por e-mail." }); return; }
  for (const k of kids) if (!k.bandCode) { k.bandCode = novoCodigoDoPlano(); await db.update(childrenTable).set({ bandCode: k.bandCode }).where(eq(childrenTable.id, k.id)); }
  const last = kids.map((k) => orders.find((o) => o.items.some((i) => i.bandCode === k.bandCode && !i.onlyCard)));
  // Quem indicou continua ganhando na renovação. Na primeira vez, vale o código do convite ou o transporte da família. Indicações diferentes vão em pagamentos separados.
  const nova = last.some((o) => !o) ? await referralPartnerId(req.body?.ref, user.email) : null, partners = new Set(last.map((o) => (o ? o.partnerId : nova)));
  if (partners.size > 1) { res.status(409).json({ error: "Faça uma criança por vez: elas entraram por códigos diferentes." }); return; }
  const customer: Customer = { customerName: user.name, phone: user.phone.replace(/[^\d+]/g, ""), email: user.email };
  const items = kids.map((k, n) => ({ childName: k.preferredName || k.name, bandCode: k.bandCode!, plan: "mensal" as const, ...(last[n] ? { renew: true } : {}) }));
  res.status(201).json(await createOrder(customer, items, [...partners][0] ?? null));
});

/* ---------- Mensalidade do motorista: descontada dos ganhos. A Kiwify só cobra valor fixo, então não há link para a diferença. ---------- */

async function driverDue(vanId: number) {
  const [p] = await db.select().from(partnersTable).where(eq(partnersTable.vanId, vanId));
  if (!p) return null;
  const s = await statement(p);
  const open = s.months.filter((m) => m.pendingCents !== 0);
  return { partner: p, months: open.map((m) => m.month), dueCents: Math.max(0, -s.balanceCents) };
}

router.get("/driver/:code/mensalidade", async (req, res): Promise<void> => {
  const van = (await vanByCode(req.params.code))!;
  const due = van.isDemo ? null : await driverDue(van.id);
  res.json({ dueCents: due?.dueCents ?? 0, months: due?.dueCents ? due.months : [] });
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
  res.json({ dueCents: list.reduce((n, d) => n + d.dueCents, 0), vans: list.map((d) => ({ name: d.name, dueCents: d.dueCents })) });
});

/** Depois do pagamento confirmado: avisa a família que renovou. */
export async function afterPaid(order: Order) {
  try {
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
  const orders = await paidOrders();
  const byBand = group(covers(orders)), auto = bandsBy(orders, "active"), late = bandsBy(orders, "late");
  const bands = [...byBand.keys()];
  if (!bands.length) return;
  const kids = await db.select().from(childrenTable).where(inArray(childrenTable.bandCode, bands));
  for (const k of kids) {
    const p = planState(byBand.get(k.bandCode!)!, now);
    if (!p.until || p.days === null || p.days > 7 || p.days < -30) continue;
    // Quem tem cobrança automática não recebe pedido para renovar; se o pagamento falhar, a Kiwify avisa e o aviso sai de lá.
    if (auto.has(k.bandCode!) || late.has(k.bandCode!)) continue;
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
  let active = 0, expired = 0, soon = 0;
  for (const list of byBand.values()) { const p = planState(list, now); if (p.state === "vencido") { expired++; continue; } active++; if (p.state === "vencendo") soon++; }
  const month = brTime(now).date.slice(0, 7);
  const months = new Map<string, { cents: number; orders: number; renewals: number }>();
  for (const o of orders) { const m = brTime(o.paidAt!).date.slice(0, 7), cur = months.get(m) ?? { cents: 0, orders: 0, renewals: 0 }; months.set(m, { cents: cur.cents + o.totalCents, orders: cur.orders + 1, renewals: cur.renewals + (o.items.some((i) => i.renew) ? 1 : 0) }); }
  const drivers = await db.select({ id: partnersTable.id }).from(partnersTable).where(and(eq(partnersTable.kind, "motorista"), eq(partnersTable.active, true)));
  const pending = await db.select({ cents: ordersTable.totalCents }).from(ordersTable).where(eq(ordersTable.status, "pending"));
  const vans = await db.select({ id: vansTable.id }).from(vansTable).where(and(eq(vansTable.isDemo, false), isNotNull(vansTable.locationAt)));
  res.json({
    month, active: { mensal: active, soon, expired }, drivers: drivers.length, vansUsed: vans.length,
    // O contratado hoje, não previsão.
    monthlyCents: active * MONTHLY_CENTS,
    months: [...months].map(([m, v]) => ({ month: m, ...v })).sort((a, b) => b.month.localeCompare(a.month)).slice(0, 12),
    pending: { orders: pending.length, cents: pending.reduce((n, o) => n + o.cents, 0) }, paymentsOn: await kiwifyOn(),
  });
});

export default router;
