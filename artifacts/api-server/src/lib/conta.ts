import { db, vansTable, vehicleChecksTable } from "@workspace/db";
import { and, eq } from "drizzle-orm";
import { ObjectStorageService } from "./objectStorage";

type Van = typeof vansTable.$inferSelect;
const storage = new ObjectStorageService();
export const apagaFotos = async (fotos: (string | null | undefined)[]) => { for (const f of fotos) if (f) await storage.deleteObjectEntity(f).catch(() => undefined); };

/** O veículo conferido é aquele: trocou a placa, o modelo ou o tipo, a conferência e a foto saem, e o pedido que estava na fila também. */
export async function veiculoMudou(van: Van, set: { plate?: string | null; model?: string | null; tipo?: Van["tipo"] }): Promise<Partial<typeof vansTable.$inferInsert>> {
  const mudou = (["plate", "model", "tipo"] as const).some((k) => set[k] !== undefined && set[k] !== van[k]);
  if (!mudou) return {};
  const [fila] = await db.delete(vehicleChecksTable).where(and(eq(vehicleChecksTable.vanId, van.id), eq(vehicleChecksTable.status, "analise"))).returning();
  await apagaFotos([van.veiculoFoto, fila?.foto, fila?.documento, fila?.autorizacao]);
  return { veiculoVerificadoEm: null, veiculoFoto: null };
}
