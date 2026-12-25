import { createPrivateKey, sign } from "node:crypto";
import { connect, type ClientHttp2Session } from "node:http2";
import { chaveDaLoja } from "./chaves";

/** Avisos e cartão da viagem no iPhone, direto com a Apple (APNs). Sem a chave da conta de desenvolvedor, nada é enviado. */
export type EnvioApple = { token: string; bundle: string; teste: boolean; tipo: "alert" | "liveactivity"; corpo: object; urgente?: boolean };
const b64 = (v: object) => Buffer.from(JSON.stringify(v)).toString("base64url");
let cracha: { de: string; at: number; jwt: string } | null = null;
function jwt(c: { chave: string; id: string; time: string }) {
  // A Apple recusa crachá trocado a toda hora e também o que tem mais de uma hora.
  if (cracha && cracha.de === c.id + c.time && Date.now() - cracha.at < 45 * 60_000) return cracha.jwt;
  const base = `${b64({ alg: "ES256", kid: c.id })}.${b64({ iss: c.time, iat: Math.floor(Date.now() / 1000) })}`;
  const jwt = `${base}.${sign("sha256", Buffer.from(base), { key: createPrivateKey(c.chave), dsaEncoding: "ieee-p1363" }).toString("base64url")}`;
  cracha = { de: c.id + c.time, at: Date.now(), jwt }; return jwt;
}
const linhas = new Map<string, ClientHttp2Session>();
function linha(url: string) {
  const ja = linhas.get(url); if (ja && !ja.closed && !ja.destroyed) return ja;
  const s = connect(url), sai = () => { if (linhas.get(url) === s) linhas.delete(url); };
  s.on("error", sai); s.on("close", sai); s.on("goaway", sai); s.unref(); linhas.set(url, s); return s;
}
/** Devolve "morto" quando o aparelho desinstalou o app ou o cartão já foi fechado. */
export async function mandaApple(e: EnvioApple): Promise<"ok" | "morto" | "falhou" | "desligado"> {
  const c = await chaveDaLoja("apple"); if (!c) return "desligado";
  const url = process.env.APNS_URL || (e.teste ? "https://api.sandbox.push.apple.com" : "https://api.push.apple.com");
  return new Promise((ok) => {
    const s = linha(url), viva = e.tipo === "liveactivity";
    const r = s.request({ ":method": "POST", ":path": `/3/device/${e.token}`, authorization: `bearer ${jwt(c)}`, "apns-topic": viva ? `${e.bundle}.push-type.liveactivity` : e.bundle, "apns-push-type": e.tipo, "apns-priority": e.urgente ? "10" : "5", "apns-expiration": String(Math.floor(Date.now() / 1000) + (viva ? 600 : 3600)) });
    let status = 0, texto = "";
    r.setTimeout(8000, () => { r.close(); ok("falhou"); });
    r.on("response", (h) => { status = Number(h[":status"]); }); r.setEncoding("utf8"); r.on("data", (d) => { texto += d; });
    r.on("error", () => ok("falhou"));
    r.on("end", () => ok(status === 200 ? "ok" : status === 410 || /BadDeviceToken|Unregistered|ExpiredToken/.test(texto) ? "morto" : "falhou"));
    r.end(JSON.stringify(e.corpo));
  });
}
