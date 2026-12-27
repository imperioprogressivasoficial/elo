import { createHash, randomBytes } from "node:crypto";
import { Router, type IRouter, type Request } from "express";
import { and, desc, eq, gt, isNull } from "drizzle-orm";
import { db, orgSessionsTable, orgsTable, passwordResetsTable, sessionsTable, usersTable, vansTable } from "@workspace/db";
import { cortaAvisos } from "../lib/acessos";
import { hashPassword } from "../lib/auth";
import { emailConfig, saveEmailConfig, sendEmail, type EmailConfig } from "../lib/email";
import { logger } from "../lib/logger";
import { allowed, ipOf } from "../lib/limite";
import { addNotification, DEMO_DOMAIN, newDriverKey } from "./elo";
import { clean, isAdmin } from "./loja";
import { siteOrigin } from "./parceiros";

/**
 * Senha esquecida, para famílias e para escola/empresa. Com e-mail configurado, o link vai por e-mail.
 * Sem e-mail, o pedido aparece no painel do administrador, que confere a pessoa e manda o link pelo WhatsApp do cadastro.
 */
const router: IRouter = Router();
type Kind = "familia" | "painel" | "motorista";
const HOUR = 3_600_000;
const sha = (t: string) => createHash("sha256").update(t).digest("hex");

async function account(kind: Kind, by: { email?: string; id?: number }) {
  if (kind === "painel") { const [o] = await db.select().from(orgsTable).where(by.id ? eq(orgsTable.id, by.id) : eq(orgsTable.email, by.email ?? "")); return o ? { id: o.id, name: o.name, email: o.email, phone: o.phone } : null; }
  if (kind === "motorista") { const [v] = await db.select().from(vansTable).where(by.id ? eq(vansTable.id, by.id) : eq(vansTable.loginEmail, by.email ?? "")); return v?.loginEmail ? { id: v.id, name: v.driverName, email: v.loginEmail, phone: v.driverPhone ?? "" } : null; }
  const [u] = await db.select().from(usersTable).where(by.id ? eq(usersTable.id, by.id) : eq(usersTable.email, by.email ?? ""));
  return u && !u.email.endsWith(DEMO_DOMAIN) ? { id: u.id, name: u.name, email: u.email, phone: u.phone } : null;
}
async function issue(req: Request, resetId: number, hours: number, sentBy: string) {
  const token = randomBytes(24).toString("base64url");
  await db.update(passwordResetsTable).set({ tokenHash: sha(token), expiresAt: new Date(Date.now() + hours * HOUR), sentBy }).where(eq(passwordResetsTable.id, resetId));
  return `${siteOrigin(req)}/nova-senha?t=${token}`;
}

router.post("/auth/esqueci", async (req, res): Promise<void> => {
  if (!allowed(`esqueci:${ipOf(req)}`, 6, HOUR)) { res.status(429).json({ error: "Muitos pedidos seguidos. Tente de novo em uma hora." }); return; }
  const kind: Kind = req.body?.kind === "painel" ? "painel" : req.body?.kind === "motorista" ? "motorista" : "familia";
  const email = clean(req.body?.email, 160).toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(email)) { res.status(400).json({ error: "Confira o e-mail." }); return; }
  const config = await emailConfig();
  // A resposta é a mesma com ou sem conta: ninguém descobre quem está cadastrado.
  res.json({ ok: true, byEmail: !!config });
  try {
    const acc = await account(kind, { email });
    if (!acc) return;
    const [open] = await db.select().from(passwordResetsTable).where(and(eq(passwordResetsTable.kind, kind), eq(passwordResetsTable.accountId, acc.id), isNull(passwordResetsTable.usedAt), gt(passwordResetsTable.createdAt, new Date(Date.now() - 24 * HOUR)))).orderBy(desc(passwordResetsTable.id)).limit(1);
    const row = open ?? (await db.insert(passwordResetsTable).values({ kind, accountId: acc.id }).returning())[0];
    if (config) await sendEmail(acc.email, "Crie uma senha nova no ELO", `Olá, ${acc.name.split(" ")[0]}.\n\nRecebemos um pedido para trocar a sua senha. O link vale por 1 hora e só pode ser usado uma vez.\n\nSe não foi você, ignore este e-mail: a sua senha continua a mesma.`, { label: "Criar senha nova", url: await issue(req, row.id, 1, "email") }, config);
  } catch (err) { logger.warn({ err }, "Pedido de senha falhou"); }
});

router.post("/auth/nova-senha", async (req, res): Promise<void> => {
  if (!allowed(`novasenha:${ipOf(req)}`, 20, HOUR)) { res.status(429).json({ error: "Muitas tentativas. Aguarde alguns minutos." }); return; }
  const token = String(req.body?.token ?? ""), password = String(req.body?.password ?? "");
  if (password.length < 8 || password.length > 200) { res.status(400).json({ error: "A senha precisa de pelo menos 8 caracteres." }); return; }
  // Marca como usado na mesma operação que confere: o link não vale duas vezes.
  const [row] = token.length < 20 ? [] : await db.update(passwordResetsTable).set({ usedAt: new Date() }).where(and(eq(passwordResetsTable.tokenHash, sha(token)), isNull(passwordResetsTable.usedAt), gt(passwordResetsTable.expiresAt, new Date()))).returning();
  if (!row) { res.status(400).json({ error: "Este link venceu ou já foi usado. Peça outro." }); return; }
  const passwordHash = hashPassword(password);
  if (row.kind === "painel") {
    await db.update(orgsTable).set({ passwordHash }).where(eq(orgsTable.id, row.accountId));
    await db.delete(orgSessionsTable).where(eq(orgSessionsTable.orgId, row.accountId));
  } else if (row.kind === "motorista") {
    await db.update(vansTable).set({ passwordHash, driverKey: newDriverKey() }).where(eq(vansTable.id, row.accountId));
    await cortaAvisos({ vanId: row.accountId });
  } else {
    await db.update(usersTable).set({ passwordHash }).where(eq(usersTable.id, row.accountId));
    await db.delete(sessionsTable).where(eq(sessionsTable.userId, row.accountId));
    await cortaAvisos({ userId: row.accountId });
    await addNotification(row.accountId, "Senha alterada", "Sua senha foi trocada. Se não foi você, fale com o ELO.", "security");
  }
  res.json({ ok: true, kind: row.kind });
});

/* ---------- Administrador ---------- */
router.use("/admin", (req, res, next) => { if (!isAdmin(req)) { res.status(401).json({ error: "Chave inválida." }); return; } next(); });

router.get("/admin/senhas", async (_req, res): Promise<void> => {
  const rows = await db.select().from(passwordResetsTable).where(isNull(passwordResetsTable.usedAt)).orderBy(desc(passwordResetsTable.id)).limit(50);
  const out = [];
  for (const r of rows) { const acc = await account(r.kind as Kind, { id: r.accountId }); if (acc) out.push({ id: r.id, kind: r.kind, name: acc.name, email: acc.email, phone: acc.phone, createdAt: r.createdAt, sentBy: r.sentBy, expiresAt: r.expiresAt }); }
  res.json({ items: out });
});
router.post("/admin/senhas/:id/link", async (req, res): Promise<void> => {
  const [row] = await db.select().from(passwordResetsTable).where(and(eq(passwordResetsTable.id, Number(req.params.id) || 0), isNull(passwordResetsTable.usedAt)));
  if (!row) { res.status(404).json({ error: "Pedido não encontrado." }); return; }
  res.json({ url: await issue(req, row.id, 24, "administrador") });
});
router.delete("/admin/senhas/:id", async (req, res): Promise<void> => {
  await db.delete(passwordResetsTable).where(eq(passwordResetsTable.id, Number(req.params.id) || 0));
  res.json({ ok: true });
});

router.get("/admin/email", async (_req, res): Promise<void> => { const c = await emailConfig(); res.json(c ? { host: c.host, port: c.port, user: c.user, from: c.from, hasPass: true } : null); });
router.put("/admin/email", async (req, res): Promise<void> => {
  const b = req.body ?? {}, cur = await emailConfig();
  if (b.clear === true) { await saveEmailConfig(null); res.json(null); return; }
  const c: EmailConfig = { host: clean(b.host, 120), port: Number(b.port), user: clean(b.user, 160), pass: String(b.pass ?? "") || (cur && cur.user === clean(b.user, 160) && cur.host === clean(b.host, 120) ? cur.pass : ""), from: clean(b.from, 160) || clean(b.user, 160) };
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(c.host) || !Number.isInteger(c.port) || c.port < 1 || c.port > 65535 || !c.user || !c.pass || !/^\S+@\S+\.\S+$/.test(c.from)) { res.status(400).json({ error: "Confira servidor, porta, usuário, senha e remetente." }); return; }
  try { await sendEmail(c.from, "E-mail do ELO ligado", "Este é o teste de envio. Os avisos de senha e de renovação já saem por aqui.", undefined, c); }
  catch (err) { res.status(400).json({ error: `O servidor de e-mail recusou: ${(err as Error).message.slice(0, 160)}` }); return; }
  await saveEmailConfig(c);
  res.json({ host: c.host, port: c.port, user: c.user, from: c.from, hasPass: true });
});

export default router;
