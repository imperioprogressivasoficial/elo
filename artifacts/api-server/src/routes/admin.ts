import { Router, type IRouter } from "express";
import { and, desc, eq, inArray, ne, notLike } from "drizzle-orm";
import { childrenTable, db, ordersTable, orgsTable, partnersTable, routinesTable, usersTable, vanLogTable, vansTable } from "@workspace/db";
import { commissionRules, saveCommissionRules } from "../lib/comissao";
import { dayBoard } from "../lib/painel";
import { brTime, DEMO_DOMAIN } from "./elo";
import { isAdmin } from "./loja";
import { KINDS } from "./ocorrencias";

/** Painel geral do ELO: vê famílias, crianças, escolas, empresas e veículos em tempo real. Contas de demonstração ficam fora. */
const router: IRouter = Router();
router.use("/admin", (req, res, next) => { if (!isAdmin(req)) { res.status(401).json({ error: "Chave inválida." }); return; } next(); });

/** Até quando o plano da criança está pago. */
function paidUntil(paidAt: Date, plan: "anual" | "mensal") {
  const d = new Date(paidAt); d.setUTCMonth(d.getUTCMonth() + (plan === "anual" ? 12 : 1)); return d;
}

router.get("/admin/geral", async (_req, res): Promise<void> => {
  const users = await db.select({ id: usersTable.id, familyOwnerId: usersTable.familyOwnerId, name: usersTable.name, email: usersTable.email, phone: usersTable.phone, role: usersTable.role, createdAt: usersTable.createdAt })
    .from(usersTable).where(notLike(usersTable.email, `%${DEMO_DOMAIN}`)).orderBy(desc(usersTable.createdAt));
  const real = new Set(users.map((u) => u.id));
  const kids = (await db.select().from(childrenTable).orderBy(childrenTable.name)).filter((k) => real.has(k.familyId));
  const vans = await db.select().from(vansTable).where(eq(vansTable.isDemo, false)).orderBy(desc(vansTable.createdAt));
  const orgs = await db.select().from(orgsTable).where(eq(orgsTable.isDemo, false)).orderBy(desc(orgsTable.createdAt));
  const orders = await db.select().from(ordersTable).where(and(ne(ordersTable.status, "pending"), ne(ordersTable.status, "canceled")));
  const board = await dayBoard(kids, vans);
  const until = new Map<string, Date>();
  for (const o of orders) for (const i of o.items) if (i.bandCode && !i.onlyCard && o.paidAt) {
    const end = paidUntil(o.paidAt, i.plan ?? "anual"); const cur = until.get(i.bandCode);
    if (!cur || end > cur) until.set(i.bandCode, end);
  }
  const orgName = new Map(orgs.map((o) => [o.id, o.name])), vanName = new Map(vans.map((v) => [v.id, v.driverName]));
  const kidName = new Map(kids.map((k) => [k.id, k.name]));
  const today = brTime().date;
  const reads = kids.length ? await db.select().from(routinesTable).where(and(inArray(routinesTable.childId, kids.map((k) => k.id)), eq(routinesTable.date, today), eq(routinesTable.category, "transport"))).orderBy(desc(routinesTable.createdAt)).limit(60) : [];
  const logs = vans.length ? await db.select().from(vanLogTable).where(inArray(vanLogTable.vanId, vans.map((v) => v.id))).orderBy(desc(vanLogTable.createdAt)).limit(30) : [];
  res.json({
    date: board.date, time: board.time,
    vans: board.vans.map((v) => { const row = vans.find((x) => x.id === v.id)!; return { ...v, org: row.orgId ? orgName.get(row.orgId) ?? null : null }; }),
    orgs: orgs.map((o) => ({ id: o.id, kind: o.kind, name: o.name, code: o.code, contactName: o.contactName, email: o.email, phone: o.phone, city: o.city, active: o.active, createdAt: o.createdAt, children: o.kind === "escola" ? kids.filter((k) => k.schoolId === o.id).length : kids.filter((k) => vans.some((v) => v.id === k.vanId && v.orgId === o.id)).length, vans: vans.filter((v) => v.orgId === o.id).length })),
    families: users.filter((u) => !u.familyOwnerId).map((u) => ({ id: u.id, name: u.name, email: u.email, phone: u.phone, createdAt: u.createdAt, people: users.filter((x) => x.familyOwnerId === u.id).length + 1, children: kids.filter((k) => k.familyId === u.id).length })),
    children: kids.map((k) => { const end = k.bandCode ? until.get(k.bandCode) : undefined; return { id: k.id, name: k.name, family: users.find((u) => u.id === k.familyId)?.name ?? "", school: k.schoolId ? orgName.get(k.schoolId) ?? null : k.schoolLabel, van: k.vanId ? vanName.get(k.vanId) ?? null : null, status: board.status.get(k.id), paidUntil: end ?? null, active: !!end && end > new Date() }; }),
    events: [
      ...reads.map((r) => ({ id: `r${r.id}`, at: r.createdAt, title: r.title, who: kidName.get(r.childId) ?? "", note: "" })),
      ...logs.map((l) => ({ id: `o${l.id}`, at: l.createdAt, title: KINDS[l.kind as keyof typeof KINDS]?.label ?? "Ocorrência", who: l.childId ? kidName.get(l.childId) ?? "" : l.driverName, note: l.note })),
    ].sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, 60),
  });
});

router.patch("/admin/orgs/:id", async (req, res): Promise<void> => {
  const [org] = await db.update(orgsTable).set({ active: req.body?.active === true }).where(eq(orgsTable.id, Number(req.params.id) || 0)).returning();
  if (!org) { res.status(404).json({ error: "Conta não encontrada" }); return; }
  res.json({ ok: true, active: org.active });
});

/** Ativa ou pausa um parceiro: pausado não ganha nada novo. */
router.patch("/admin/parceiros/:id", async (req, res): Promise<void> => {
  const [p] = await db.update(partnersTable).set({ active: req.body?.active === true }).where(eq(partnersTable.id, Number(req.params.id) || 0)).returning();
  if (!p) { res.status(404).json({ error: "Parceiro não encontrado" }); return; }
  res.json({ ok: true, active: p.active });
});

router.get("/admin/comissao", async (_req, res): Promise<void> => { res.json(await commissionRules()); });
router.put("/admin/comissao", async (req, res): Promise<void> => {
  const pct = (raw: unknown) => { const n = Number(raw); return Number.isInteger(n) && n >= 0 && n <= 100 ? n : NaN; };
  const b = req.body ?? {};
  const rules = { motorista: pct(b.motorista), escola: pct(b.escola), pai: pct(b.pai), escolaMotorista: b.escolaMotorista === null || b.escolaMotorista === "" ? null : pct(b.escolaMotorista) };
  if (Object.values(rules).some((n) => n !== null && Number.isNaN(n))) { res.status(400).json({ error: "Use números inteiros de 0 a 100." }); return; }
  await saveCommissionRules(rules);
  // Parceiros atuais só mudam quando o administrador pede; o que já foi acertado não muda.
  if (b.aplicarAtuais === true) for (const kind of ["motorista", "escola", "pai"] as const) await db.update(partnersTable).set({ sharePct: rules[kind] }).where(eq(partnersTable.kind, kind));
  res.json(rules);
});

export default router;
