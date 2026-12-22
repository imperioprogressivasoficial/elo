import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { db, settingsTable } from "@workspace/db";

/** Modelo de negócio, SWOT e roadmap escritos no painel do administrador (a chave é conferida em admin.ts). O texto inicial fica na tela. */
const router: IRouter = Router();
const KEY = "negocio";
const BOXES = /^(canvas|swot|roadmap)\.[a-z]{2,20}$/;

router.get("/admin/negocio", async (_req, res): Promise<void> => {
  const [row] = await db.select().from(settingsTable).where(eq(settingsTable.key, KEY));
  try { res.json(row ? JSON.parse(row.value) : { boxes: {}, updatedAt: null }); } catch { res.json({ boxes: {}, updatedAt: null }); }
});
router.put("/admin/negocio", async (req, res): Promise<void> => {
  const boxes: Record<string, string[]> = {};
  for (const [k, v] of Object.entries((req.body?.boxes ?? {}) as Record<string, unknown>).slice(0, 40)) if (BOXES.test(k) && Array.isArray(v)) boxes[k] = v.map((x) => String(x).trim().slice(0, 300)).filter(Boolean).slice(0, 20);
  const value = JSON.stringify({ boxes, updatedAt: new Date().toISOString() });
  await db.insert(settingsTable).values({ key: KEY, value }).onConflictDoUpdate({ target: settingsTable.key, set: { value } });
  res.json(JSON.parse(value));
});

export default router;
