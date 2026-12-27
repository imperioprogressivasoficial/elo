import { eq } from "drizzle-orm";
import { db, ordersTable, usersTable } from "@workspace/db";
import { addNotification } from "../routes/elo";
import { logger } from "./logger";

type Order = Pick<typeof ordersTable.$inferSelect, "code" | "email" | "items">;
const TEXTO = {
  paid: ["Pagamento aprovado", "Já vamos gravar a pulseira. Toque para acompanhar o pedido."],
  shipped: ["Sua pulseira está a caminho", "Toque para acompanhar a entrega."],
  delivered: ["Sua pulseira chegou", "Ative agora para começar a receber os avisos."],
} as const;
/** Conta à família cada passo do pedido, no sino e no celular, uma vez só. Vale para a mudança automática e para a feita à mão no painel. */
export async function avisaPedido(o: Order, status: string) {
  const t = TEXTO[status as keyof typeof TEXTO]; if (!t || !o.email || o.items.every((i) => i.renew)) return;
  try {
    const [u] = await db.select({ id: usersTable.id }).from(usersTable).where(eq(usersTable.email, o.email.toLowerCase()));
    if (u) await addNotification(u.id, t[0], t[1], "plan", `pedido:${o.code}:${status}`, status === "delivered" ? "/pulseira" : `/vendas/pedido?c=${o.code}`);
  } catch (err) { logger.warn({ err, code: o.code }, "Aviso do pedido falhou"); }
}
