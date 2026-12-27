import { Router, type IRouter, type Request, type Response } from "express";
import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import { ajudaTable, db, orgsTable, usersTable, vansTable } from "@workspace/db";
import { sessionOrg } from "../lib/painel";
import { sendPushVan } from "../lib/push";
import { allowed } from "../lib/limite";
import { addNotification, familyOwnerId, ownerId, vanByCode } from "./elo";
import { clean } from "./loja";

/** Falar com o ELO: uma conversa por conta, dentro do próprio app. A equipe responde pelo painel do administrador (chave conferida em admin.ts). */
const router: IRouter = Router();
type Dono = { userId: number } | { vanId: number } | { orgId: number };
const da = (d: Dono) => ("userId" in d ? eq(ajudaTable.userId, d.userId) : "vanId" in d ? eq(ajudaTable.vanId, d.vanId) : eq(ajudaTable.orgId, d.orgId));
const MAX = 1000;

async function mostra(d: Dono, res: Response) {
  const m = await db.select({ id: ajudaTable.id, de: ajudaTable.de, texto: ajudaTable.texto, em: ajudaTable.createdAt }).from(ajudaTable).where(da(d)).orderBy(desc(ajudaTable.id)).limit(100);
  await db.update(ajudaTable).set({ lidaEm: new Date() }).where(and(da(d), eq(ajudaTable.de, "elo"), isNull(ajudaTable.lidaEm)));
  res.json({ mensagens: m.reverse() });
}
async function escreve(d: Dono, req: Request, res: Response) {
  const texto = clean(req.body?.texto, MAX);
  if (texto.length < 2) { res.status(400).json({ error: "Escreva a sua mensagem." }); return; }
  if (!allowed(`ajuda:${JSON.stringify(d)}`, 20, 60 * 60_000)) { res.status(429).json({ error: "Muitas mensagens seguidas. Aguarde alguns minutos." }); return; }
  const [m] = await db.insert(ajudaTable).values({ ...d, de: "pessoa", texto }).returning();
  res.status(201).json({ id: m!.id, de: m!.de, texto: m!.texto, em: m!.createdAt });
}
const novas = async (d: Dono) => (await db.select({ id: ajudaTable.id }).from(ajudaTable).where(and(da(d), eq(ajudaTable.de, "elo"), isNull(ajudaTable.lidaEm)))).length;

const familia = async (req: Request, res: Response): Promise<Dono | null> => { const id = await ownerId(req, res); return id ? { userId: await familyOwnerId(id) } : null; };
const motorista = async (req: Request, res: Response): Promise<Dono | null> => { const van = await vanByCode(req.params.code); if (!van) { res.status(404).json({ error: "Transporte não encontrado" }); return null; } return { vanId: van.id }; };
const painel = async (req: Request, res: Response): Promise<Dono | null> => { const org = await sessionOrg(req, res); return org ? { orgId: org.id } : null; };
for (const [url, quem] of [["/ajuda", familia], ["/driver/:code/ajuda", motorista], ["/painel/ajuda", painel]] as const) {
  router.get(url, async (req, res): Promise<void> => { const d = await quem(req, res); if (d) await mostra(d, res); });
  router.post(url, async (req, res): Promise<void> => { const d = await quem(req, res); if (d) await escreve(d, req, res); });
  router.get(`${url}/novas`, async (req, res): Promise<void> => { const d = await quem(req, res); if (d) res.json({ novas: await novas(d) }); });
}

/* ---------- Equipe do ELO ---------- */
type Linha = typeof ajudaTable.$inferSelect;
const chave = (l: Pick<Linha, "userId" | "vanId" | "orgId">) => (l.userId ? `u${l.userId}` : l.vanId ? `v${l.vanId}` : `o${l.orgId}`);
const donoDe = (c: string): Dono | null => { const m = /^([uvo])(\d{1,9})$/.exec(c); return m ? m[1] === "u" ? { userId: Number(m[2]) } : m[1] === "v" ? { vanId: Number(m[2]) } : { orgId: Number(m[2]) } : null; };
export async function conversas() {
  const todas = await db.select().from(ajudaTable).orderBy(asc(ajudaTable.id)), por = new Map<string, Linha[]>();
  for (const l of todas) por.set(chave(l), [...(por.get(chave(l)) ?? []), l]);
  const ids = (k: "userId" | "vanId" | "orgId") => [...new Set(todas.flatMap((l) => l[k] ?? []))];
  const [u, v, o] = await Promise.all([db.select().from(usersTable).where(inArray(usersTable.id, ids("userId"))), db.select().from(vansTable).where(inArray(vansTable.id, ids("vanId"))), db.select().from(orgsTable).where(inArray(orgsTable.id, ids("orgId")))]);
  return [...por].map(([id, l]) => {
    const p = l[0]!, ult = l[l.length - 1]!, us = u.find((x) => x.id === p.userId), va = v.find((x) => x.id === p.vanId), or = o.find((x) => x.id === p.orgId);
    return { id, quem: p.userId ? "Família" : p.vanId ? "Motorista" : or?.kind === "empresa" ? "Empresa" : "Escola", nome: us?.name ?? va?.driverName ?? or?.name ?? "", contato: us?.phone ?? va?.driverPhone ?? or?.phone ?? "", espera: ult.de === "pessoa", ultima: ult.texto, em: ult.createdAt, mensagens: l.map((m) => ({ id: m.id, de: m.de, texto: m.texto, em: m.createdAt })) };
  }).sort((a, b) => Number(b.espera) - Number(a.espera) || b.em.getTime() - a.em.getTime());
}
router.get("/admin/ajuda", async (_req, res): Promise<void> => { res.json({ conversas: await conversas() }); });
router.post("/admin/ajuda/:id", async (req, res): Promise<void> => {
  const d = donoDe(String(req.params.id)), texto = clean(req.body?.texto, MAX);
  if (!d || !(await db.select({ id: ajudaTable.id }).from(ajudaTable).where(da(d)).limit(1)).length) { res.status(404).json({ error: "Conversa não encontrada" }); return; }
  if (texto.length < 2) { res.status(400).json({ error: "Escreva a resposta." }); return; }
  const [m] = await db.insert(ajudaTable).values({ ...d, de: "elo", texto }).returning();
  const corpo = texto.length > 140 ? `${texto.slice(0, 137)}…` : texto;
  if ("userId" in d) await addNotification(d.userId, "O ELO respondeu você", corpo, "aviso", `ajuda:${m!.id}`, "/ajuda");
  else if ("vanId" in d) await sendPushVan(d.vanId, { title: "O ELO respondeu você", body: corpo, url: "/motorista", tag: "ajuda" }).catch(() => undefined);
  res.status(201).json({ ok: true });
});

export default router;
