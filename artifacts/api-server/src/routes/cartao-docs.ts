import { createHmac, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { Router, type IRouter, type Request } from "express";
import { and, desc, eq, sql } from "drizzle-orm";
import { childDocumentsTable, childrenTable, db, usersTable } from "@workspace/db";
import { addNotification, brTime, newBandCode, ownedChild, ownerId, sendDocument } from "./elo";

/**
 * Cartão físico de documentos (fica com os pais). O QR leva a /d/CÓDIGO.
 * Sem o PIN de 6 dígitos que os pais definem, quem lê o cartão não vê nada, nem o nome da criança.
 * Com o PIN certo, abre só os documentos marcados "no cartão", por 10 minutos, e os pais são avisados.
 * 5 PINs errados bloqueiam o cartão por 15 minutos e avisam os pais.
 */
const router: IRouter = Router();
const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;
const MAX_FAILS = 5;
const LOCK_MS = 15 * 60_000;
const TOKEN_MS = 10 * 60_000;

async function hashPin(pin: string) {
  const salt = randomBytes(16);
  return `${salt.toString("hex")}:${(await scrypt(pin, salt, 32)).toString("hex")}`;
}
async function pinOk(pin: string, stored: string) {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const got = await scrypt(pin, Buffer.from(salt, "hex"), 32);
  return timingSafeEqual(got, Buffer.from(hash, "hex"));
}
const secret = () => process.env.SESSION_SECRET ?? "elo-local-development";
function signToken(code: string, exp: number) {
  return `${exp}.${createHmac("sha256", secret()).update(`cartao-docs:${code}:${exp}`).digest("hex").slice(0, 32)}`;
}
function tokenOk(code: string, token: string) {
  const [exp, sig] = String(token).split(".");
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  const want = signToken(code, Number(exp)).split(".")[1];
  return want.length === sig.length && timingSafeEqual(Buffer.from(want), Buffer.from(sig));
}
const parseCode = (raw: unknown) => { const m = String(raw ?? "").toUpperCase().match(/^[A-Z0-9]{8}$/); return m ? m[0] : null; };
async function childByCard(code: string) {
  const [child] = await db.select().from(childrenTable).where(eq(childrenTable.cardCode, code));
  return child;
}
async function parentOnly(req: Request, res: import("express").Response) {
  const userId = await ownerId(req, res); if (!userId) return null;
  const [user] = await db.select({ role: usersTable.role }).from(usersTable).where(eq(usersTable.id, userId));
  if (user?.role === "caregiver") { res.status(403).json({ error: "Só os pais mexem no cartão de documentos." }); return null; }
  return userId;
}

/** Garante o código do cartão (usado no pedido do cartão pelo app). */
export async function ensureCardCode(child: typeof childrenTable.$inferSelect) {
  if (child.cardCode) return child.cardCode;
  for (let i = 0; i < 5; i++) {
    const code = newBandCode();
    if (await childByCard(code)) continue;
    await db.update(childrenTable).set({ cardCode: code }).where(eq(childrenTable.id, child.id));
    return code;
  }
  throw new Error("Não deu para gerar o código do cartão");
}

/** Situação do cartão no app dos pais: PIN definido e quais documentos vão no cartão. */
router.get("/children/:childId/doc-card", async (req, res): Promise<void> => {
  const userId = await parentOnly(req, res); if (!userId) return;
  const child = await ownedChild(Number(req.params.childId), userId);
  if (!child) { res.status(404).json({ error: "Criança não encontrada" }); return; }
  const docs = await db.select({ id: childDocumentsTable.id, name: childDocumentsTable.name, onCard: childDocumentsTable.onCard })
    .from(childDocumentsTable).where(eq(childDocumentsTable.childId, child.id)).orderBy(desc(childDocumentsTable.createdAt));
  res.json({ cardCode: child.cardCode, hasPin: !!child.docPinHash, locked: !!child.cardLockedUntil && child.cardLockedUntil > new Date(), documents: docs });
});

router.put("/children/:childId/doc-pin", async (req, res): Promise<void> => {
  const userId = await parentOnly(req, res); if (!userId) return;
  const child = await ownedChild(Number(req.params.childId), userId);
  if (!child) { res.status(404).json({ error: "Criança não encontrada" }); return; }
  const pin = String(req.body?.pin ?? "");
  if (!/^\d{6}$/.test(pin)) { res.status(400).json({ error: "O PIN tem 6 números." }); return; }
  if (/^(\d)\1{5}$/.test(pin) || "0123456789".includes(pin) || "9876543210".includes(pin)) { res.status(400).json({ error: "PIN fácil demais. Evite 123456 ou números repetidos." }); return; }
  await db.update(childrenTable).set({ docPinHash: await hashPin(pin), cardFails: 0, cardLockedUntil: null }).where(eq(childrenTable.id, child.id));
  await addNotification(child.familyId, "PIN do cartão alterado", `O PIN do cartão de documentos de ${child.preferredName || child.name} foi definido.`, "security");
  res.json({ ok: true });
});

/** Pais logados vinculam um cartão novo lendo o QR (igual à pulseira). */
router.post("/children/:childId/doc-card/link", async (req, res): Promise<void> => {
  const userId = await parentOnly(req, res); if (!userId) return;
  const child = await ownedChild(Number(req.params.childId), userId);
  if (!child) { res.status(404).json({ error: "Criança não encontrada" }); return; }
  const code = parseCode(req.body?.code);
  if (!code) { res.status(400).json({ error: "Código inválido" }); return; }
  const other = await childByCard(code);
  if (other && other.id !== child.id) { res.status(409).json({ error: "Este cartão já é de outra criança" }); return; }
  const [band] = await db.select({ id: childrenTable.id }).from(childrenTable).where(eq(childrenTable.bandCode, code));
  if (band) { res.status(409).json({ error: "Este código é de uma pulseira, não de um cartão" }); return; }
  await db.update(childrenTable).set({ cardCode: code }).where(eq(childrenTable.id, child.id));
  await addNotification(child.familyId, "Cartão de documentos vinculado", `O cartão ${code} agora é de ${child.preferredName || child.name}. O anterior deixou de valer.`, "security");
  res.json({ cardCode: code });
});

/** O que o cartão mostra antes do PIN: nada sobre a criança. Para pais logados, diz se é deles. */
router.get("/d/:code", async (req, res): Promise<void> => {
  const code = parseCode(req.params.code);
  const child = code ? await childByCard(code) : undefined;
  res.json({ linked: !!child, hasPin: !!child?.docPinHash, locked: !!child?.cardLockedUntil && child.cardLockedUntil > new Date() });
});

router.post("/d/:code/abrir", async (req, res): Promise<void> => {
  const code = parseCode(req.params.code);
  const child = code ? await childByCard(code) : undefined;
  if (!code || !child || !child.docPinHash) { res.status(404).json({ error: "Cartão sem documentos liberados." }); return; }
  // O bloqueio acabou: a contagem recomeça.
  if (child.cardLockedUntil && child.cardLockedUntil <= new Date()) await db.update(childrenTable).set({ cardFails: 0, cardLockedUntil: null }).where(eq(childrenTable.id, child.id));
  if (child.cardLockedUntil && child.cardLockedUntil > new Date()) {
    res.status(423).json({ error: `Cartão bloqueado por tentativas erradas. Tente de novo às ${brTime(child.cardLockedUntil).time}.` }); return;
  }
  const pin = String(req.body?.pin ?? "");
  // A tentativa conta antes de conferir o PIN: pedidos ao mesmo tempo não passam do limite.
  const [conta] = await db.update(childrenTable).set({ cardFails: sql`${childrenTable.cardFails} + 1` }).where(eq(childrenTable.id, child.id)).returning({ fails: childrenTable.cardFails });
  const fails = conta?.fails ?? 1;
  if (fails > MAX_FAILS || !/^\d{6}$/.test(pin) || !(await pinOk(pin, child.docPinHash))) {
    const lock = fails >= MAX_FAILS;
    if (lock) await db.update(childrenTable).set({ cardLockedUntil: new Date(Date.now() + LOCK_MS) }).where(eq(childrenTable.id, child.id));
    if (fails === MAX_FAILS) await addNotification(child.familyId, "Cartão de documentos bloqueado", `Alguém errou o PIN do cartão de ${child.preferredName || child.name} ${MAX_FAILS} vezes. Ele fica bloqueado por 15 minutos.`, "security");
    res.status(lock ? 423 : 401).json({ error: lock ? "PIN errado 5 vezes. O cartão ficou bloqueado por 15 minutos e os pais foram avisados." : `PIN errado. Restam ${MAX_FAILS - fails} tentativas.` });
    return;
  }
  await db.update(childrenTable).set({ cardFails: 0 }).where(eq(childrenTable.id, child.id));
  const exp = Date.now() + TOKEN_MS;
  const token = signToken(code, exp);
  const docs = await db.select().from(childDocumentsTable).where(and(eq(childDocumentsTable.childId, child.id), eq(childDocumentsTable.onCard, true))).orderBy(desc(childDocumentsTable.createdAt));
  await addNotification(child.familyId, "Documentos abertos pelo cartão", `Os documentos de ${child.preferredName || child.name} foram abertos com o PIN às ${brTime(new Date()).time}.`, "security");
  res.json({
    name: child.preferredName || child.name, birthDate: child.birthDate, expiresAt: new Date(exp).toISOString(),
    documents: docs.map((d) => ({ id: d.id, name: d.name, contentType: d.contentType, size: d.size, url: `/api/d/${code}/documentos/${d.id}?t=${encodeURIComponent(token)}` })),
  });
});

router.get("/d/:code/documentos/:documentId", async (req, res): Promise<void> => {
  const code = parseCode(req.params.code);
  if (!code || !tokenOk(code, String(req.query.t ?? ""))) { res.status(401).json({ error: "Acesso expirado. Digite o PIN de novo." }); return; }
  const child = await childByCard(code);
  if (!child) { res.status(404).json({ error: "Documento não encontrado" }); return; }
  const [doc] = await db.select().from(childDocumentsTable).where(and(eq(childDocumentsTable.id, Number(req.params.documentId)), eq(childDocumentsTable.childId, child.id), eq(childDocumentsTable.onCard, true)));
  if (!doc) { res.status(404).json({ error: "Documento não encontrado" }); return; }
  await sendDocument(req, res, doc);
});

export default router;
