import { createHash } from "node:crypto";
import { Router, type IRouter } from "express";
import { and, eq, gt, like, ne, sql } from "drizzle-orm";
import { childrenTable, db, savedPlacesTable, sessionsTable, socialLoginsTable } from "@workspace/db";
import { getUser, sessionIdOf, temSenha } from "../lib/auth";
import { clean } from "./loja";
import { socialConfig } from "../lib/social";
import { addNotification, familyOwnerId, ownerId } from "./elo";

/** Segurança da conta (aparelhos e entrada com Google ou Apple) e lugares salvos da família. */
const router: IRouter = Router();
/** O número da sessão vale como senha: para a tela vai só um resumo dele. */
const resumo = (id: string) => createHash("sha256").update(`aparelho:${id}`).digest("hex").slice(0, 20);

export function nomeAparelho(ua: string | null): { nome: string; onde: string; tipo: "celular" | "tablet" | "computador" } {
  const u = ua ?? "";
  const nome = /iPhone/.test(u) ? "iPhone" : /iPad/.test(u) ? "iPad" : /Android/.test(u) ? "Android" : /Macintosh|Mac OS/.test(u) ? "Mac" : /Windows/.test(u) ? "Windows" : /CrOS/.test(u) ? "Chromebook" : /Linux/.test(u) ? "Linux" : "Aparelho";
  const onde = /SamsungBrowser/.test(u) ? "Samsung Internet" : /Edg(A|iOS)?\//.test(u) ? "Edge" : /OPR\//.test(u) ? "Opera" : /Firefox|FxiOS/.test(u) ? "Firefox" : /CriOS|Chrome\//.test(u) ? "Chrome" : /Safari\//.test(u) ? "Safari" : "";
  return { nome, onde, tipo: nome === "iPad" || (nome === "Android" && !/Mobile/.test(u)) ? "tablet" : nome === "iPhone" || nome === "Android" ? "celular" : "computador" };
}

router.get("/auth/aparelhos", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const aqui = sessionIdOf(req);
  const rows = await db.select().from(sessionsTable).where(and(eq(sessionsTable.userId, userId), gt(sessionsTable.expiresAt, new Date()))).orderBy(sql`${sessionsTable.id} = ${aqui} desc, ${sessionsTable.lastSeenAt} desc nulls last`).limit(50);
  res.json(rows.map((s) => ({ id: resumo(s.id), ...nomeAparelho(s.id === aqui ? req.get("user-agent") ?? s.userAgent : s.userAgent), atual: s.id === aqui, visto: s.id === aqui ? new Date() : s.lastSeenAt, entrou: s.createdAt }))
    .sort((a, b) => Number(b.atual) - Number(a.atual) || new Date(b.visto ?? 0).getTime() - new Date(a.visto ?? 0).getTime()));
});

router.post("/auth/aparelhos/sair", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const aqui = sessionIdOf(req)!, alvo = typeof req.body?.id === "string" ? req.body.id : null;
  if (alvo) {
    const rows = await db.select({ id: sessionsTable.id }).from(sessionsTable).where(and(eq(sessionsTable.userId, userId), ne(sessionsTable.id, aqui)));
    const s = rows.find((r) => resumo(r.id) === alvo);
    if (!s) { res.status(404).json({ error: "Este aparelho já saiu" }); return; }
    await db.delete(sessionsTable).where(eq(sessionsTable.id, s.id));
    res.json({ saiu: 1 }); return;
  }
  const out = await db.delete(sessionsTable).where(and(eq(sessionsTable.userId, userId), ne(sessionsTable.id, aqui))).returning({ id: sessionsTable.id });
  res.json({ saiu: out.length });
});

router.get("/auth/social/contas", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const c = await socialConfig(), rows = await db.select({ id: socialLoginsTable.id }).from(socialLoginsTable).where(eq(socialLoginsTable.userId, userId));
  const de = (p: "google" | "apple") => ({ ativo: !!c[p], ligado: rows.some((r) => r.id.startsWith(`${p}:`)) });
  res.json({ google: de("google"), apple: de("apple") });
});

router.delete("/auth/social/contas/:p", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const p = req.params.p === "google" || req.params.p === "apple" ? req.params.p : null, user = await getUser(userId);
  if (!p || !user) { res.status(400).json({ error: "Conta inválida" }); return; }
  const rows = await db.select({ id: socialLoginsTable.id }).from(socialLoginsTable).where(eq(socialLoginsTable.userId, userId));
  if (!temSenha(user) && !rows.some((r) => !r.id.startsWith(`${p}:`))) { res.status(400).json({ error: "Crie uma senha antes. Sem ela você não consegue entrar de novo." }); return; }
  await db.delete(socialLoginsTable).where(and(eq(socialLoginsTable.userId, userId), like(socialLoginsTable.id, `${p}:%`)));
  await addNotification(userId, `${p === "google" ? "Google" : "Apple"} desconectado`, "Esta forma de entrar foi removida da sua conta.", "security");
  res.json({ ok: true });
});

/* ---------- Lugares salvos ---------- */
router.get("/lugares", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const root = await familyOwnerId(userId);
  const [salvos, kids] = await Promise.all([db.select().from(savedPlacesTable).where(eq(savedPlacesTable.familyId, root)).orderBy(savedPlacesTable.id), db.select().from(childrenTable).where(eq(childrenTable.familyId, root))]);
  const usados = new Map<string, { label: string; lat: number; lng: number }>();
  for (const k of kids) for (const [lat, lng, label] of [[k.homeLat, k.homeLng, k.homeLabel], [k.schoolLat, k.schoolLng, k.schoolLabel]] as const) if (lat != null && lng != null && label) usados.set(label, { label, lat, lng });
  res.json({ salvos: salvos.map(({ id, name, label, lat, lng }) => ({ id, name, label, lat, lng })), usados: [...usados.values()] });
});
router.post("/lugares", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const { lat, lng } = req.body ?? {}, name = clean(req.body?.name, 40), label = clean(req.body?.label, 160), root = await familyOwnerId(userId);
  if ((await getUser(userId))?.role === "caregiver") { res.status(403).json({ error: "Somente os pais podem fazer isso." }); return; }
  if (name.length < 2) { res.status(400).json({ error: "Dê um nome para o lugar" }); return; }
  if (typeof lat !== "number" || typeof lng !== "number" || Math.abs(lat) > 90 || Math.abs(lng) > 180 || !label) { res.status(400).json({ error: "Endereço inválido" }); return; }
  if ((await db.select({ id: savedPlacesTable.id }).from(savedPlacesTable).where(eq(savedPlacesTable.familyId, root))).length >= 20) { res.status(400).json({ error: "Você já tem 20 lugares. Apague um para salvar outro." }); return; }
  const [row] = await db.insert(savedPlacesTable).values({ familyId: root, name, label, lat, lng }).returning();
  res.status(201).json({ id: row.id, name, label, lat, lng });
});
router.delete("/lugares/:id", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  if ((await getUser(userId))?.role === "caregiver") { res.status(403).json({ error: "Somente os pais podem fazer isso." }); return; }
  await db.delete(savedPlacesTable).where(and(eq(savedPlacesTable.id, Number(req.params.id) || 0), eq(savedPlacesTable.familyId, await familyOwnerId(userId))));
  res.json({ ok: true });
});

export default router;
