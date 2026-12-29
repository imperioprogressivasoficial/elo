import { createPrivateKey } from "node:crypto";
import { eq } from "drizzle-orm";
import { db, settingsTable } from "@workspace/db";

/** Chaves das lojas: coladas pelo dono em /admin, guardadas no banco e nunca devolvidas para a tela. */
type Chaves = { apple: { chave: string; id: string; time: string }; google: { project_id: string; client_email: string; private_key: string }; assinatura: Partial<Record<AppLoja, string[]>> };
export const APPS_LOJA = ["pais", "motorista", "escola", "educacao"] as const;
type AppLoja = (typeof APPS_LOJA)[number];
const KEY = { apple: "loja_apple", google: "loja_google", assinatura: "loja_assinatura" } as const, cofre = new Map<string, { at: number; v: unknown }>();
export async function chaveDaLoja<K extends keyof Chaves>(k: K): Promise<Chaves[K] | null> {
  const ja = cofre.get(k); if (ja && Date.now() - ja.at < 60_000) return ja.v as Chaves[K] | null;
  const [row] = await db.select().from(settingsTable).where(eq(settingsTable.key, KEY[k]));
  let v: Chaves[K] | null = null; try { v = row ? JSON.parse(row.value) as Chaves[K] : null; } catch { /* valor estragado: como se não houvesse */ }
  cofre.set(k, { at: Date.now(), v }); return v;
}
export async function guardaChave(k: keyof Chaves, raw: Record<string, unknown> | null): Promise<string | null> {
  if (!raw) { await db.delete(settingsTable).where(eq(settingsTable.key, KEY[k])); cofre.delete(k); return null; }
  const t = (v: unknown) => String(v ?? "").trim(); let valor: object;
  if (k === "apple") {
    const chave = t(raw.chave), id = t(raw.id).toUpperCase(), time = t(raw.time).toUpperCase();
    if (!/^[A-Z0-9]{10}$/.test(id) || !/^[A-Z0-9]{10}$/.test(time)) return "O Key ID e o Team ID têm 10 letras e números.";
    try { if (createPrivateKey(chave).asymmetricKeyType !== "ec") throw new Error(); } catch { return "Cole o arquivo .p8 inteiro, com as linhas BEGIN e END."; }
    valor = { chave, id, time };
  } else if (k === "assinatura") {
    // SHA-256 da chave de cada app (Play Console, Integridade do app). É público: sai em /.well-known/assetlinks.json.
    const v: Partial<Record<AppLoja, string[]>> = {};
    for (const a of APPS_LOJA) for (const parte of t(raw[a]).split(/[\s,;]+/).filter(Boolean)) {
      const hex = parte.toUpperCase().replace(/[^0-9A-F]/g, ""); if (hex.length !== 64) return "O código SHA-256 tem 32 pares, como AA:BB:CC. Copie inteiro.";
      (v[a] ??= []).push(hex.match(/.{2}/g)!.join(":"));
    }
    valor = v;
  } else {
    let j: Record<string, unknown>; try { j = JSON.parse(t(raw.conta)) as Record<string, unknown>; } catch { return "Cole o arquivo .json inteiro da conta de serviço."; }
    if (!t(j.project_id) || !t(j.client_email) || !t(j.private_key)) return "Este arquivo não é de uma conta de serviço do Firebase.";
    try { createPrivateKey(t(j.private_key)); } catch { return "A chave dentro do arquivo está incompleta."; }
    valor = { project_id: t(j.project_id), client_email: t(j.client_email), private_key: t(j.private_key) };
  }
  const value = JSON.stringify(valor);
  await db.insert(settingsTable).values({ key: KEY[k], value }).onConflictDoUpdate({ target: settingsTable.key, set: { value } }); cofre.delete(k); return null;
}
