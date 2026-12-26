import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { childrenTable, db, vansTable } from "@workspace/db";
import { abreVivo } from "../lib/vivo";
import { liberacaoRapida, oQueFalta } from "../lib/liberado";
import { comTrajeto, vaiAgora } from "../lib/trajetos";
import { aBordoAgora, familyOwnerId, lastBandEvents, ownerId } from "./elo";

const router: IRouter = Router();
/** Pais e responsáveis: posição das vans das crianças da família, no segundo em que o GPS envia. */
router.get("/vivo", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const root = await familyOwnerId(userId);
  await abreVivo(req, res, async () => {
    const linhas = await db.select({ kid: childrenTable.id, van: vansTable }).from(childrenTable).innerJoin(vansTable, eq(childrenTable.vanId, vansTable.id)).where(eq(childrenTable.familyId, root));
    if (!linhas.length) return [];
    const l = await liberacaoRapida(root, (await db.select().from(childrenTable).where(eq(childrenTable.familyId, root))));
    const last = await lastBandEvents(linhas.map((l) => l.kid)), ids: number[] = [];
    // Só enquanto a van roda o trajeto da criança desta família.
    for (const { kid, van } of linhas) if ((van.isDemo || !oQueFalta(l, kid)) && vaiAgora(await comTrajeto(van), kid, aBordoAgora(last.get(kid)))) ids.push(van.id);
    return ids;
  }, userId);
});
export default router;
