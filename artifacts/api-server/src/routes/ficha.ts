import { buscaValida } from "../lib/busca";
import { allowed, ipOf } from "../lib/limite";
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
    allergies: child.allergies, notes: child.notes, phone: child.fichaPhone, accountPhone: owner?.phone ?? "", busca: buscaValida(child.busca),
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

router.put("/children/:childId/busca", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const child = await ownedChild(Number(idParam(req.params.childId)), userId);
  if (!child) { res.status(404).json({ error: "Criança não encontrada" }); return; }
  const lista = Array.isArray(req.body?.busca) ? (req.body.busca as { nome?: unknown; quem?: unknown; dia?: unknown }[]) : [], busca = lista.map((x) => ({ nome: clean(x?.nome, 60), quem: clean(x?.quem, 30), ...(/^\d{4}-\d{2}-\d{2}$/.test(String(x?.dia ?? "")) && { dia: String(x.dia) }) })).filter((x) => x.nome);
  if (busca.length > 8) { res.status(400).json({ error: "Cabem até 8 pessoas na lista." }); return; }
  if (busca.some((x) => x.nome.length < 3)) { res.status(400).json({ error: "Escreva o nome completo, como está no documento." }); return; }
  const [updated] = await db.update(childrenTable).set({ busca }).where(eq(childrenTable.id, child.id)).returning();
  res.json(await view(updated));
});

/** Só o nome, para a página de convite da escola. Quem abre ainda não tem conta. */
router.get("/escolas/:code/nome", async (req, res): Promise<void> => {
  if (!allowed(`escola-nome:${ipOf(req)}`, 30, 10 * 60_000)) { res.status(429).json({ error: "Muitas buscas seguidas. Aguarde alguns minutos." }); return; }
  const [org] = await db.select({ name: orgsTable.name }).from(orgsTable).where(and(eq(orgsTable.code, String(req.params.code).toUpperCase()), eq(orgsTable.kind, "escola"), eq(orgsTable.active, true)));
  if (!org) { res.status(404).json({ error: "Escola não encontrada." }); return; }
  res.json({ name: org.name });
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
  let schoolId: number | null = null, lugar: { schoolLat?: number | null; schoolLng?: number | null; schoolLabel?: string | null } = {};
  if (req.body?.code !== null) {
    const [org] = await db.select().from(orgsTable).where(and(eq(orgsTable.code, String(req.body?.code ?? "").trim().toUpperCase()), eq(orgsTable.kind, "escola"), eq(orgsTable.active, true)));
    if (!org) { res.status(404).json({ error: "Escola não encontrada. Confira o código." }); return; }
    schoolId = org.id;
    // A escola já marcou onde fica: a família não precisa procurar o endereço. Quem já tinha escolhido um fica com o dela.
    if (org.lat != null && child.schoolLat == null) lugar = { schoolLat: org.lat, schoolLng: org.lng, schoolLabel: org.name };
  }
  // Trocar ou tirar a escola fecha a ficha para ela; os pais liberam de novo se quiserem.
  const [updated] = await db.update(childrenTable).set({ schoolId, ...lugar, ...(schoolId !== child.schoolId ? { fichaSchool: false, turma: null } : {}) }).where(eq(childrenTable.id, child.id)).returning();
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
