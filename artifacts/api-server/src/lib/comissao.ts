import { eq } from "drizzle-orm";
import { db, settingsTable } from "@workspace/db";

/**
 * Percentuais da indicação, ajustados no painel do administrador.
 * motorista / escola / pai: parte da mensalidade da família que entrou pelo código deles.
 * escolaMotorista: parte da mensalidade do motorista que a escola trouxe. null = ainda não definido (não paga nada).
 */
export type CommissionRules = { motorista: number; escola: number; pai: number; escolaMotorista: number | null };
const DEFAULTS: CommissionRules = { motorista: 50, escola: 50, pai: 50, escolaMotorista: null };
const KEY = "comissao";

export async function commissionRules(): Promise<CommissionRules> {
  const [row] = await db.select().from(settingsTable).where(eq(settingsTable.key, KEY));
  if (!row) return DEFAULTS;
  try { return { ...DEFAULTS, ...(JSON.parse(row.value) as Partial<CommissionRules>) }; } catch { return DEFAULTS; }
}

export async function saveCommissionRules(rules: CommissionRules) {
  const value = JSON.stringify(rules);
  await db.insert(settingsTable).values({ key: KEY, value }).onConflictDoUpdate({ target: settingsTable.key, set: { value } });
}
