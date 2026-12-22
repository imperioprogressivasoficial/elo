import { eq } from "drizzle-orm";
import { db, settingsTable } from "@workspace/db";

/** Preços do ELO, em centavos. O app do pai, o carrinho e as páginas de venda mostram estes mesmos valores (elo-crianca/src/precos.ts). */
export const ANNUAL_CENTS = 23990;
export const MONTHLY_CENTS = 2990;
export const SETUP_CENTS = 2990;
export const CARD_CENTS = 2990;
export const EXTRA_CENTS = 3990;
export const DRIVER_FEE_CENTS = 4900;
/** Preço dos pedidos feitos antes de o valor ser gravado em cada item (até 22/12/2026). */
export const LEGACY_CENTS = { anual: 17990, mensal: 1990 } as const;

/** Pior caso usado na trava: tudo pago pela loja de aplicativos e imposto da faixa mais cara de software. */
const STORE = 0.15, TAX = 0.155, KEEP = 0.1;
const COSTS = { pulseira: 2000, embalagem: 300, freteFamilia: 200, adesivo: 1291, freteAdesivo: 200, cracha: 1216, blusa: 5406, pulseiraKit: 2000, caneta: 447, caderno: 4171, caixa: 1298, freteKit: 2000 };

/** Maior comissão que ainda deixa sobra. Da família, o ELO guarda ao menos 10%; do motorista, o bastante para pagar o adesivo e o kit em um ano. */
export async function shareCeiling() {
  const [row] = await db.select().from(settingsTable).where(eq(settingsTable.key, "custos"));
  let saved: Record<string, number> = {};
  try { saved = row ? JSON.parse(row.value) as Record<string, number> : {}; } catch { /* usa os custos planejados */ }
  const c = { ...COSTS, ...Object.fromEntries(Object.entries(saved).filter(([k]) => k in COSTS)) };
  const tax = saved.imposto !== undefined ? saved.imposto / 10000 : TAX;
  const band = c.pulseira + c.embalagem + c.freteFamilia;
  const gifts = c.adesivo + c.freteAdesivo + c.cracha + c.blusa + c.pulseiraKit + c.caneta + c.caderno + c.caixa + c.freteKit;
  const pct = (n: number) => Math.max(0, Math.min(100, Math.floor(n * 100 + 1e-9)));
  return { familia: pct(1 - STORE - tax - KEEP - band / ANNUAL_CENTS), motorista: pct(1 - STORE - tax - gifts / 12 / DRIVER_FEE_CENTS) };
}
