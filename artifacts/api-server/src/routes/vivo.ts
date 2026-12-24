import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { childrenTable, db, vansTable } from "@workspace/db";
import { abreVivo } from "../lib/vivo";
import { familyOwnerId, ownerId } from "./elo";

const router: IRouter = Router();
/** Pais e responsáveis: posição das vans das crianças da família, no segundo em que o GPS envia. */
router.get("/vivo", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const root = await familyOwnerId(userId);
  await abreVivo(req, res, async () => (await db.select({ id: vansTable.id }).from(childrenTable).innerJoin(vansTable, eq(childrenTable.vanId, vansTable.id)).where(eq(childrenTable.familyId, root))).map((v) => v.id), userId);
});
export default router;
