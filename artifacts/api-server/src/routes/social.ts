import { randomBytes } from "node:crypto";
import { Router, type IRouter, type Request, type Response } from "express";
import { eq } from "drizzle-orm";
import { db, socialLoginsTable, usersTable } from "@workspace/db";
import { createSession, getSessionUserId, getUser, SEM_SENHA } from "../lib/auth";
import { addNotification } from "./elo";
import { conferirToken, guardarPendente, PROVEDORES, saveSocialConfig, socialConfig, type Provedor } from "../lib/social";

const router: IRouter = Router();
const SEGURO = process.env.NODE_ENV === "production";
const COOKIE = "elo_social";
/** O retorno do Google e da Apple é um POST vindo de outro site: o cookie precisa de SameSite=None. */
const opts = { httpOnly: true, secure: SEGURO, sameSite: SEGURO ? ("none" as const) : ("lax" as const), path: "/api/auth/social" };
/** Quem já está dentro do app e pediu para ligar o Google ou a Apple. O cookie da conta não volta no POST deles, então fica guardado aqui. */
const ligando = new Map<string, { userId: number; until: number }>();
const provedor = (v: unknown): Provedor | null => (v === "google" || v === "apple" ? v : null);
const origem = (req: Request) => process.env.PUBLIC_APP_URL?.replace(/\/+$/, "") || `${String(req.headers["x-forwarded-proto"] ?? req.protocol).split(",")[0]}://${req.headers["x-forwarded-host"] ?? req.headers.host}`;
const volta = (req: Request, p: Provedor) => `${origem(req)}/api/auth/social/${p}/callback`;

router.get("/auth/social", async (_req, res): Promise<void> => { const c = await socialConfig(); res.json({ google: !!c.google, apple: !!c.apple }); });

router.get("/auth/social/:p/start", async (req, res): Promise<void> => {
  const p = provedor(req.params.p), id = p && (await socialConfig())[p];
  const dono = req.query.ligar === "1" ? await getSessionUserId(req) : null;
  if (!p || !id) { res.redirect(dono ? "/configuracoes/seguranca?social=breve" : "/login?social=breve"); return; }
  const state = randomBytes(18).toString("hex"), nonce = randomBytes(18).toString("hex");
  for (const [k, v] of ligando) if (v.until < Date.now()) ligando.delete(k);
  if (dono) ligando.set(state, { userId: dono, until: Date.now() + 10 * 60_000 });
  res.cookie(COOKIE, `${state}.${nonce}`, { ...opts, maxAge: 10 * 60_000 });
  const q = new URLSearchParams({ client_id: id, redirect_uri: volta(req, p), response_mode: "form_post", state, nonce, ...(p === "google" ? { response_type: "id_token", scope: "openid email profile", prompt: "select_account" } : { response_type: "code id_token", scope: "name email" }) });
  res.redirect(`${PROVEDORES[p].auth}?${q}`);
});

async function retorno(req: Request, res: Response): Promise<void> {
  const p = provedor(req.params.p), [state, nonce] = String(req.cookies?.[COOKIE] ?? "").split(".");
  res.clearCookie(COOKIE, opts);
  const pedido = state ? ligando.get(state) : undefined, dono = pedido && pedido.until > Date.now() ? pedido.userId : null;
  if (state) ligando.delete(state);
  const fail = (why: string) => res.redirect(303, `${dono ? "/configuracoes/seguranca" : "/login"}?social=${why}`);
  if (!p || req.body?.error || !req.body?.id_token) { fail("cancelado"); return; }
  if (!state || req.body.state !== state) { fail("erro"); return; }
  try {
    const who = await conferirToken(p, String(req.body.id_token), (await socialConfig())[p], nonce ?? ""), id = `${p}:${who.sub}`;
    const [had] = await db.select().from(socialLoginsTable).where(eq(socialLoginsTable.id, id));
    if (dono) {
      if (had && had.userId !== dono) { fail("outra"); return; }
      if (!had) { await db.insert(socialLoginsTable).values({ id, userId: dono }).onConflictDoNothing(); await addNotification(dono, `${p === "google" ? "Google" : "Apple"} conectado`, "Agora você também pode entrar por aqui.", "security"); }
      res.redirect(303, "/configuracoes/seguranca?social=ligado"); return;
    }
    if (had && (await getUser(had.userId))) { await createSession(had.userId, res); res.redirect(303, "/"); return; }
    if (!who.email || !who.verified) { fail("email"); return; }
    const [same] = await db.select().from(usersTable).where(eq(usersTable.email, who.email));
    if (same) { guardarPendente(res, id, who.email); fail("vincular"); return; }
    // A Apple manda o nome só na primeira vez, fora do token.
    let name = who.name;
    if (!name && typeof req.body.user === "string") try { const n = (JSON.parse(req.body.user) as { name?: { firstName?: string; lastName?: string } }).name; name = [n?.firstName, n?.lastName].filter(Boolean).join(" "); } catch { /* sem nome */ }
    const [user] = await db.insert(usersTable).values({ name: (name || who.email.split("@")[0]).slice(0, 80), email: who.email, phone: "", passwordHash: SEM_SENHA, role: "family" }).returning();
    await db.insert(socialLoginsTable).values({ id, userId: user.id });
    await createSession(user.id, res);
    res.redirect(303, "/onboarding");
  } catch (err) { req.log?.warn({ err }, "entrar com provedor"); fail("erro"); }
}
router.post("/auth/social/:p/callback", retorno);

/* Ajustes do administrador. O /admin já é conferido em senha.ts, que vem antes. */
router.get("/admin/social", async (req, res): Promise<void> => { res.json({ ...(await socialConfig()), volta: { google: volta(req, "google"), apple: volta(req, "apple") } }); });
router.put("/admin/social", async (req, res): Promise<void> => {
  const google = String(req.body?.google ?? "").trim().slice(0, 200), apple = String(req.body?.apple ?? "").trim().slice(0, 200);
  if (google && !/^[\w-]+\.apps\.googleusercontent\.com$/.test(google)) { res.status(400).json({ error: "O código do Google termina em .apps.googleusercontent.com" }); return; }
  if (apple && !/^[A-Za-z0-9.-]{3,}$/.test(apple)) { res.status(400).json({ error: "Confira o Services ID da Apple" }); return; }
  await saveSocialConfig({ google, apple });
  res.json({ google, apple, volta: { google: volta(req, "google"), apple: volta(req, "apple") } });
});

export default router;
