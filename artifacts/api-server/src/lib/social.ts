import { createPublicKey, createVerify, randomBytes } from "node:crypto";
import type { Request, Response } from "express";
import { eq } from "drizzle-orm";
import { db, settingsTable, socialLoginsTable } from "@workspace/db";

/** Entrar com Google e Apple. Fica pronto e só aparece ligado quando os códigos das contas de desenvolvedor são salvos em Ajustes. */
export type Provedor = "google" | "apple";
export type SocialConfig = { google: string; apple: string };
const KEY = "social";
export async function socialConfig(): Promise<SocialConfig> {
  const [row] = await db.select().from(settingsTable).where(eq(settingsTable.key, KEY));
  try { return { google: "", apple: "", ...(row ? (JSON.parse(row.value) as SocialConfig) : {}) }; } catch { return { google: "", apple: "" }; }
}
export async function saveSocialConfig(c: SocialConfig) {
  const value = JSON.stringify(c);
  await db.insert(settingsTable).values({ key: KEY, value }).onConflictDoUpdate({ target: settingsTable.key, set: { value } });
}

export const PROVEDORES: Record<Provedor, { auth: string; jwks: string; iss: string[] }> = {
  google: { auth: process.env.GOOGLE_AUTH_URL || "https://accounts.google.com/o/oauth2/v2/auth", jwks: process.env.GOOGLE_JWKS_URL || "https://www.googleapis.com/oauth2/v3/certs", iss: ["https://accounts.google.com", "accounts.google.com"] },
  apple: { auth: "https://appleid.apple.com/auth/authorize", jwks: "https://appleid.apple.com/auth/keys", iss: ["https://appleid.apple.com"] },
};

export type Pessoa = { sub: string; email: string; verified: boolean; name: string };
/** Confere a assinatura e os dados do token que o Google ou a Apple devolveu. */
export async function conferirToken(p: Provedor, token: string, clientId: string, nonce: string): Promise<Pessoa> {
  const [h, b, s] = token.split("."); if (!h || !b || !s) throw new Error("token");
  const head = JSON.parse(Buffer.from(h, "base64url").toString()) as { alg: string; kid: string };
  if (head.alg !== "RS256") throw new Error("alg");
  const { keys } = (await (await fetch(PROVEDORES[p].jwks, { signal: AbortSignal.timeout(6000) })).json()) as { keys: (Record<string, unknown> & { kid: string })[] };
  const jwk = keys.find((k) => k.kid === head.kid); if (!jwk) throw new Error("chave");
  if (!createVerify("RSA-SHA256").update(`${h}.${b}`).verify(createPublicKey({ key: jwk as never, format: "jwk" }), Buffer.from(s, "base64url"))) throw new Error("assinatura");
  const c = JSON.parse(Buffer.from(b, "base64url").toString()) as { iss: string; aud: string | string[]; exp: number; nonce?: string; sub: string; email?: string; email_verified?: boolean | string; name?: string };
  if (!PROVEDORES[p].iss.includes(c.iss) || ![c.aud].flat().includes(clientId) || c.exp * 1000 < Date.now() - 60_000 || !nonce || c.nonce !== nonce || !c.sub) throw new Error("dados");
  return { sub: String(c.sub), email: String(c.email ?? "").toLowerCase(), verified: c.email_verified === true || c.email_verified === "true", name: String(c.name ?? "") };
}

/**
 * Já existe conta com senha nesse e-mail: a pessoa entra com a senha uma vez e só então o Google ou a Apple fica ligado.
 * Sem isso, quem criasse antes uma conta com o e-mail de outra pessoa receberia os dados dela.
 */
const COOKIE = "elo_social_pend";
const pendentes = new Map<string, { id: string; email: string; until: number }>();
export function guardarPendente(res: Response, id: string, email: string) {
  for (const [k, v] of pendentes) if (v.until < Date.now()) pendentes.delete(k);
  const key = randomBytes(24).toString("hex");
  pendentes.set(key, { id, email, until: Date.now() + 15 * 60_000 });
  res.cookie(COOKIE, key, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 15 * 60_000 });
}
export async function ligarSocialPendente(req: Request, res: Response, user: { id: number; email: string }) {
  const key = String(req.cookies?.[COOKIE] ?? ""), p = pendentes.get(key);
  if (!key) return;
  res.clearCookie(COOKIE); pendentes.delete(key);
  if (p && p.until > Date.now() && p.email === user.email.toLowerCase()) await db.insert(socialLoginsTable).values({ id: p.id, userId: user.id }).onConflictDoNothing();
}
