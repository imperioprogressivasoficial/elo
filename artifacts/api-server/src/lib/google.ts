import { createSign } from "node:crypto";
import { chaveDaLoja } from "./chaves";

/** Cartão da viagem no app Android da loja (Firebase). Sem a conta de serviço, nada é enviado. */
let passe: { de: string; ate: number; token: string } | null = null;
async function acesso(c: { client_email: string; private_key: string }) {
  if (passe && passe.de === c.client_email && Date.now() < passe.ate) return passe.token;
  const aud = process.env.GOOGLE_TOKEN_URL || "https://oauth2.googleapis.com/token", agora = Math.floor(Date.now() / 1000), b64 = (v: object) => Buffer.from(JSON.stringify(v)).toString("base64url");
  const base = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({ iss: c.client_email, scope: "https://www.googleapis.com/auth/firebase.messaging", aud: "https://oauth2.googleapis.com/token", iat: agora, exp: agora + 3600 })}`;
  const r = await fetch(aud, { method: "POST", signal: AbortSignal.timeout(8000), headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${base}.${createSign("RSA-SHA256").update(base).sign(c.private_key, "base64url")}` }) });
  const j = await r.json().catch(() => ({})) as { access_token?: string; expires_in?: number };
  if (!r.ok || !j.access_token) throw new Error("O Google recusou a conta de serviço");
  passe = { de: c.client_email, ate: Date.now() + ((j.expires_in ?? 3600) - 300) * 1000, token: j.access_token }; return j.access_token;
}
export async function mandaGoogle(token: string, data: Record<string, string>, urgente = false): Promise<"ok" | "morto" | "falhou" | "desligado"> {
  const c = await chaveDaLoja("google"); if (!c) return "desligado";
  try {
    const r = await fetch(`${process.env.FCM_URL || "https://fcm.googleapis.com"}/v1/projects/${c.project_id}/messages:send`, { method: "POST", signal: AbortSignal.timeout(8000), headers: { "Content-Type": "application/json", Authorization: `Bearer ${await acesso(c)}` }, body: JSON.stringify({ message: { token, data, android: { priority: urgente ? "HIGH" : "NORMAL", ttl: "600s", collapse_key: data.id?.slice(0, 60) } } }) });
    if (r.ok) return "ok";
    return r.status === 404 || /UNREGISTERED/.test(await r.text()) ? "morto" : "falhou";
  } catch { return "falhou"; }
}
