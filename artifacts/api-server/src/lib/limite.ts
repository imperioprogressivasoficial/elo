import type { Request } from "express";

/** O endereço que o nosso servidor de entrada viu. O cabeçalho que o visitante manda não conta: qualquer um inventa outro a cada pedido. */
export const ipOf = (req: Request) => req.ip ?? "?";

/** Janela simples em memória: no máximo `max` vezes por `ms` para a mesma chave. */
const windows = new Map<string, number[]>();
export function allowed(key: string, max: number, ms: number) {
  const now = Date.now();
  const recent = (windows.get(key) ?? []).filter((at) => now - at < ms);
  if (recent.length >= max) { windows.set(key, recent); return false; }
  recent.push(now); windows.set(key, recent);
  if (windows.size > 5000) for (const [k, v] of windows) if (!v.some((at) => now - at < ms)) windows.delete(k);
  return true;
}

/** Já passou do limite? Só olha, sem contar. */
export const cheio = (key: string, max: number, ms: number) => (windows.get(key) ?? []).filter((at) => Date.now() - at < ms).length >= max;
