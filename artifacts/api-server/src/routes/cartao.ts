import { randomBytes } from "node:crypto";
import { Router, type IRouter, type Request } from "express";
import { and, eq, inArray } from "drizzle-orm";
import { aparelhosTable, db } from "@workspace/db";
import { allowed } from "./achados";
import { driverAccess, ownerId, vanByCode } from "./elo";
import { objectStorage } from "./storage";
import { isAdmin } from "./loja";
import { chaveDaLoja, guardaChave } from "../lib/chaves";
import { sessionOrg } from "../lib/painel";
import { fechouCartao, fotoConfere, tokenDoCartao } from "../lib/cartao";

/** Celulares com o app da loja: cadastro para o cartão da viagem na tela bloqueada. */
const router: IRouter = Router();

/** "widget" não tem endereço da loja: só liga o celular à conta, para o widget da tela inicial saber o que mostrar. */
const TIPOS = ["android", "ios", "ios-inicio", "widget"], APPS = ["pais", "motorista", "escola"];
async function cadastra(req: Request, dono: { userId: number } | { vanId: number } | { orgId: number }) {
  const tipo = String(req.body?.tipo ?? ""), token = String(req.body?.token ?? ""), app = String(req.body?.app ?? "");
  if (!TIPOS.includes(tipo) || !APPS.includes(app) || !/^[A-Za-z0-9_:.-]{20,4096}$/.test(token)) return null;
  const pedido = String(req.body?.segredo ?? ""), segredo = /^[A-Za-z0-9_-]{32}$/.test(pedido) ? pedido : randomBytes(24).toString("base64url");
  const endpoint = typeof req.body?.endpoint === "string" && /^https:\/\/.{5,990}$/.test(req.body.endpoint) ? req.body.endpoint : null;
  const linha = { userId: null, vanId: null, orgId: null, ...dono, app, tipo, segredo, endpoint, teste: req.body?.teste === true };
  // O mesmo celular que troca de conta deixa de receber a viagem da conta anterior.
  await db.insert(aparelhosTable).values({ ...linha, token }).onConflictDoUpdate({ target: aparelhosTable.token, set: { ...linha, createdAt: new Date() } });
  return segredo;
}
router.post("/aparelho", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const segredo = await cadastra(req, { userId }); if (!segredo) { res.status(400).json({ error: "Aparelho inválido" }); return; }
  res.status(201).json({ segredo });
});
router.post("/driver/:code/aparelho", async (req, res): Promise<void> => {
  const van = await vanByCode(req.params.code); if (!van) { res.status(404).json({ error: "Van não encontrada" }); return; }
  const a = await driverAccess(req, van); if (!a || a.role === "helper") { res.status(403).json({ error: "Só o motorista recebe este cartão." }); return; }
  const segredo = await cadastra(req, { vanId: van.id }); if (!segredo) { res.status(400).json({ error: "Aparelho inválido" }); return; }
  res.status(201).json({ segredo });
});
router.post("/painel/aparelho", async (req, res): Promise<void> => {
  const org = await sessionOrg(req, res); if (!org) return;
  const segredo = await cadastra(req, { orgId: org.id }); if (!segredo) { res.status(400).json({ error: "Aparelho inválido" }); return; }
  res.status(201).json({ segredo });
});
/** O Firebase trocou o endereço deste celular com o app fechado: quem prova que é ele é o segredo do cadastro. */
router.post("/aparelho/troca", async (req, res): Promise<void> => {
  const segredo = String(req.body?.segredo ?? ""), antigo = String(req.body?.antigo ?? ""), token = String(req.body?.token ?? "");
  if (!allowed(`cartao:${req.ip}`, 120, 60 * 60_000)) { res.status(429).json({ error: "Aguarde um minuto." }); return; }
  if (!/^[A-Za-z0-9_-]{32}$/.test(segredo) || !/^[A-Za-z0-9_:.-]{20,4096}$/.test(token)) { res.status(400).json({ error: "Aparelho inválido" }); return; }
  const [a] = await db.select({ id: aparelhosTable.id }).from(aparelhosTable).where(and(eq(aparelhosTable.segredo, segredo), eq(aparelhosTable.token, antigo), inArray(aparelhosTable.tipo, ["android", "ios", "ios-inicio"]))).limit(1);
  if (!a) { res.status(404).json({ error: "Aparelho não encontrado" }); return; }
  await db.delete(aparelhosTable).where(eq(aparelhosTable.token, token)); await db.update(aparelhosTable).set({ token }).where(eq(aparelhosTable.id, a.id));
  res.json({ ok: true });
});
/** Saiu da conta neste celular. */
router.post("/aparelho/sair", async (req, res): Promise<void> => {
  const tokens = (Array.isArray(req.body?.tokens) ? req.body.tokens as unknown[] : []).map(String).filter((t) => t.length >= 20).slice(0, 5);
  if (tokens.length) {
    const donos = await db.delete(aparelhosTable).where(inArray(aparelhosTable.token, tokens)).returning({ segredo: aparelhosTable.segredo });
    if (donos.length) await db.delete(aparelhosTable).where(and(inArray(aparelhosTable.segredo, donos.map((d) => d.segredo)), eq(aparelhosTable.tipo, "ios-viagem")));
  }
  res.json({ ok: true });
});
/** O iPhone abriu o cartão, talvez com o app fechado, e manda o endereço dele. */
router.post("/aparelho/viagem", async (req, res): Promise<void> => {
  const segredo = String(req.body?.segredo ?? ""), cartao = String(req.body?.cartao ?? ""), token = String(req.body?.token ?? "");
  if (!allowed(`cartao:${req.ip}`, 120, 60 * 60_000)) { res.status(429).json({ error: "Aguarde um minuto." }); return; }
  if (!/^[A-Za-z0-9_-]{32}$/.test(segredo) || !/^viagem(-van)?:\d{1,10}$/.test(cartao) || !/^[a-fA-F0-9]{32,400}$/.test(token) || !(await tokenDoCartao(segredo, cartao, token))) { res.status(400).json({ error: "Cartão inválido" }); return; }
  res.status(201).json({ ok: true });
});
/** Arrastou o cartão para fora no navegador: não volta nesta viagem. */
router.post("/cartao/fechou", (req, res): void => {
  const endpoint = String(req.body?.endpoint ?? ""), id = String(req.body?.id ?? "");
  if (/^https:\/\/.{5,990}$/.test(endpoint) && /^viagem(-van)?:\d{1,10}$/.test(id) && allowed(`fechou:${req.ip}`, 120, 60 * 60_000)) fechouCartao(endpoint, id);
  res.json({ ok: true });
});
router.get("/cartao/foto/*path", async (req, res): Promise<void> => {
  const raw = req.params.path as unknown as string | string[], path = `/objects/${Array.isArray(raw) ? raw.join("/") : raw}`;
  if (!fotoConfere(path, Number(req.query.exp) || 0, String(req.query.s ?? ""))) { res.status(403).json({ error: "Endereço vencido" }); return; }
  try {
    const o = await objectStorage.openObjectEntity(path); if (!o.contentType.startsWith("image/")) { (o.stream as unknown as { destroy(): void }).destroy(); res.sendStatus(404); return; }
    res.setHeader("Content-Type", o.contentType); res.setHeader("Cache-Control", "private, max-age=3600"); res.setHeader("X-Content-Type-Options", "nosniff"); o.stream.pipe(res);
  } catch { res.sendStatus(404); }
});

const situacao = async () => ({ apple: !!(await chaveDaLoja("apple")), google: !!(await chaveDaLoja("google")) });
router.get("/admin/lojas", async (req, res): Promise<void> => { if (!isAdmin(req)) { res.status(401).json({ error: "Chave inválida." }); return; } res.json(await situacao()); });
router.put("/admin/lojas/:qual", async (req, res): Promise<void> => {
  if (!isAdmin(req)) { res.status(401).json({ error: "Chave inválida." }); return; }
  const qual = String(req.params.qual); if (qual !== "apple" && qual !== "google") { res.sendStatus(404); return; }
  const erro = await guardaChave(qual, req.body?.clear === true ? null : req.body ?? {}); if (erro) { res.status(400).json({ error: erro }); return; }
  res.json(await situacao());
});
export default router;
