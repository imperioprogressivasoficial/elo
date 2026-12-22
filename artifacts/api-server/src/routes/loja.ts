import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { Router, type IRouter, type Request, type Response } from "express";
import { and, desc, eq } from "drizzle-orm";
import { db, ordersTable, settingsTable, usersTable } from "@workspace/db";
import { logger } from "../lib/logger";
import { newBandCode, ownedChild, ownerId } from "./elo";
import { ensureCardCode } from "./cartao-docs";
import { referralPartnerId } from "./parceiros";
import { afterPaid } from "./plano";

import { ANNUAL_CENTS, CARD_CENTS, EXTRA_CENTS, MONTHLY_CENTS, SETUP_CENTS } from "../lib/precos";
/**
 * Loja da página de vendas: carrinho → pedido → Checkout InfinitePay → rastreio do pedido.
 * Preço: o app é a assinatura e a pulseira vai de presente. Plano anual R$ 239,90 (sem adesão) ou mensal R$ 29,90 + adesão de R$ 29,90
 * (cobrados hoje: adesão + 1º mês). Cartão de documentos R$ 29,90 e pulseira extra (reserva) R$ 39,90, pagos uma vez.
 * O cartão tem código próprio (QR → /d/CÓDIGO) e abre os documentos só com o PIN dos pais; o cartão no celular é grátis no app. A InfiniteTag fica no banco (elo_settings),
 * configurada pela página de pedidos; sem ela o pedido é salvo e o pagamento é combinado depois.
 */
const router: IRouter = Router();

export const PLANS = {
  anual: { cents: ANNUAL_CENTS, label: "Plano anual ELO (12 meses), pulseira de presente" },
  mensal: { cents: MONTHLY_CENTS + SETUP_CENTS, label: "Plano mensal ELO: adesão R$ 29,90 + 1º mês R$ 29,90, pulseira de presente" },
} as const;
export type Plan = keyof typeof PLANS;
const COLORS = ["amarelo", "verde", "preto", "azul", "vermelho", "tiffany"] as const;
const SIZES = ["180", "202", "210"] as const;
const STATUS = ["pending", "paid", "production", "shipped", "delivered", "canceled"] as const;
const STATUS_LABEL: Record<string, string> = {
  pending: "Aguardando pagamento", paid: "Pagamento aprovado", production: "Gravando o chip",
  shipped: "A caminho", delivered: "Entregue", canceled: "Cancelado",
};
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const API = "https://api.checkout.infinitepay.io";

const newOrderCode = () => Array.from({ length: 8 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");
const nowIso = () => new Date().toISOString();

export async function setting(key: string) {
  const [row] = await db.select().from(settingsTable).where(eq(settingsTable.key, key));
  return row?.value ?? null;
}
async function saveSetting(key: string, value: string) {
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

function origin(req: Request) {
  const proto = String(req.headers["x-forwarded-proto"] ?? req.protocol).split(",")[0];
  return `${proto}://${req.headers["x-forwarded-host"] ?? req.headers.host}`;
}

/** O que o cliente vê no rastreio (sem e-mail, telefone ou endereço completo). */
function publicOrder(o: typeof ordersTable.$inferSelect) {
  return {
    code: o.code, status: o.status, statusLabel: STATUS_LABEL[o.status] ?? o.status,
    firstName: o.customerName.split(" ")[0], city: o.city, state: o.state,
    items: o.items.map((i) => ({ childName: i.childName, color: i.color, size: i.size, card: !!i.card, onlyCard: !!i.onlyCard, plan: i.plan ?? null, extra: !!i.extra, renew: !!i.renew, driverFee: !!i.driverFee })),
    totalCents: o.totalCents, checkoutUrl: o.status === "pending" ? o.checkoutUrl : null,
    receiptUrl: o.receiptUrl, trackingCode: o.trackingCode, captureMethod: o.captureMethod,
    history: o.history, createdAt: o.createdAt, paidAt: o.paidAt,
  };
}

export function clean(v: unknown, max = 120) { return String(v ?? "").trim().slice(0, max); }

export type Item = { childName: string; color: string; size: string; bandCode: string; card: boolean; onlyCard?: boolean; cardCode?: string; plan?: Plan; extra?: boolean; extraCode?: string; renew?: boolean; driverFee?: string[]; planCents?: number };

/** Dados de entrega, iguais no carrinho e no pedido de cartão pelo app. */
function readCustomer(b: Record<string, unknown>) {
  const customer = {
    customerName: clean(b.name, 80), phone: clean(b.phone, 20).replace(/[^\d+]/g, ""), email: clean(b.email, 120).toLowerCase(),
    cep: clean(b.cep, 9).replace(/\D/g, ""), street: clean(b.street), number: clean(b.number, 20), complement: clean(b.complement),
    neighborhood: clean(b.neighborhood), city: clean(b.city, 80), state: clean(b.state, 2).toUpperCase(),
  };
  const error = customer.customerName.split(" ").filter(Boolean).length < 2 ? "Informe nome e sobrenome."
    : customer.phone.replace(/\D/g, "").length < 10 ? "Informe o celular com DDD."
    : !/^\S+@\S+\.\S+$/.test(customer.email) ? "Informe um e-mail válido."
    : customer.cep.length !== 8 ? "Informe o CEP."
    : !customer.street || !customer.number || !customer.neighborhood || !customer.city || customer.state.length !== 2 ? "Complete o endereço de entrega."
    : null;
  return { customer, error };
}

/** Salva o pedido e, com InfiniteTag configurada, cria o link de pagamento. */
export type Customer = ReturnType<typeof readCustomer>["customer"];
export async function createOrder(req: Request, customer: Customer, list: Item[], partnerId: number | null = null) {
  // A comissão sai do preço que a família pagou, mesmo que a tabela mude depois.
  const items = list.map((i) => (i.onlyCard || i.driverFee ? i : { ...i, planCents: i.plan === "mensal" ? MONTHLY_CENTS : ANNUAL_CENTS }));
  const bands = items.filter((i) => !i.onlyCard);
  const cards = items.filter((i) => i.card).length;
  const extras = bands.filter((i) => i.extra).length;
  // Na renovação não tem adesão nem pulseira nova.
  const planCents = (i: Item) => (i.renew && i.plan === "mensal" ? MONTHLY_CENTS : PLANS[i.plan ?? "anual"].cents);
  const totalCents = bands.reduce((n, i) => n + planCents(i), 0) + CARD_CENTS * cards + EXTRA_CENTS * extras;
  return openOrder(req, customer, items, totalCents, [
    ...bands.map((i) => ({ description: i.renew ? `Renovação ELO, plano ${i.plan}: ${i.childName}` : `${PLANS[i.plan ?? "anual"].label}: ${i.color} ${i.size} mm (${i.childName})`, price: planCents(i), quantity: 1 })),
    ...(cards ? [{ description: "Cartão de documentos ELO com chip NFC", price: CARD_CENTS, quantity: cards }] : []),
    ...(extras ? [{ description: "Pulseira extra ELO (reserva)", price: EXTRA_CENTS, quantity: extras }] : []),
  ], partnerId);
}

/** Grava o pedido e, com InfiniteTag configurada, cria o link de pagamento. */
export async function openOrder(req: Request, customer: Customer, items: Item[], totalCents: number, lines: { description: string; price: number; quantity: number }[], partnerId: number | null = null) {
  const code = newOrderCode();
  const [order] = await db.insert(ordersTable).values({ code, ...customer, items, totalCents, partnerId, history: [{ status: "pending", at: nowIso() }] }).returning();
  const handle = await setting("infinitepay_handle");
  if (!handle) return { code, checkoutUrl: null };
  const digits = customer.phone.replace(/\D/g, "");
  const payload = {
    handle, order_nsu: code,
    redirect_url: `${origin(req)}/vendas/pedido?c=${code}`,
    webhook_url: `${origin(req)}/api/loja/infinitepay/webhook`,
    items: lines,
    customer: { name: customer.customerName, email: customer.email, phone_number: `+${digits.startsWith("55") ? digits : `55${digits}`}` },
    // Renovação e mensalidade não têm entrega: sem endereço completo, nem manda.
    ...(customer.cep && customer.street ? { address: { cep: customer.cep, street: customer.street, number: customer.number, neighborhood: customer.neighborhood, city: customer.city, state: customer.state, complement: customer.complement } } : {}),
  };
  try {
    const r = await fetch(`${API}/links`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload), signal: AbortSignal.timeout(12_000) });
    const data = await r.json().catch(() => ({})) as Record<string, unknown>;
    const url = [data.url, data.link, data.checkout_url, (data.data as Record<string, unknown> | undefined)?.url].find((v) => typeof v === "string" && v.startsWith("http")) as string | undefined;
    await db.update(ordersTable).set({ checkoutData: data, checkoutUrl: url ?? null, updatedAt: new Date() }).where(eq(ordersTable.id, order.id));
    if (!r.ok || !url) logger.warn({ status: r.status, code }, "InfinitePay não devolveu o link");
    return { code, checkoutUrl: url ?? null };
  } catch (err) {
    logger.warn({ err, code }, "InfinitePay fora do ar");
    return { code, checkoutUrl: null };
  }
}

router.post("/loja/pedidos", async (req, res): Promise<void> => {
  const b = req.body ?? {};
  const rawItems = Array.isArray(b.items) ? b.items.slice(0, 10) : [];
  const plan: Plan = b.plan === "mensal" ? "mensal" : "anual";
  const items: Item[] = rawItems.map((i: Record<string, unknown>) => ({
    childName: clean(i.childName, 60), color: String(i.color), size: String(i.size), bandCode: newBandCode(), card: i.card === true, plan, extra: i.extra === true,
  })).map((i: Item) => ({ ...i, ...(i.card ? { cardCode: newBandCode() } : {}), ...(i.extra ? { extraCode: newBandCode() } : {}) }));
  if (!items.length) { res.status(400).json({ error: "O carrinho está vazio." }); return; }
  if (items.some((i) => i.childName.length < 2 || !(COLORS as readonly string[]).includes(i.color) || !(SIZES as readonly string[]).includes(i.size))) {
    res.status(400).json({ error: "Confira o nome, a cor e o tamanho de cada pulseira." }); return;
  }
  const { customer, error } = readCustomer(b);
  if (error) { res.status(400).json({ error }); return; }
  res.status(201).json(await createOrder(req, customer, items, await referralPartnerId(b.ref, customer.email)));
});

/** Cartão de documentos pedido pelo app: já sai com o código do cartão da criança. Só os pais pedem. */
router.post("/loja/cartao", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, userId));
  if (!user || user.role === "caregiver") { res.status(403).json({ error: "Só os pais pedem o cartão." }); return; }
  const child = await ownedChild(Number(req.body?.childId), userId);
  if (!child) { res.status(404).json({ error: "Criança não encontrada" }); return; }
  const { customer, error } = readCustomer(req.body ?? {});
  if (error) { res.status(400).json({ error }); return; }
  const cardCode = await ensureCardCode(child);
  const color = (COLORS as readonly string[]).includes(child.bandColor ?? "") ? child.bandColor! : "tiffany";
  res.status(201).json(await createOrder(req, customer, [{ childName: child.preferredName || child.name, color, size: "", bandCode: child.bandCode ?? "", card: true, onlyCard: true, cardCode }]));
});

router.get("/loja/pedidos/:code", async (req, res): Promise<void> => {
  const [order] = await db.select().from(ordersTable).where(eq(ordersTable.code, String(req.params.code).toUpperCase()));
  if (!order) { res.status(404).json({ error: "Pedido não encontrado. Confira o código." }); return; }
  res.json(publicOrder(order));
});

/** Confirma o pagamento na InfinitePay (nunca confia só no retorno ou no webhook). */
async function confirmPayment(code: string, transactionNsu: string, slug: string, extra: { captureMethod?: string; receiptUrl?: string }) {
  const [order] = await db.select().from(ordersTable).where(eq(ordersTable.code, code));
  if (!order) return null;
  if (order.status !== "pending") return order;
  const handle = await setting("infinitepay_handle");
  if (!handle || !transactionNsu || !slug) return order;
  const r = await fetch(`${API}/payment_check`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ handle, order_nsu: code, transaction_nsu: transactionNsu, slug }), signal: AbortSignal.timeout(12_000),
  });
  const check = await r.json().catch(() => ({})) as { success?: boolean; paid?: boolean; amount?: number; capture_method?: string };
  if (!check.success || !check.paid) return order;
  if (typeof check.amount === "number" && check.amount < order.totalCents) { logger.warn({ code, amount: check.amount }, "Valor pago menor que o pedido"); return order; }
  const [updated] = await db.update(ordersTable).set({
    status: "paid", paidAt: new Date(), transactionNsu, captureMethod: check.capture_method ?? extra.captureMethod ?? null,
    receiptUrl: extra.receiptUrl ?? order.receiptUrl, history: [...order.history, { status: "paid", at: nowIso() }], updatedAt: new Date(),
  }).where(and(eq(ordersTable.id, order.id), eq(ordersTable.status, "pending"))).returning();
  if (updated) await afterPaid(updated);
  return updated ?? order;
}

router.post("/loja/pedidos/:code/confirmar", async (req, res): Promise<void> => {
  const code = String(req.params.code).toUpperCase();
  try {
    const order = await confirmPayment(code, clean(req.body?.transaction_nsu), clean(req.body?.slug), { captureMethod: clean(req.body?.capture_method), receiptUrl: clean(req.body?.receipt_url, 400) || undefined });
    if (!order) { res.status(404).json({ error: "Pedido não encontrado." }); return; }
    res.json(publicOrder(order));
  } catch (err) {
    logger.warn({ err, code }, "payment_check falhou");
    res.status(502).json({ error: "Não deu para confirmar o pagamento agora. Atualize em instantes." });
  }
});

/** Webhook da InfinitePay: responde na hora e confere o pagamento em seguida. */
router.post("/loja/infinitepay/webhook", (req, res): void => {
  const b = req.body ?? {};
  const code = clean(b.order_nsu).toUpperCase();
  if (!code) { res.status(400).json({ error: "order_nsu ausente" }); return; }
  res.json({ ok: true });
  confirmPayment(code, clean(b.transaction_nsu), clean(b.invoice_slug ?? b.slug), { captureMethod: clean(b.capture_method), receiptUrl: clean(b.receipt_url, 400) || undefined })
    .catch((err) => logger.warn({ err, code }, "Webhook: payment_check falhou"));
});

/* ---------- Página de pedidos (equipe ELO) ---------- */

router.get("/loja/admin/pedidos", async (req, res): Promise<void> => {
  if (!isAdmin(req)) { res.status(401).json({ error: "Chave inválida." }); return; }
  const orders = await db.select().from(ordersTable).orderBy(desc(ordersTable.createdAt)).limit(300);
  res.json({ orders, infinitepayHandle: await setting("infinitepay_handle"), plans: PLANS, monthlyCents: MONTHLY_CENTS });
});

router.patch("/loja/admin/pedidos/:code", async (req, res): Promise<void> => {
  if (!isAdmin(req)) { res.status(401).json({ error: "Chave inválida." }); return; }
  const [order] = await db.select().from(ordersTable).where(eq(ordersTable.code, String(req.params.code).toUpperCase()));
  if (!order) { res.status(404).json({ error: "Pedido não encontrado." }); return; }
  const status = req.body?.status ? String(req.body.status) : order.status;
  if (!(STATUS as readonly string[]).includes(status)) { res.status(400).json({ error: "Situação inválida." }); return; }
  const trackingCode = req.body?.trackingCode !== undefined ? clean(req.body.trackingCode, 40).toUpperCase() || null : order.trackingCode;
  const history = status !== order.status ? [...order.history, { status, at: nowIso() }] : order.history;
  const [updated] = await db.update(ordersTable).set({ status, trackingCode, history, updatedAt: new Date(), ...(status !== "pending" && status !== "canceled" && !order.paidAt ? { paidAt: new Date() } : {}) })
    .where(eq(ordersTable.id, order.id)).returning();
  if (order.status === "pending" && status !== "pending" && status !== "canceled") await afterPaid(updated);
  res.json(updated);
});

router.put("/loja/admin/infinitepay", async (req, res): Promise<void> => {
  if (!isAdmin(req)) { res.status(401).json({ error: "Chave inválida." }); return; }
  const handle = clean(req.body?.handle, 60).replace(/^\$/, "");
  if (handle && !/^[a-z0-9._-]{2,60}$/i.test(handle)) { res.status(400).json({ error: "InfiniteTag inválida." }); return; }
  if (handle) await saveSetting("infinitepay_handle", handle);
  else await db.delete(settingsTable).where(eq(settingsTable.key, "infinitepay_handle"));
  res.json({ infinitepayHandle: handle || null });
});

export default router;
