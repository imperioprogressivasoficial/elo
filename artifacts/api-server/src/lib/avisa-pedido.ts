import { eq } from "drizzle-orm";
import { db, ordersTable, usersTable } from "@workspace/db";
import { addNotification } from "../routes/elo";
import { logger } from "./logger";
import { ligaPlanos } from "./plano";

type Order = Pick<typeof ordersTable.$inferSelect, "code" | "email" | "items">;
/** Conta à família que o pagamento entrou, no sino e no celular, uma vez só. Vale para o aviso da Kiwify e para o acerto à mão no painel. */
export async function avisaPago(o: Order) {
  if (!o.email || o.items.every((i) => i.renew)) return;
  try {
    const [u] = await db.select({ id: usersTable.id, dono: usersTable.familyOwnerId }).from(usersTable).where(eq(usersTable.email, o.email.toLowerCase()));
    if (!u) return;
    await ligaPlanos(u.dono ?? u.id);
    await addNotification(u.id, "Pagamento aprovado", "O plano já está ativo. Toque para ver.", "plan", `pedido:${o.code}:paid`, "/plano");
  } catch (err) { logger.warn({ err, code: o.code }, "Aviso do pedido falhou"); }
}
