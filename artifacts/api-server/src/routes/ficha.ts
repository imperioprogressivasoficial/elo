import { getUser } from "../lib/auth";
import { Router, type IRouter } from "express";
import { and, eq } from "drizzle-orm";
import { childrenTable, db, orgsTable, usersTable, vansTable } from "@workspace/db";
import { familyOwnerId, idParam, newDriverKey, ownedChild, ownerId, vanByCode } from "./elo";
import { clean } from "./loja";

/**
 * Ficha da criança (alergia, observação de saúde e telefone para ligar) e escola conectada.
 * Os pais liberam separado para o motorista e para a escola, e podem fechar quando quiserem.
 */
const router: IRouter = Router();

async function view(child: typeof childrenTable.$inferSelect) {
  const [school] = child.schoolId ? await db.select().from(orgsTable).where(eq(orgsTable.id, child.schoolId)) : [];
  const [owner] = await db.select({ phone: usersTable.phone }).from(usersTable).where(eq(usersTable.id, child.familyId));
  return {
    allergies: child.allergies, notes: child.notes, phone: child.fichaPhone, accountPhone: owner?.phone ?? "",
    transport: child.fichaTransport, school: child.fichaSchool, hasVan: !!child.vanId,
    escola: school ? { name: school.name, code: school.code, city: school.city } : null,
  };
}

router.get("/children/:childId/ficha", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const child = await ownedChild(Number(idParam(req.params.childId)), userId);
  if (!child) { res.status(404).json({ error: "Criança não encontrada" }); return; }
  res.json(await view(child));
});

router.put("/children/:childId/ficha", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const child = await ownedChild(Number(idParam(req.params.childId)), userId);
  if (!child) { res.status(404).json({ error: "Criança não encontrada" }); return; }
  const b = req.body ?? {};
  const phone = String(b.phone ?? "").replace(/\D/g, "").slice(0, 13);
  if (phone && phone.length < 10) { res.status(400).json({ error: "Informe o celular com DDD." }); return; }
  const [updated] = await db.update(childrenTable).set({
    allergies: clean(b.allergies, 300) || null, notes: clean(b.notes, 500) || null, fichaPhone: phone || null,
    fichaTransport: b.transport === true, fichaSchool: b.school === true && !!child.schoolId,
  }).where(eq(childrenTable.id, child.id)).returning();
  res.json(await view(updated));
});

/** Escola do código, para os pais conferirem o nome antes de conectar. */
router.get("/escolas/:code", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const [org] = await db.select().from(orgsTable).where(and(eq(orgsTable.code, String(req.params.code).toUpperCase()), eq(orgsTable.kind, "escola"), eq(orgsTable.active, true)));
  if (!org) { res.status(404).json({ error: "Escola não encontrada. Confira o código." }); return; }
  res.json({ name: org.name, city: org.city, code: org.code });
});

router.put("/children/:childId/escola", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const child = await ownedChild(Number(idParam(req.params.childId)), userId);
  if (!child) { res.status(404).json({ error: "Criança não encontrada" }); return; }
  let schoolId: number | null = null;
  if (req.body?.code !== null) {
    const [org] = await db.select().from(orgsTable).where(and(eq(orgsTable.code, String(req.body?.code ?? "").trim().toUpperCase()), eq(orgsTable.kind, "escola"), eq(orgsTable.active, true)));
    if (!org) { res.status(404).json({ error: "Escola não encontrada. Confira o código." }); return; }
    schoolId = org.id;
  }
  // Trocar ou tirar a escola fecha a ficha para ela; os pais liberam de novo se quiserem.
  const [updated] = await db.update(childrenTable).set({ schoolId, ...(schoolId !== child.schoolId ? { fichaSchool: false } : {}) }).where(eq(childrenTable.id, child.id)).returning();
  res.json(await view(updated));
});

/** Link do motorista com a chave: só para quem cadastrou o veículo no app. Veículos antigos ganham a chave aqui. */
router.get("/vans/:code/acesso", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const van = await vanByCode(req.params.code);
  if ((await getUser(userId))?.role === "caregiver") { res.status(403).json({ error: "Somente os pais podem fazer isso." }); return; }
  // O motorista já criou a senha dele: o app do transporte é só dele.
  if (van?.passwordHash) { res.status(409).json({ error: "O motorista já entra com o e-mail e a senha dele." }); return; }
  if (!van || van.orgId || !van.createdBy || (await familyOwnerId(van.createdBy)) !== (await familyOwnerId(userId))) { res.status(404).json({ error: "Só quem cadastrou o veículo vê este link." }); return; }
  let key = van.driverKey;
  if (!key) { key = newDriverKey(); await db.update(vansTable).set({ driverKey: key }).where(eq(vansTable.id, van.id)); }
  res.json({ path: `/motorista/${van.code}?k=${encodeURIComponent(key)}` });
});

export default router;
