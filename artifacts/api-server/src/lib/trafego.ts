import { eq } from "drizzle-orm";
import { db, settingsTable } from "@workspace/db";

/**
 * Trânsito ao vivo no caminho da rota (TomTom Routing). A chave é colada no painel do administrador e nunca volta para a tela.
 * Vai só o traçado das ruas: sem nome, código ou qualquer dado de criança ou motorista.
 */
type Ponto = [number, number];
export type Trafego = { atraso: number; total: number; trechos: { de: number; ate: number; atraso: number; forte: boolean }[]; em: number };
const KEY = "trafego", CONTA = "trafego.uso", LIMITE_MES = 19_000;

export async function trafegoChave(): Promise<string | null> {
  const [row] = await db.select().from(settingsTable).where(eq(settingsTable.key, KEY));
  return row?.value || null;
}
const grava = (key: string, value: string) => db.insert(settingsTable).values({ key, value }).onConflictDoUpdate({ target: settingsTable.key, set: { value } });
export async function salvaTrafego(chave: string | null) {
  if (!chave) { await db.delete(settingsTable).where(eq(settingsTable.key, KEY)); return; }
  await grava(KEY, chave);
}
/** Consultas feitas neste mês, para não passar da cota grátis do serviço. */
export async function trafegoUso() {
  const mes = new Date().toISOString().slice(0, 7), [row] = await db.select().from(settingsTable).where(eq(settingsTable.key, CONTA));
  const [m, n] = (row?.value ?? "").split(":");
  return { mes, usado: m === mes ? Number(n) || 0 : 0, limite: LIMITE_MES };
}

const metros = ([a, b]: Ponto, [c, d]: Ponto) => { const x = ((d - b) * Math.PI / 180) * Math.cos(((a + c) / 2) * Math.PI / 180), y = (c - a) * Math.PI / 180; return Math.hypot(x, y) * 6_371_000; };
type Resposta = { routes?: { summary?: { travelTimeInSeconds?: number; trafficDelayInSeconds?: number }; legs?: { points?: { latitude: number; longitude: number }[] }[]; sections?: { sectionType?: string; startPointIndex?: number; endPointIndex?: number; simpleCategory?: string; delayInSeconds?: number; magnitudeOfDelay?: number }[] }[] };

/** Lê a resposta do serviço. Os trechos saem como fração do caminho (0 a 1), para pintar sobre o nosso traçado. */
export function leTrafego(r: Resposta): Trafego | null {
  const rota = r.routes?.[0], total = rota?.summary?.travelTimeInSeconds; if (!rota || !total) return null;
  const p = (rota.legs ?? []).flatMap((l) => l.points ?? []).map((x) => [x.latitude, x.longitude] as Ponto); if (p.length < 2) return null;
  const acc = [0]; for (let i = 1; i < p.length; i++) acc.push(acc[i - 1] + metros(p[i - 1], p[i]));
  const fim = acc.at(-1) || 1;
  const trechos = (rota.sections ?? []).filter((s) => s.sectionType === "TRAFFIC" && (s.magnitudeOfDelay ?? 0) >= 1 && s.startPointIndex != null && s.endPointIndex != null && s.endPointIndex < p.length)
    .map((s) => ({ de: acc[s.startPointIndex!] / fim, ate: acc[s.endPointIndex!] / fim, atraso: Math.max(0, Math.round(s.delayInSeconds ?? 0)), forte: (s.magnitudeOfDelay ?? 0) >= 3 })).filter((t) => t.ate > t.de);
  return { atraso: Math.max(0, Math.round(rota.summary?.trafficDelayInSeconds ?? 0)), total: Math.round(total), trechos, em: Date.now() };
}

const guardado = new Map<string, Trafego>();
let falhou = 0;
/** Trânsito de agora no traçado. Null: sem chave, cota do mês no fim ou serviço fora do ar. Vale por 2 minutos por veículo. */
export async function trafego(quem: string, coords: Ponto[], chave?: string): Promise<Trafego | null> {
  if (coords.length < 2) return null;
  const alvo = coords.at(-1)!, id = `${quem}|${alvo[0].toFixed(3)},${alvo[1].toFixed(3)}`, tem = guardado.get(id);
  if (!chave && tem && Date.now() - tem.em < 120_000) return tem;
  if (!chave && Date.now() - falhou < 60_000) return null;
  const k = chave ?? (await trafegoChave()); if (!k) return null;
  const uso = await trafegoUso(); if (!chave && uso.usado >= uso.limite) return null;
  await grava(CONTA, `${uso.mes}:${uso.usado + 1}`);
  const passo = Math.max(1, Math.ceil(coords.length / 400)), apoio = coords.filter((_, i) => i % passo === 0 || i === coords.length - 1);
  const ponta = (p: Ponto) => `${p[0].toFixed(5)},${p[1].toFixed(5)}`;
  try {
    const base = process.env.TOMTOM_URL || "https://api.tomtom.com";
    const r = await fetch(`${base}/routing/1/calculateRoute/${ponta(coords[0])}:${ponta(alvo)}/json?key=${encodeURIComponent(k)}&traffic=true&sectionType=traffic&travelMode=car&routeType=fastest`, {
      method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(4500), body: JSON.stringify({ supportingPoints: apoio.map(([latitude, longitude]) => ({ latitude, longitude })) }),
    });
    if (!r.ok) throw new Error(String(r.status));
    const lido = leTrafego((await r.json()) as Resposta); if (!lido) throw new Error("vazio");
    guardado.set(id, lido); if (guardado.size > 3000) guardado.delete(guardado.keys().next().value!);
    return lido;
  } catch (e) { if (chave) throw e; falhou = Date.now(); return null; }
}
