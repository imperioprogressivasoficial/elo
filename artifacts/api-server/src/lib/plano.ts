import { randomInt } from "node:crypto";
import { and, eq, inArray, isNotNull, ne, or, sql } from "drizzle-orm";
import { childrenTable, db, ordersTable, usersTable } from "@workspace/db";

export type PlanKind = "anual" | "mensal";
type Order = typeof ordersTable.$inferSelect;
export type Cover = { orderId: number; bandCode: string; plan: PlanKind; from: Date; to: Date; partnerId: number | null };

/** Soma meses sem pular mês curto (31/01 + 1 mês = 28/02). */
export function plusMonths(d: Date, n: number) {
  const out = new Date(d); const day = out.getUTCDate();
  out.setUTCDate(1); out.setUTCMonth(out.getUTCMonth() + n);
  out.setUTCDate(Math.min(day, new Date(Date.UTC(out.getUTCFullYear(), out.getUTCMonth() + 1, 0)).getUTCDate()));
  return out;
}

/** Período pago de cada criança. `bandCode` é o código que liga o pedido à criança. Quem renova antes de vencer não perde dias: o novo período começa quando o atual termina. */
export function covers(orders: Order[]): Cover[] {
  const end = new Map<string, Date>(); const out: Cover[] = [];
  const paid = orders.filter((o) => o.paidAt && o.status !== "pending" && o.status !== "canceled").sort((a, b) => a.paidAt!.getTime() - b.paidAt!.getTime() || a.id - b.id);
  for (const o of paid) for (const i of o.items) {
    if (!i.bandCode || i.onlyCard) continue;
    const plan = i.plan ?? "anual", cur = end.get(i.bandCode);
    const from = cur && cur > o.paidAt! ? cur : o.paidAt!;
    const to = plusMonths(from, plan === "anual" ? 12 : 1);
    end.set(i.bandCode, to); out.push({ orderId: o.id, bandCode: i.bandCode, plan, from, to, partnerId: o.partnerId });
  }
  return out;
}

export async function paidOrders() {
  return db.select().from(ordersTable).where(and(ne(ordersTable.status, "pending"), ne(ordersTable.status, "canceled"), isNotNull(ordersTable.paidAt)));
}
export async function ordersByIds(ids: number[]) { return ids.length ? db.select().from(ordersTable).where(inArray(ordersTable.id, ids)) : []; }

export type PlanState = "ativo" | "vencendo" | "vencido" | "sem";
export function planState(list: Cover[], now = new Date()) {
  const last = list[list.length - 1];
  if (!last) return { state: "sem" as PlanState, plan: null, until: null, days: null };
  const days = Math.ceil((last.to.getTime() - now.getTime()) / 86_400_000);
  return { state: (last.to <= now ? "vencido" : days <= 7 ? "vencendo" : "ativo") as PlanState, plan: last.plan, until: last.to, days };
}

const LETRAS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
/** Código do plano de uma criança: liga o pedido, as renovações e a comissão de quem indicou. */
export const novoCodigoDoPlano = () => Array.from({ length: 8 }, () => LETRAS[randomInt(LETRAS.length)]).join("");
/** O plano pago passa para o código da criança, com as renovações e a comissão de quem indicou. */
async function levaPlano(de: string, para: string) {
  for (const o of await db.select().from(ordersTable).where(sql`${ordersTable.items} @> ${JSON.stringify([{ bandCode: de }])}::jsonb`))
    await db.update(ordersTable).set({ items: o.items.map((i) => (i.bandCode === de ? { ...i, bandCode: para } : i)) }).where(eq(ordersTable.id, o.id));
}
const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim(), primeiro = (s: string) => semAcento(s).split(/\s+/)[0];
/**
 * Quem pagou pelo site com o mesmo e-mail da conta não digita código nenhum: o plano entra sozinho na criança de mesmo nome.
 * Com `kidId`, a família escolheu a criança. Devolve quantos planos pagos ainda estão sem criança.
 */
export async function ligaPlanos(rootId: number, kidId?: number) {
  const membros = await db.select({ email: usersTable.email }).from(usersTable).where(or(eq(usersTable.id, rootId), eq(usersTable.familyOwnerId, rootId))), emails = new Set(membros.map((u) => u.email.toLowerCase()));
  const pedidos = await paidOrders(), meus = new Map<string, string>();
  for (const o of pedidos) if (emails.has(o.email.toLowerCase())) for (const i of o.items) if (i.bandCode && !i.onlyCard) meus.set(i.bandCode, i.childName);
  if (!meus.size) return 0;
  const donos = new Set((await db.select({ b: childrenTable.bandCode }).from(childrenTable).where(inArray(childrenTable.bandCode, [...meus.keys()]))).map((k) => k.b)), soltos = [...meus].filter(([b]) => !donos.has(b));
  if (!soltos.length) return 0;
  const porCodigo = new Map<string, Cover[]>(); for (const c of covers(pedidos)) porCodigo.set(c.bandCode, [...(porCodigo.get(c.bandCode) ?? []), c]);
  const livres = (await db.select().from(childrenTable).where(eq(childrenTable.familyId, rootId)).orderBy(childrenTable.id)).filter((k) => !k.bandCode || ["sem", "vencido"].includes(planState(porCodigo.get(k.bandCode) ?? []).state));
  let sobra = soltos.length;
  for (const [codigo, nome] of soltos) {
    const n = kidId ? livres.findIndex((k) => k.id === kidId) : livres.findIndex((k) => [k.name, k.preferredName ?? ""].some((x) => primeiro(x) === primeiro(nome)));
    if (n < 0) continue;
    const [kid] = livres.splice(n, 1), para = kid!.bandCode ?? novoCodigoDoPlano();
    if (!kid!.bandCode) await db.update(childrenTable).set({ bandCode: para }).where(eq(childrenTable.id, kid!.id));
    await levaPlano(codigo, para); sobra--;
    if (kidId) break;
  }
  return sobra;
}
