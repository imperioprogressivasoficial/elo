import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { Router, type IRouter, type Request } from "express";
import { and, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { childrenTable, db, ordersTable, partnersTable, settingsTable } from "@workspace/db";
import { logger } from "../lib/logger";
import { avisaPago } from "../lib/avisa-pedido";
import { addNotification } from "./elo";
import { novoCodigoDoPlano } from "../lib/plano";
import { referralPartnerId } from "./parceiros";
import { afterPaid } from "./plano";
import { canalDe } from "../lib/canal";
import { checkoutUrl, kiwifyData, MAX_KIDS, planById, planFor, validSignature, type KiwifyData, type KiwifyEvent, type KiwifyPlan } from "../lib/kiwify";
import { MONTHLY_CENTS } from "../lib/precos";
/**
 * Loja da página de vendas: carrinho → pedido → checkout da Kiwify → plano ativo.
 * Preço por criança: R$ 19,90 por mês, desde o primeiro. Não há nada para entregar: pagou, o plano entra na criança.
 * O token do webhook da Kiwify fica no banco (elo_settings), configurado pela página de pedidos; sem ele o pedido é salvo e o pagamento é combinado depois.
 */
const router: IRouter = Router();

/** O plano anual saiu de venda em 23/12/2026. O tipo continua para ler pedidos antigos. */
export type Plan = "anual" | "mensal";
const STATUS = ["pending", "delivered", "canceled"] as const;
/** Pedido pago fica como "delivered". Os outros nomes são de pedidos de 2026, que tinham entrega. */
const STATUS_LABEL: Record<string, string> = { pending: "Aguardando pagamento", paid: "Plano ativo", production: "Plano ativo", shipped: "Plano ativo", delivered: "Plano ativo", canceled: "Cancelado" };
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

const newOrderCode = () => Array.from({ length: 8 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");
const nowIso = () => new Date().toISOString();

export async function setting(key: string) {
  const [row] = await db.select().from(settingsTable).where(eq(settingsTable.key, key));
  return row?.value ?? null;
}
export async function saveSetting(key: string, value: string) {
  await db.insert(settingsTable).values({ key, value }).onConflictDoUpdate({ target: settingsTable.key, set: { value } });
}

/** Chave da página de pedidos: ELO_ADMIN_KEY, ou derivada do SESSION_SECRET do servidor. */
function adminKey() {
  if (process.env.ELO_ADMIN_KEY) return process.env.ELO_ADMIN_KEY;
  const secret = process.env.SESSION_SECRET;
  return secret ? createHmac("sha256", secret).update("elo-admin-pedidos").digest("hex").slice(0, 24) : null;
}
export function isAdmin(req: Request) {
  const expected = adminKey();
  const given = String(req.headers["x-admin-key"] ?? "");
  if (!expected || given.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(given), Buffer.from(expected));
}

/** O que o cliente vê do próprio pedido (sem e-mail nem telefone). */
function publicOrder(o: typeof ordersTable.$inferSelect) {
  return {
    code: o.code, status: o.status, statusLabel: STATUS_LABEL[o.status] ?? o.status, firstName: o.customerName.split(" ")[0],
    items: o.items.filter((i) => !i.onlyCard).map((i) => ({ childName: i.childName, renew: !!i.renew })),
    totalCents: o.totalCents, checkoutUrl: o.status === "pending" ? o.checkoutUrl : null, receiptUrl: o.receiptUrl, captureMethod: o.captureMethod,
    history: o.history, createdAt: o.createdAt, paidAt: o.paidAt,
  };
}

export function clean(v: unknown, max = 120) { return String(v ?? "").trim().slice(0, max); }

/** `bandCode` é o código do plano da criança: liga o pedido, as renovações e a comissão. */
export type Item = { childName: string; bandCode: string; plan?: Plan; renew?: boolean; planCents?: number };
const paraBanco = (i: Item) => ({ color: "", size: "", card: false, ...i });

function readCustomer(b: Record<string, unknown>) {
  const customer = { customerName: clean(b.name, 80), phone: clean(b.phone, 20).replace(/[^\d+]/g, ""), email: clean(b.email, 120).toLowerCase() };
  const error = customer.customerName.split(" ").filter(Boolean).length < 2 ? "Informe nome e sobrenome."
    : customer.phone.replace(/\D/g, "").length < 10 ? "Informe o celular com DDD."
    : !/^\S+@\S+\.\S+$/.test(customer.email) ? "Informe um e-mail válido."
    : null;
  return { customer, error };
}

export type Customer = ReturnType<typeof readCustomer>["customer"];
export const kiwifyOn = async () => !!(await setting("kiwify_token"));

/** Salva o pedido e devolve o link da Kiwify com o plano certo para a quantidade de crianças. */
export async function createOrder(customer: Customer, list: Item[], partnerId: number | null = null, origem: string | null = null) {
  // A comissão sai do preço que a família pagou, mesmo que a tabela mude depois.
  const items = list.map((i) => paraBanco({ ...i, planCents: MONTHLY_CENTS })), code = newOrderCode();
  const plan = (await kiwifyOn()) ? planFor(items.length) : null, url = plan ? checkoutUrl(plan, code, customer) : null;
  await db.insert(ordersTable).values({
    code, ...customer, cep: "", street: "", number: "", neighborhood: "", city: "", state: "", items, totalCents: items.length * MONTHLY_CENTS, partnerId, origem, history: [{ status: "pending", at: nowIso() }],
    ...(url ? { checkoutUrl: url, checkoutData: { provider: "kiwify", planId: plan!.id } satisfies KiwifyData } : {}),
  });
  return { code, checkoutUrl: url };
}

router.post("/loja/pedidos", async (req, res): Promise<void> => {
  const b = req.body ?? {};
  const items: Item[] = (Array.isArray(b.items) ? b.items.slice(0, 10) : []).map((i: Record<string, unknown>) => ({ childName: clean(i?.childName, 60), bandCode: novoCodigoDoPlano(), plan: "mensal" }));
  if (!items.length) { res.status(400).json({ error: "Escreva o nome da criança." }); return; }
  if (items.length > MAX_KIDS) { res.status(400).json({ error: `Até ${MAX_KIDS} crianças por pedido. Para mais, faça outro pedido.` }); return; }
  if (items.some((i) => i.childName.length < 2)) { res.status(400).json({ error: "Escreva o nome de cada criança." }); return; }
  const { customer, error } = readCustomer(b);
  if (error) { res.status(400).json({ error }); return; }
  res.status(201).json(await createOrder(customer, items, await referralPartnerId(b.ref, customer.email), canalDe(b.origem)));
});

router.get("/loja/pedidos/:code", async (req, res): Promise<void> => {
  const [order] = await db.select().from(ordersTable).where(eq(ordersTable.code, String(req.params.code).toUpperCase()));
  if (!order) { res.status(404).json({ error: "Pedido não encontrado. Confira o código." }); return; }
  res.json(publicOrder(order));
});

/* ---------- Avisos da Kiwify ---------- */

type Order = typeof ordersTable.$inferSelect;
type Notice = { at: string; event: string; ok: boolean; text: string };
/** Guarda os últimos avisos para a equipe conferir. Sem dados do cliente. */
async function logNotice(event: string, ok: boolean, text: string) {
  let list: Notice[] = [];
  try { list = JSON.parse((await setting("kiwify_avisos")) ?? "[]") as Notice[]; } catch { /* começa de novo */ }
  await saveSetting("kiwify_avisos", JSON.stringify([{ at: nowIso(), event, ok, text }, ...list].slice(0, 20)));
}
const notifyFamilies = async (order: Order, title: string, text: string, key: string) => {
  const bands = order.items.map((i) => i.bandCode).filter(Boolean);
  if (!bands.length) return;
  const kids = await db.select({ familyId: childrenTable.familyId }).from(childrenTable).where(inArray(childrenTable.bandCode, bands));
  for (const id of new Set(kids.map((k) => k.familyId))) await addNotification(id, title, text, "plan", `${key}:${id}`, "/plano");
};
/** O pedido é deste plano da Kiwify? Pedido feito antes de a loja ligar não guardou o plano: compara pela quantidade de crianças. */
const mesmoPlano = (o: Order, plan: KiwifyPlan) => { const d = kiwifyData(o.checkoutData), n = o.items.filter((i) => !i.onlyCard); return d ? d.planId === plan.id : planFor(n.length)?.id === plan.id; };
const bySubscription = (id: string) => eq(sql`${ordersTable.checkoutData}->>'subscriptionId'`, id);

/** Percentual de quem indicou no dia do pagamento, gravado em cada criança: mudar a regra depois não muda o que já foi pago. */
async function comPercentual(items: Order["items"], partnerId: number | null): Promise<Order["items"]> {
  const [p] = partnerId ? await db.select({ pct: partnersTable.sharePct }).from(partnersTable).where(eq(partnersTable.id, partnerId)) : [];
  return p ? items.map((i) => (i.onlyCard ? i : { ...i, sharePct: p.pct })) : items;
}

/** Primeira cobrança confirma o pedido. Cada cobrança seguinte da mesma assinatura vira uma renovação paga, da mesma criança. */
async function kiwifyPaid(e: KiwifyEvent) {
  const orderId = clean(e.order_id, 80), subId = clean(e.subscription_id ?? e.Subscription?.id, 80);
  const plan = planById(e.Subscription?.plan?.id);
  if (!orderId || !plan) return { ok: false, text: "Pagamento de um plano que não é do ELO." };
  if (!subId) return { ok: false, text: `Pagamento ${orderId} sem assinatura. Confira na Kiwify.` };
  const now = new Date();
  const paid = {
    transactionNsu: orderId, captureMethod: /pix/.test(e.payment_method ?? "") ? "pix" : clean(e.payment_method, 30) || null, paidAt: now, updatedAt: now,
    checkoutData: { provider: "kiwify", planId: plan.id, subscriptionId: subId, subscription: "active", nextPayment: e.Subscription?.next_payment ?? null } satisfies KiwifyData,
  };
  const result = await db.transaction(async (tx) => {
    // Dois avisos da mesma assinatura ao mesmo tempo entram um de cada vez.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${subId}))`);
    const [seen] = await tx.select().from(ordersTable).where(eq(ordersTable.transactionNsu, orderId)).limit(1);
    if (seen) return { order: null, text: `Pedido ${seen.code} já estava pago.` };
    const code = clean(e.TrackingParameters?.s1 || e.TrackingParameters?.sck, 12).toUpperCase(), email = clean(e.Customer?.email).toLowerCase();
    let [prev] = await tx.select().from(ordersTable).where(bySubscription(subId)).orderBy(desc(ordersTable.paidAt)).limit(1);
    if (!prev) {
      // Pedido que a equipe marcou como pago à mão antes de o aviso chegar: liga a assinatura a ele, para as renovações entrarem.
      const aMao = and(ne(ordersTable.status, "pending"), ne(ordersTable.status, "canceled"), isNull(ordersTable.transactionNsu), code ? eq(ordersTable.code, code) : eq(ordersTable.email, email));
      const list = (code || email ? await tx.select().from(ordersTable).where(aMao).orderBy(desc(ordersTable.paidAt)) : []).filter((o) => mesmoPlano(o, plan));
      if (list.length === 1) {
        const o = list[0]!;
        if (now.getTime() - (o.paidAt ?? o.createdAt).getTime() < 20 * 86_400_000) {
          const [order] = await tx.update(ordersTable).set({ transactionNsu: paid.transactionNsu, captureMethod: paid.captureMethod, checkoutData: paid.checkoutData, updatedAt: now }).where(eq(ordersTable.id, o.id)).returning();
          return { order: null, text: `Pagamento ligado ao pedido ${order!.code}, que já estava marcado como pago.` };
        }
        [prev] = await tx.update(ordersTable).set({ checkoutData: paid.checkoutData, updatedAt: now }).where(eq(ordersTable.id, o.id)).returning();
      }
    }
    if (prev) {
      const items = await comPercentual(prev.items.filter((i) => !i.onlyCard).map((i) => paraBanco({ childName: i.childName, bandCode: i.bandCode, plan: plan.plan, renew: true, planCents: i.planCents })), prev.partnerId);
      const { id: _id, code: _code, trackingCode: _t, receiptUrl: _r, createdAt: _c, checkoutUrl: _u, envio: _e, externo: _x, ...same } = prev;
      const at = now.toISOString();
      const [order] = await tx.insert(ordersTable).values({ ...same, ...paid, code: newOrderCode(), status: "delivered", items, totalCents: items.reduce((n, i) => n + (i.planCents ?? 0), 0), history: [{ status: "paid", at }, { status: "delivered", at, note: "renovação" }] }).returning();
      return { order: order!, text: `Renovação ${order!.code} do pedido ${prev.code}.` };
    }
    const pending = eq(ordersTable.status, "pending"), samePlan = eq(sql`${ordersTable.checkoutData}->>'planId'`, plan.id);
    let [found] = code ? await tx.select().from(ordersTable).where(and(eq(ordersTable.code, code), pending)) : [];
    if (found && kiwifyData(found.checkoutData)?.planId !== plan.id) return { order: null, bad: true, text: `Pedido ${code} pago com outro plano. Confira na Kiwify.` };
    if (!found && !code) {
      // Sem o código do pedido: só confirma quando existe um único pedido em aberto com o mesmo e-mail e plano.
      const list = email ? await tx.select().from(ordersTable).where(and(eq(ordersTable.email, email), pending, samePlan)).limit(2) : [];
      if (list.length === 1) found = list[0];
    }
    if (!found) return { order: null, bad: true, text: `Pagamento ${orderId} sem pedido em aberto. Confira na Kiwify.` };
    const at = now.toISOString();
    // A família pode ter ligado o transporte entre o pedido e o pagamento: ainda conta para quem trouxe.
    const trouxe = found.partnerId ?? (await referralPartnerId("", found.email));
    const [order] = await tx.update(ordersTable).set({ ...paid, partnerId: trouxe, items: await comPercentual(found.items, trouxe), status: "delivered", history: [...found.history, { status: "paid", at }, { status: "delivered", at }] }).where(eq(ordersTable.id, found.id)).returning();
    return { order: order!, text: `Pedido ${order!.code} pago.` };
  });
  if (result.order) { await afterPaid(result.order); await avisaPago(result.order); }
  return { ok: !("bad" in result), text: result.text };
}

async function kiwifyEvent(e: KiwifyEvent) {
  const type = clean(e.webhook_event_type, 40), orderId = clean(e.order_id, 80), subId = clean(e.subscription_id ?? e.Subscription?.id, 80);
  if ((type === "order_approved" || type === "subscription_renewed") && e.order_status === "paid") return kiwifyPaid(e);
  if (type === "order_refunded" || type === "chargeback") {
    const [order] = await db.select().from(ordersTable).where(eq(ordersTable.transactionNsu, orderId));
    if (!order) return { ok: false, text: `Devolução ${orderId} sem pedido no ELO.` };
    if (order.status !== "canceled") await db.update(ordersTable).set({ status: "canceled", history: [...order.history, { status: "canceled", at: nowIso(), note: type === "chargeback" ? "contestado no cartão" : "devolvido" }], updatedAt: new Date() }).where(eq(ordersTable.id, order.id));
    return { ok: true, text: `Pedido ${order.code} ${type === "chargeback" ? "contestado" : "devolvido"}.` };
  }
  if (type === "subscription_canceled" || type === "subscription_late") {
    // Aviso de atraso que chegou depois do pagamento da mesma cobrança: não vale mais.
    const [pago] = type === "subscription_late" && orderId ? await db.select({ code: ordersTable.code }).from(ordersTable).where(eq(ordersTable.transactionNsu, orderId)) : [];
    if (pago) return { ok: true, text: `Pedido ${pago.code} já estava pago.` };
    const list = subId ? await db.select().from(ordersTable).where(bySubscription(subId)).orderBy(desc(ordersTable.paidAt)) : [];
    if (!list.length) return { ok: false, text: `Assinatura ${subId} sem pedido no ELO.` };
    const state = type === "subscription_late" ? "late" : "canceled";
    for (const o of list) await db.update(ordersTable).set({ checkoutData: { ...kiwifyData(o.checkoutData)!, subscription: state }, updatedAt: new Date() }).where(eq(ordersTable.id, o.id));
    if (state === "late") await notifyFamilies(list[0]!, "O pagamento do plano não passou", "Confira o cartão ou o Pix. A Kiwify mandou um e-mail com o link para pagar.", `atraso:${orderId || subId}`);
    return { ok: true, text: `Pedido ${list[0]!.code}: assinatura ${state === "late" ? "atrasada" : "cancelada"}.` };
  }
  return { ok: true, text: "Aviso recebido, nada para mudar." };
}

/** Só vale com a assinatura do token. Erro nosso devolve 500 e a Kiwify manda de novo. */
router.post("/loja/kiwify/webhook", async (req, res): Promise<void> => {
  const token = await setting("kiwify_token");
  if (!token) { res.status(503).json({ error: "Kiwify desligada." }); return; }
  if (!validSignature((req as Request & { rawBody?: Buffer }).rawBody, req.query.signature, token)) { res.status(401).json({ error: "Assinatura inválida." }); return; }
  const event = (req.body ?? {}) as KiwifyEvent;
  try {
    const r = await kiwifyEvent(event);
    await logNotice(clean(event.webhook_event_type, 40) || "teste", r.ok, r.text);
    if (!r.ok) logger.warn({ orderId: event.order_id }, r.text);
    res.json({ ok: true });
  } catch (err) {
    logger.error({ err, orderId: event.order_id }, "Aviso da Kiwify falhou");
    res.status(500).json({ error: "Tente de novo." });
  }
});

/* ---------- Página de pedidos (equipe ELO) ---------- */

router.get("/loja/admin/pedidos", async (req, res): Promise<void> => {
  if (!isAdmin(req)) { res.status(401).json({ error: "Chave inválida." }); return; }
  const orders = await db.select().from(ordersTable).orderBy(desc(ordersTable.createdAt)).limit(300);
  res.json({ orders: orders.map((o) => ({ code: o.code, status: o.status, customerName: o.customerName, phone: o.phone, email: o.email, items: o.items, totalCents: o.totalCents, origem: o.origem, createdAt: o.createdAt, paidAt: o.paidAt })), kiwify: await kiwifyOn(), notices: JSON.parse((await setting("kiwify_avisos")) ?? "[]") });
});

router.patch("/loja/admin/pedidos/:code", async (req, res): Promise<void> => {
  if (!isAdmin(req)) { res.status(401).json({ error: "Chave inválida." }); return; }
  const [order] = await db.select().from(ordersTable).where(eq(ordersTable.code, String(req.params.code).toUpperCase()));
  if (!order) { res.status(404).json({ error: "Pedido não encontrado." }); return; }
  const status = req.body?.status ? String(req.body.status) : order.status;
  if (status !== order.status && !(STATUS as readonly string[]).includes(status)) { res.status(400).json({ error: "Situação inválida." }); return; }
  const history = status !== order.status ? [...order.history, { status, at: nowIso() }] : order.history;
  const pagou = status !== "pending" && status !== "canceled" && !order.paidAt;
  const [updated] = await db.update(ordersTable).set({ status, history, updatedAt: new Date(), ...(pagou ? { paidAt: new Date(), items: await comPercentual(order.items, order.partnerId) } : {}) })
    .where(eq(ordersTable.id, order.id)).returning();
  if (order.status === "pending" && status === "delivered") { await afterPaid(updated!); await avisaPago(updated!); }
  res.json({ code: updated!.code, status: updated!.status });
});

router.put("/loja/admin/kiwify", async (req, res): Promise<void> => {
  if (!isAdmin(req)) { res.status(401).json({ error: "Chave inválida." }); return; }
  const token = clean(req.body?.token, 200);
  if (token && !/^[\x21-\x7e]{6,200}$/.test(token)) { res.status(400).json({ error: "Token inválido. Copie o token do webhook na Kiwify." }); return; }
  if (token) await saveSetting("kiwify_token", token);
  else await db.delete(settingsTable).where(eq(settingsTable.key, "kiwify_token"));
  res.json({ kiwify: !!token });
});

export default router;
