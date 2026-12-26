import type { vansTable } from "@workspace/db";
import { enderecoDoPonto } from "./enderecos";
import { meters } from "../routes/elo";

/**
 * Garagem: onde o veículo dorme. Costuma ser a casa do motorista, então quem é de fora (famílias, escola, portaria) sabe apenas
 * se ele ainda está lá ou se já saiu. Enquanto não sai, a posição não vai para ninguém além dele e da empresa dele.
 */
type Van = Pick<typeof vansTable.$inferSelect, "garagemLat" | "garagemLng" | "saiuEm" | "locationAt" | "isDemo">;
/** Sair pede mais distância do que estar: o GPS parado balança e não pode ficar saindo e voltando. */
const DENTRO = 150, FORA = 220;
const longe = (van: Van, lat: number, lng: number) => (van.garagemLat == null || van.garagemLng == null ? Infinity : meters([van.garagemLat, van.garagemLng], [lat, lng]));
/** Com o trajeto ligado e sem hora de saída, ele ainda está na garagem. */
export const naGaragem = (van: Van) => !van.isDemo && !!van.locationAt && van.garagemLat != null && !van.saiuEm;
/** Hora da saída depois desta leitura. `novo`: o trajeto acabou de começar. */
export function saida(van: Van, lat: number, lng: number, novo: boolean, agora: Date): Date | null {
  const m = longe(van, lat, lng);
  if (novo) return m <= DENTRO ? null : agora;
  return van.saiuEm ?? (m >= FORA ? agora : null);
}

/** Rua do último sinal recebido, para dizer onde a internet do motorista caiu. */
const ruas = new Map<string, Promise<string | null>>();
export function ruaDe(lat: number, lng: number): Promise<string | null> {
  const k = `${lat.toFixed(4)},${lng.toFixed(4)}`; let r = ruas.get(k);
  if (!r) { r = enderecoDoPonto(lat, lng).then((e) => (e.label !== "Minha localização" && /\p{L}{3}/u.test(e.label) ? e.label.replace(/,\s*\d+\w?$/, "") : null)).catch(() => { ruas.delete(k); return null; }); if (ruas.size > 1000) ruas.clear(); ruas.set(k, r); }
  return r;
}
