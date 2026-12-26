import { randomBytes, randomInt } from "node:crypto";
import { Router, type IRouter, type Request } from "express";
import { and, asc, desc, eq, inArray, like, ne } from "drizzle-orm";
import { childrenTable, db, ordersTable, partnerPayoutsTable, partnersTable, routinesTable, usersTable } from "@workspace/db";
import { BAND_READS, brTime, DEMO_DOMAIN, ownerId, vanByCode } from "./elo";
import { commissionRules } from "../lib/comissao";
import { covers, paidOrders } from "../lib/plano";
import { DRIVER_FEE_CENTS, LEGACY_CENTS, MONTHLY_CENTS } from "../lib/precos";
import { clean, isAdmin, type Plan } from "./loja";

/**
 * Indique e Ganhe. Quem indica (motorista, escola ou pai) fica com sharePct% da mensalidade das famílias que entraram pelo
 * código dele, mês a mês, enquanto elas pagam. O que o primeiro mês cobra a mais, o cartão e a pulseira extra ficam com o ELO (pagam a pulseira e o frete).
 * Regras do mês: o motorista só ganha pela criança que ele bipou naquele mês, na van dele; ninguém recebe antes de 30 dias
 * do pagamento; um plano anual antigo é repartido em 12 meses. O motorista paga R$ 49 por mês pelo app, a partir do
 * primeiro mês cheio, descontados dos ganhos. O pai não recebe dinheiro: o que ganha vira crédito no plano dele.
 * Um nível só: ninguém ganha sobre o que os indicados de outra pessoa trazem.
 */
const router: IRouter = Router();

export type PartnerKind = "motorista" | "escola" | "pai";
type Partner = typeof partnersTable.$inferSelect;
const KIND_LABEL: Record<PartnerKind, string> = { motorista: "Motorista", escola: "Escola", pai: "Família" };
const HOLD_DAYS = 30;
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

const monthOf = (d: Date) => brTime(d).date.slice(0, 7);
function addMonths(month: string, n: number) {
  const [y, m] = month.split("-").map(Number);
  const t = y * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
}

async function newPartnerCode() {
  for (;;) {
    const code = Array.from({ length: 6 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");
    const [taken] = await db.select({ id: partnersTable.id }).from(partnersTable).where(eq(partnersTable.code, code));
    if (!taken) return code;
  }
}

export async function createPartner(values: { referredById?: number | null; kind: PartnerKind; name: string; company?: string | null; phone?: string; pixKey?: string | null; userId?: number | null; vanId?: number | null }) {
  const rules = await commissionRules();
  const [p] = await db.insert(partnersTable).values({
    referredById: values.referredById ?? null,
    code: await newPartnerCode(), token: randomBytes(12).toString("hex"), kind: values.kind, name: values.name, company: values.company ?? null,
    phone: values.phone ?? "", pixKey: values.pixKey ?? null, userId: values.userId ?? null, vanId: values.vanId ?? null,
    sharePct: rules[values.kind], monthlyFeeCents: values.kind === "motorista" ? DRIVER_FEE_CENTS : 0,
  }).returning();
  return p;
}

const parseCode = (raw: unknown) => { const c = String(raw ?? "").trim().toUpperCase().replace(/[^A-Z0-9]/g, ""); return /^[A-Z0-9]{6}$/.test(c) ? c : null; };

/** Escola que indicou o motorista (código da escola). Só escola ativa conta. */
export async function schoolPartner(raw: unknown) {
  const code = parseCode(raw);
  if (!code) return null;
  const [p] = await db.select().from(partnersTable).where(and(eq(partnersTable.code, code), eq(partnersTable.kind, "escola"), eq(partnersTable.active, true)));
  return p ?? null;
}

/** O código dos ganhos ou o da turma do motorista: os dois contam para ele. */
async function parceiroDoCodigo(code: string): Promise<Partner | null> {
  const [p] = await db.select().from(partnersTable).where(and(eq(partnersTable.code, code), eq(partnersTable.active, true)));
  if (p) return p;
  const van = await vanByCode(code);
  return (van && (await db.select().from(partnersTable).where(and(eq(partnersTable.vanId, van.id), eq(partnersTable.active, true))))[0]) || null;
}

/** Parceiro do código digitado no carrinho. O pai não indica a si mesmo. */
export async function referralPartnerId(raw: unknown, customerEmail: string) {
  const code = parseCode(raw);
  if (!code) return null;
  const p = await parceiroDoCodigo(code);
  if (!p) return null;
  if (p.kind === "pai" && p.userId) {
    const [u] = await db.select({ email: usersTable.email }).from(usersTable).where(eq(usersTable.id, p.userId));
    if (u?.email.toLowerCase() === customerEmail.toLowerCase()) return null;
  }
  return p.id;
}

function publicName(p: Partner) {
  if (p.kind === "escola") return p.company || p.name;
  const first = p.name.trim().split(/\s+/)[0];
  return p.kind === "motorista" && p.company ? `${first} · ${p.company}` : first;
}

type EntryStatus = "liberado" | "andamento" | "aguardando" | "sem-bipe";
type Entry = { month: string; cents: number; status: EntryStatus };

/** Extrato do parceiro: só pagamentos que já entraram, nada de previsão. */
export async function statement(p: Partner, now = new Date()) {
  const current = monthOf(now);
  const orders = await db.select().from(ordersTable)
    .where(and(eq(ordersTable.partnerId, p.id), ne(ordersTable.status, "pending"), ne(ordersTable.status, "canceled")))
    .orderBy(asc(ordersTable.paidAt));
  const bands = orders.flatMap((o) => o.items.filter((i) => !i.onlyCard).map((i) => ({ order: o, item: i })));
  const codes = bands.map((b) => b.item.bandCode).filter(Boolean);
  const kids = codes.length ? await db.select().from(childrenTable).where(inArray(childrenTable.bandCode, codes)) : [];
  const kidByCode = new Map(kids.map((k) => [k.bandCode!, k])), kidById = new Map(kids.map((k) => [k.id, k]));

  // Meses em que cada criança foi bipada pelo motorista (leitura da pulseira, não o botão manual).
  const bipped = new Set<string>();
  if (p.kind === "motorista" && kids.length) {
    const rows = await db.select({ childId: routinesTable.childId, date: routinesTable.date, vanId: routinesTable.vanId }).from(routinesTable)
      .where(and(inArray(routinesTable.childId, kids.map((k) => k.id)), eq(routinesTable.category, "transport"), like(routinesTable.title, "Embarcou%"), inArray(routinesTable.description, BAND_READS)));
    // Vale a van que leu naquele mês, mesmo que a criança tenha mudado de transporte depois.
    for (const r of rows) if ((r.vanId ?? kidById.get(r.childId)?.vanId) === p.vanId) bipped.add(`${r.childId}:${r.date.slice(0, 7)}`);
  }

  // Renovação antes do vencimento conta a partir do fim do período anterior: nenhum mês é pago duas vezes.
  const cover = new Map(covers(await paidOrders()).map((c) => [`${c.orderId}:${c.bandCode}`, c]));
  const terms = bands.map(({ order, item }) => {
    const plan: Plan = item.plan ?? "anual";
    const paidAt = order.paidAt ?? order.createdAt;
    const start = monthOf(cover.get(`${order.id}:${item.bandCode}`)?.from ?? paidAt);
    const kid = kidByCode.get(item.bandCode);
    const total = Math.round((item.planCents ?? LEGACY_CENTS[plan]) * p.sharePct / 100);
    const parts = plan === "anual" ? 12 : 1;
    const base = Math.floor(total / parts);
    const entries: Entry[] = [];
    for (let n = 0; n < parts; n++) {
      const month = addMonths(start, n);
      if (month > current) break;
      const cents = base + (n < total - base * parts ? 1 : 0);
      const status: EntryStatus = month === current ? "andamento"
        : p.kind === "motorista" && !(kid && bipped.has(`${kid.id}:${month}`)) ? "sem-bipe"
        : now.getTime() - paidAt.getTime() < HOLD_DAYS * 86_400_000 ? "aguardando"
        : "liberado";
      entries.push({ month, cents, status });
    }
    const name = kid ? (kid.preferredName || kid.name).split(" ")[0] : item.childName.split(" ")[0];
    const thisMonth = entries.find((e) => e.month === current);
    const biptThisMonth = !!kid && bipped.has(`${kid.id}:${current}`);
    return { bandCode: item.bandCode, name, family: order.customerName.split(" ")[0], plan, since: start, linked: !!kid, bippedThisMonth: biptThisMonth, thisMonthCents: thisMonth?.cents ?? 0, entries };
  });

  // Uma linha por criança, com todas as renovações somadas.
  const byBand = new Map<string, (typeof terms)[number]>();
  for (const t of terms) {
    const had = byBand.get(t.bandCode);
    byBand.set(t.bandCode, had ? { ...had, plan: t.plan, thisMonthCents: had.thisMonthCents + t.thisMonthCents, entries: [...had.entries, ...t.entries] } : t);
  }
  const people = [...byBand.values()].map(({ bandCode: _band, ...rest }) => rest);

  // Escola: parte da mensalidade de cada motorista que ela trouxe, só nos meses em que ele esteve ativo e a mensalidade foi acertada.
  const rules = p.kind === "escola" ? await commissionRules() : null;
  const brought = p.kind === "escola" && p.id > 0 ? await db.select().from(partnersTable).where(and(eq(partnersTable.referredById, p.id), eq(partnersTable.kind, "motorista"))).orderBy(asc(partnersTable.createdAt)) : [];
  // Mês em que a mensalidade do motorista foi acertada: é nele que a parte da escola entra. Assim o atraso do motorista não segura o resto do mês da escola.
  const settled = brought.length ? new Map((await db.select().from(partnerPayoutsTable).where(inArray(partnerPayoutsTable.partnerId, brought.map((d) => d.id)))).map((x) => [`${x.partnerId}:${x.month}`, monthOf(x.createdAt)])) : new Map<string, string>();
  const drivers = brought.map((d) => {
    const cents = Math.round(d.monthlyFeeCents * (rules?.escolaMotorista ?? 0) / 100);
    const entries: Entry[] = [];
    for (let month = addMonths(monthOf(d.createdAt), 1); month <= current; month = addMonths(month, 1)) {
      const paidIn = settled.get(`${d.id}:${month}`);
      if (!paidIn && !d.active) continue;
      const at = paidIn && paidIn > month ? paidIn : month;
      entries.push({ month: at, cents, status: at >= current ? "andamento" : paidIn ? "liberado" : "aguardando" });
    }
    return { name: publicName(d), active: d.active, since: monthOf(d.createdAt), monthlyCents: d.active ? cents : 0, entries };
  });

  const payouts = await db.select().from(partnerPayoutsTable).where(eq(partnerPayoutsTable.partnerId, p.id));
  const paidBy = new Map(payouts.map((x) => [x.month, x]));
  const first = [monthOf(p.createdAt), ...people.map((x) => x.since), ...drivers.map((x) => x.since)].sort()[0];
  const months: { month: string; earnedCents: number; runningCents: number; waitingCents: number; lostCents: number; feeCents: number; netCents: number; closed: boolean; settledCents: number | null }[] = [];
  for (let m = current; m >= first; m = addMonths(m, -1)) {
    const all = [...people, ...drivers].flatMap((x) => x.entries.filter((e) => e.month === m));
    const sum = (s: EntryStatus) => all.filter((e) => e.status === s).reduce((n, e) => n + e.cents, 0);
    const feeCents = p.monthlyFeeCents && m > monthOf(p.createdAt) ? p.monthlyFeeCents : 0;
    const earnedCents = sum("liberado");
    // Com valor ainda nos 30 dias de espera, o mês não fecha: acertar antes perderia essa parte.
    const closed = m < current && !people.some((x) => x.entries.some((e) => e.month === m && e.status === "aguardando"));
    months.push({ month: m, earnedCents, runningCents: sum("andamento"), waitingCents: sum("aguardando"), lostCents: sum("sem-bipe"), feeCents, netCents: earnedCents - feeCents, closed, settledCents: paidBy.get(m)?.cents ?? null });
  }
  // Saldo dos meses fechados ainda não acertados. Positivo: o ELO paga (ou vira crédito do pai). Negativo: a mensalidade passou dos ganhos.
  const balanceCents = months.filter((m) => m.closed && m.settledCents === null).reduce((n, m) => n + m.netCents, 0);
  const now0 = months[0];
  return {
    partner: { code: p.code, kind: p.kind, kindLabel: KIND_LABEL[p.kind as PartnerKind], name: p.name, company: p.company, publicName: publicName(p), sharePct: p.sharePct, monthlyFeeCents: p.monthlyFeeCents, pixKey: p.pixKey, since: p.createdAt },
    families: new Set(orders.map((o) => o.email)).size,
    children: people.length,
    activeThisMonth: people.filter((x) => x.thisMonthCents > 0).length,
    thisMonth: { month: current, runningCents: now0.runningCents, feeCents: now0.feeCents },
    balanceCents,
    /** Quanto rende uma criança por mês, com o percentual de hoje. */
    perChildCents: Math.round(MONTHLY_CENTS * p.sharePct / 100),
    /** Quanto a escola ganha da mensalidade do motorista; null enquanto o percentual não foi definido. */
    driverSharePct: rules?.escolaMotorista ?? null,
    drivers: drivers.map(({ entries, ...rest }) => ({ ...rest, totalCents: entries.filter((e) => e.status === "liberado").reduce((n, e) => n + e.cents, 0) })),
    months,
    people: people.map(({ entries, ...rest }) => ({ ...rest, totalCents: entries.filter((e) => e.status === "liberado").reduce((n, e) => n + e.cents, 0) })),
  };
}

export function siteOrigin(req: Request) {
  const fixed = process.env.PUBLIC_APP_URL?.replace(/\/+$/, "");
  if (fixed) return fixed;
  const proto = String(req.headers["x-forwarded-proto"] ?? req.protocol).split(",")[0];
  return `${proto}://${req.headers["x-forwarded-host"] ?? req.headers.host}`;
}
export const links = (req: Request, p: Partner) => ({
  shareUrl: `${siteOrigin(req)}/vendas/?ref=${p.code}`,
  panelUrl: `${siteOrigin(req)}/vendas/parceiro?c=${p.code}&t=${p.token}`,
});

/** Conta e van de demonstração: mostra a tela de verdade, zerada, sem gravar parceiro no banco. */
export function demoPartner(kind: PartnerKind, name: string): Partner {
  return { id: -1, code: "DEMO26", token: "", kind, name, company: null, phone: "", pixKey: null, userId: null, vanId: null, sharePct: 50, monthlyFeeCents: kind === "motorista" ? DRIVER_FEE_CENTS : 0, referredById: null, active: true, createdAt: new Date() };
}
const demoLinks = (req: Request) => ({ shareUrl: `${siteOrigin(req)}/vendas/`, panelUrl: `${siteOrigin(req)}/vendas/parceiro` });

/* ---------- Público ---------- */

/** Carrinho: confere o código e mostra quem indicou. */
// Percentuais que as páginas de venda mostram.
router.get("/parceiros/regras", async (_req, res): Promise<void> => {
  res.json(await commissionRules());
});

router.get("/parceiros/codigo/:code", async (req, res): Promise<void> => {
  const code = parseCode(req.params.code);
  const p = code ? await parceiroDoCodigo(code) : null;
  if (!p) { res.status(404).json({ error: "Código não encontrado. Confira as letras." }); return; }
  res.json({ code: p.code, kind: p.kind, name: publicName(p) });
});

const signups = new Map<string, number[]>();
/** Cadastro de motorista ou escola pela página de parceiros. Devolve o código e o link do extrato. */
router.post("/parceiros", async (req, res): Promise<void> => {
  const ip = String(req.headers["x-forwarded-for"] ?? req.ip).split(",")[0].trim();
  const recent = (signups.get(ip) ?? []).filter((t) => Date.now() - t < 3_600_000);
  if (recent.length >= 5) { res.status(429).json({ error: "Muitos cadastros seguidos. Tente de novo em uma hora." }); return; }
  const b = req.body ?? {};
  const kind: PartnerKind | null = b.kind === "motorista" ? "motorista" : b.kind === "escola" ? "escola" : null;
  const name = clean(b.name, 80);
  const phone = clean(b.phone, 20).replace(/[^\d+]/g, "");
  const pixKey = clean(b.pixKey, 120);
  const company = clean(b.company, 80);
  if (!kind) { res.status(400).json({ error: "Escolha motorista ou escola." }); return; }
  if (name.split(" ").filter(Boolean).length < 2) { res.status(400).json({ error: "Informe nome e sobrenome." }); return; }
  if (phone.replace(/\D/g, "").length < 10) { res.status(400).json({ error: "Informe o celular com DDD." }); return; }
  if (pixKey.length < 5) { res.status(400).json({ error: "Informe a chave Pix para receber." }); return; }
  if (kind === "escola" && company.length < 3) { res.status(400).json({ error: "Informe o nome da escola." }); return; }
  // O código da van todo pai tem. Ligar os ganhos à van, só pelo app do motorista (que confere a chave).
  const vanId: number | null = null;
  signups.set(ip, [...recent, Date.now()]);
  const p = await createPartner({ kind, name, company: company || null, phone, pixKey, vanId, referredById: kind === "motorista" ? (await schoolPartner(b.escola))?.id : null });
  res.status(201).json({ code: p.code, ...links(req, p) });
});

/** Extrato pelo link do parceiro (código + token). */
router.get("/parceiros/extrato", async (req, res): Promise<void> => {
  const code = parseCode(req.query.c);
  const [p] = code ? await db.select().from(partnersTable).where(eq(partnersTable.code, code)) : [];
  if (!p || String(req.query.t ?? "") !== p.token) { res.status(404).json({ error: "Link inválido. Peça o link de novo ao ELO." }); return; }
  res.json({ ...(await statement(p)), ...links(req, p) });
});

/* ---------- App do motorista (o link da van é a chave, como no resto do app do motorista) ---------- */

router.get("/driver/:code/parceiro", async (req, res): Promise<void> => {
  const van = await vanByCode(req.params.code);
  if (!van) { res.status(404).json({ error: "Van não encontrada" }); return; }
  const [p] = await db.select().from(partnersTable).where(eq(partnersTable.vanId, van.id));
  if (!p) { const sharePct = (await commissionRules()).motorista; res.json({ partner: null, driverName: van.driverName, feeCents: DRIVER_FEE_CENTS, sharePct, perChildCents: Math.round(MONTHLY_CENTS * sharePct / 100) }); return; }
  res.json({ ...(await statement(p)), ...links(req, p) });
});

router.post("/driver/:code/parceiro", async (req, res): Promise<void> => {
  const van = await vanByCode(req.params.code);
  if (!van) { res.status(404).json({ error: "Van não encontrada" }); return; }
  if (van.isDemo) { res.status(201).json({ ...(await statement(demoPartner("motorista", van.driverName))), ...demoLinks(req) }); return; }
  const [existing] = await db.select().from(partnersTable).where(eq(partnersTable.vanId, van.id));
  if (existing) { res.json({ ...(await statement(existing)), ...links(req, existing) }); return; }
  const name = clean(req.body?.name, 80) || van.driverName;
  const phone = clean(req.body?.phone, 20).replace(/[^\d+]/g, "");
  const pixKey = clean(req.body?.pixKey, 120);
  if (name.split(" ").filter(Boolean).length < 2) { res.status(400).json({ error: "Informe nome e sobrenome." }); return; }
  if (phone.replace(/\D/g, "").length < 10) { res.status(400).json({ error: "Informe o celular com DDD." }); return; }
  if (pixKey.length < 5) { res.status(400).json({ error: "Informe a chave Pix para receber." }); return; }
  const p = await createPartner({ kind: "motorista", name, phone, pixKey, vanId: van.id, company: clean(req.body?.company, 80) || null, referredById: (await schoolPartner(req.body?.escola))?.id });
  res.status(201).json({ ...(await statement(p)), ...links(req, p) });
});

/* ---------- App dos pais ---------- */

router.get("/indicacao", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, userId));
  if (!user || user.role === "caregiver") { res.status(403).json({ error: "Só os pais indicam." }); return; }
  if (user.email.endsWith(DEMO_DOMAIN)) { res.json({ ...(await statement(demoPartner("pai", user.name))), ...demoLinks(req) }); return; }
  const rootId = user.familyOwnerId ?? user.id;
  let [p] = await db.select().from(partnersTable).where(and(eq(partnersTable.userId, rootId), eq(partnersTable.kind, "pai")));
  if (!p) {
    const [root] = rootId === user.id ? [user] : await db.select().from(usersTable).where(eq(usersTable.id, rootId));
    p = await createPartner({ kind: "pai", name: root?.name ?? user.name, phone: root?.phone ?? "", userId: rootId });
  }
  res.json({ ...(await statement(p)), ...links(req, p) });
});

/* ---------- Página de pedidos (equipe ELO) ---------- */

router.get("/loja/admin/parceiros", async (req, res): Promise<void> => {
  if (!isAdmin(req)) { res.status(401).json({ error: "Chave inválida." }); return; }
  const partners = await db.select().from(partnersTable).orderBy(desc(partnersTable.createdAt)).limit(500);
  const out = [];
  for (const p of partners) {
    const s = await statement(p);
    out.push({ id: p.id, phone: p.phone, active: p.active, ...links(req, p), ...s });
  }
  res.json({ partners: out });
});

router.post("/loja/admin/parceiros", async (req, res): Promise<void> => {
  if (!isAdmin(req)) { res.status(401).json({ error: "Chave inválida." }); return; }
  const b = req.body ?? {};
  const kind: PartnerKind = b.kind === "motorista" ? "motorista" : b.kind === "pai" ? "pai" : "escola";
  const name = clean(b.name, 80);
  if (name.length < 3) { res.status(400).json({ error: "Informe o nome do responsável." }); return; }
  const p = await createPartner({ kind, name, company: clean(b.company, 80) || null, phone: clean(b.phone, 20).replace(/[^\d+]/g, ""), pixKey: clean(b.pixKey, 120) || null });
  res.status(201).json({ id: p.id, code: p.code, ...links(req, p) });
});

/** Marca o mês como acertado (Pix enviado, mensalidade cobrada ou crédito aplicado). */
router.put("/loja/admin/parceiros/:id/acerto", async (req, res): Promise<void> => {
  if (!isAdmin(req)) { res.status(401).json({ error: "Chave inválida." }); return; }
  const [p] = await db.select().from(partnersTable).where(eq(partnersTable.id, Number(req.params.id)));
  if (!p) { res.status(404).json({ error: "Parceiro não encontrado." }); return; }
  const month = String(req.body?.month ?? "");
  if (!/^\d{4}-\d{2}$/.test(month) || month >= monthOf(new Date())) { res.status(400).json({ error: "Só dá para acertar mês já fechado." }); return; }
  if (req.body?.undo === true) {
    await db.delete(partnerPayoutsTable).where(and(eq(partnerPayoutsTable.partnerId, p.id), eq(partnerPayoutsTable.month, month)));
  } else {
    const s = await statement(p);
    const m = s.months.find((x) => x.month === month);
    if (!m) { res.status(400).json({ error: "Mês fora do extrato." }); return; }
    await db.insert(partnerPayoutsTable).values({ partnerId: p.id, month, cents: m.netCents, note: clean(req.body?.note, 200) })
      .onConflictDoUpdate({ target: [partnerPayoutsTable.partnerId, partnerPayoutsTable.month], set: { cents: m.netCents } });
  }
  res.json(await statement(p));
});

export default router;
