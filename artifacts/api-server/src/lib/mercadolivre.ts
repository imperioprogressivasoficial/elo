import { db, settingsTable } from "@workspace/db";
import { sql } from "drizzle-orm";
import { setting } from "../routes/loja";

/** Mercado Livre: conta ligada por autorização. O acesso dura 6 horas e a chave de renovação vale uma vez só: guarda a nova sempre. */
export type ConfigMl = { clientId: string; secret: string; access?: string; refresh?: string; expira?: number; userId?: number; nome?: string; anuncios: string[]; estado?: string; estadoAte?: number; volta?: string; ultima?: string };
const API = () => process.env.MERCADO_LIVRE_URL ?? "https://api.mercadolibre.com";
export async function configMl(): Promise<ConfigMl | null> { const v = await setting("mercado_livre"); return v ? (JSON.parse(v) as ConfigMl) : null; }
export async function guardaMl(muda: (c: ConfigMl | null) => ConfigMl | null) {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('mercado_livre'))`);
    const [row] = await tx.select().from(settingsTable).where(sql`${settingsTable.key} = 'mercado_livre'`), novo = muda(row ? (JSON.parse(row.value) as ConfigMl) : null);
    if (!novo) await tx.delete(settingsTable).where(sql`${settingsTable.key} = 'mercado_livre'`);
    else await tx.insert(settingsTable).values({ key: "mercado_livre", value: JSON.stringify(novo) }).onConflictDoUpdate({ target: settingsTable.key, set: { value: JSON.stringify(novo) } });
    return novo;
  });
}
export class ErroMl extends Error {}
export async function troca(c: ConfigMl, corpo: Record<string, string>) {
  let r: globalThis.Response;
  try { r = await fetch(`${API()}/oauth/token`, { method: "POST", headers: { accept: "application/json", "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: c.clientId, client_secret: c.secret, ...corpo }), signal: AbortSignal.timeout(15_000) }); }
  catch { throw new ErroMl("O Mercado Livre não respondeu."); }
  const j = (await r.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; expires_in?: number; user_id?: number };
  if (!r.ok || !j.access_token) throw new ErroMl("O Mercado Livre não aceitou a autorização. Ligue a conta de novo.");
  return { access: j.access_token, refresh: j.refresh_token, expira: Date.now() + (j.expires_in ?? 21_600) * 1000, userId: j.user_id };
}
let renovando: Promise<ConfigMl> | null = null;
async function comAcesso(): Promise<ConfigMl> {
  const c = await configMl();
  if (!c?.refresh) throw new ErroMl("A conta do Mercado Livre não está ligada.");
  if (c.access && (c.expira ?? 0) > Date.now() + 120_000) return c;
  // Uma renovação por vez: a segunda gastaria uma chave que já não vale.
  return (renovando ??= (async () => {
    // Outra chamada pode ter renovado entre a leitura e agora.
    const c = (await configMl())!; if (c.access && (c.expira ?? 0) > Date.now() + 120_000) return c;
    const n = await troca(c, { grant_type: "refresh_token", refresh_token: c.refresh! }); return (await guardaMl((x) => (x ? { ...x, ...n, refresh: n.refresh ?? x.refresh, userId: x.userId ?? n.userId } : null)))!; })().finally(() => { renovando = null; }));
}
export async function ml(path: string, headers: Record<string, string> = {}) {
  const c = await comAcesso();
  let r: globalThis.Response;
  try { r = await fetch(`${API()}${path}`, { headers: { authorization: `Bearer ${c.access}`, ...headers }, signal: AbortSignal.timeout(20_000) }); } catch { throw new ErroMl("O Mercado Livre não respondeu."); }
  if (!r.ok) throw new ErroMl(r.status === 401 || r.status === 403 ? "O Mercado Livre recusou o acesso. Ligue a conta de novo." : `O Mercado Livre respondeu com erro ${r.status}.`);
  return r;
}
export const mlJson = async <T>(path: string, headers?: Record<string, string>) => (await ml(path, headers)).json() as Promise<T>;
