import type { VanViva } from "./trajetos";

/**
 * O que a rota diz para uma criança agora: quantas paradas faltam, em quantos segundos a van chega e qual é o número da parada dela.
 * A conta mora em routes/rota.ts; os avisos do trajeto, em routes/elo.ts, pedem por aqui.
 */
export type Previsao = { antes: number; segundos: number; vez: number; /** Nome da parada, quantas são e em quanto tempo o trajeto inteiro acaba. */ parada: string; escola: boolean; total: number; fim: number };
type Conta = (van: VanViva) => Promise<Map<number, Previsao>>;
let conta: Conta | null = null;
export const ensinaPrevisao = (c: Conta) => { conta = c; };
/** Subiu ou desceu alguém: a rota guardada já não vale, e a próxima pergunta refaz a conta. */
let esquece: (vanId: number) => void = () => {};
export const ensinaMudanca = (f: (vanId: number) => void) => { esquece = f; };
export const mudouTurma = (vanId: number) => esquece(vanId);
/** Sem resposta a tempo, o aviso sai do mesmo jeito, só com a distância. */
export async function previsoes(van: VanViva, ms = 6000): Promise<Map<number, Previsao>> {
  if (!conta) return new Map();
  let t: NodeJS.Timeout | undefined;
  try { return await Promise.race([conta(van), new Promise<Map<number, Previsao>>((r) => { t = setTimeout(() => r(new Map()), ms); })]); }
  catch { return new Map(); } finally { clearTimeout(t); }
}
