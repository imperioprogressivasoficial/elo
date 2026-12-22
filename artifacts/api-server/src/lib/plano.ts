import { and, inArray, isNotNull, ne } from "drizzle-orm";
import { db, ordersTable } from "@workspace/db";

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

/** Período pago de cada pulseira. Quem renova antes de vencer não perde dias: o novo período começa quando o atual termina. */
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
