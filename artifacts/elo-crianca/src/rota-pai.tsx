import { useCallback, useEffect, useState } from 'react';
import { GraduationCap, House, MapPin } from 'lucide-react';
import { api, Face, kidName, kmText, type Kid, type TripRoute } from '@/trajeto';
import { useAtiva } from '@/ativa';
import '@/rota-pai.css';

export type Parada = { mine: boolean; kind: 'casa' | 'ponto' | 'escola' | 'parada'; label: string | null; lat: number | null; lng: number | null; meters: number | null; seconds: number | null };
export type Rota = { live: boolean; reason: string | null; sentido: 'ida' | 'volta' | null; onboard: boolean; before: number; target: Parada['kind'] | null; seconds: number | null; meters: number | null; stops: Parada[]; coords: [number, number][]; lento?: [number, number][][] };

/** O caminho da van até a criança, com as paradas antes dela. Ao vivo atualiza a cada 5 s. */
export function useRota(childId: number | null, on: boolean) {
  const [rota, setRota] = useState<Rota | null>(null), ativa = useAtiva();
  useEffect(() => setRota(null), [childId, on]);
  const load = useCallback(async (): Promise<boolean> => { if (!childId || !on) return false; try { const r = await api<Rota>(`/children/${childId}/rota`); setRota(p => (JSON.stringify(p) === JSON.stringify(r) ? p : r)); return r.live; } catch { return false; } }, [childId, on]);
  useEffect(() => {
    if (!ativa) return; let t = 0, off = false;
    const loop = async () => { const live = await load(); if (!off) t = window.setTimeout(loop, live ? 5000 : 20_000); };
    loop(); return () => { off = true; clearTimeout(t); };
  }, [load, ativa]);
  return rota;
}
/** Mesmo formato do mapa: a linha até a última parada da criança. */
export const rotaNoMapa = (r: Rota | null): TripRoute | null => (r && r.coords.length > 1 && r.target ? { kind: r.live ? 'live' : 'plan', to: r.target === 'escola' ? 'school' : 'home', pickup: !r.onboard, coords: r.coords, lento: r.lento, distance: r.meters ?? 0 } : null);
export const minutos = (s: number | null) => (s == null ? '' : s < 60 ? '1 min' : `${Math.round(s / 60)} min`);
const paradas = (n: number) => `${n} ${n === 1 ? 'parada' : 'paradas'}`;

export function fraseRota(r: Rota, name: string) {
  const eta = r.live && r.seconds != null ? `${minutos(r.seconds)}${r.meters ? ` · ${kmText(r.meters)}` : ''}` : '';
  if (!r.live) {
    const a = r.stops.findIndex(s => s.mine), b = r.stops.findLastIndex(s => s.mine), mid = Math.max(0, b - a - 1);
    if (r.sentido === 'ida') return { title: r.before ? `${paradas(r.before)} antes de ${name}` : `${name} é a primeira parada`, side: 'previsto' };
    return { title: mid ? `${paradas(mid)} entre a escola e a casa` : 'Da escola direto para casa', side: 'previsto' };
  }
  if (!r.before) return { title: r.onboard ? (r.target === 'escola' ? 'Próxima parada: escola' : 'Próxima parada: casa') : `${name} é a próxima parada`, side: eta };
  return { title: r.onboard ? `${paradas(r.before)} até ${r.target === 'escola' ? 'a escola' : 'a casa'}` : `${paradas(r.before)} antes de ${name}`, side: eta };
}

/** Linha do trajeto: a van, cada parada, a casa e a escola, com o tempo de cada uma. */
export function LinhaRota({ rota, kid }: { rota: Rota; kid?: Kid }) {
  const name = kidName(kid), f = fraseRota(rota, name);
  let n = 0;
  // Muitas paradas seguidas viram uma só, com o número dentro, para caber no celular.
  const nodes: { key: string; mine: boolean; n?: number; kind: Parada['kind']; text: string; qtd: number; time: string }[] = [];
  const outras = rota.stops.filter(s => !s.mine).length;
  rota.stops.forEach((s, i) => {
    if (s.mine) { nodes.push({ key: `m${i}`, mine: true, kind: s.kind, text: s.kind === 'escola' ? 'Escola' : s.kind === 'ponto' ? 'Ponto' : 'Casa', qtd: 1, time: rota.live ? minutos(s.seconds) : '' }); return; }
    n++; const last = nodes.at(-1);
    if (outras > 3 && last && !last.mine) { last.qtd++; last.text = `${last.qtd} paradas`; last.time = rota.live ? minutos(s.seconds) : ''; return; }
    nodes.push({ key: `p${i}`, mine: false, kind: 'parada', n, text: '', qtd: 1, time: rota.live ? minutos(s.seconds) : '' });
  });
  return <div className="rp" data-testid="card-rota-pai">
    <p className="rp-t"><b>{f.title}</b>{f.side && <span>{f.side}</span>}</p>
    <ol className={rota.live ? 'live' : ''}>
      {rota.live && <li className="van"><i><Face kid={rota.onboard ? kid : undefined} size={34} />{!rota.onboard && <VanIcon />}</i><b>Agora</b><small>{'\u00a0'}</small></li>}
      {nodes.map(s => <li key={s.key} className={s.mine ? 'mine' : 'stop'}><i>{s.mine ? (s.kind === 'escola' ? <GraduationCap size={17} /> : s.kind === 'ponto' ? <MapPin size={16} /> : <House size={16} />) : s.qtd > 1 ? '' : s.n}</i>{s.text ? <b>{s.text}</b> : <b className="sr-only">Parada {s.n}</b>}<small>{s.time || '\u00a0'}</small></li>)}
    </ol>
  </div>;
}
/** Por que as outras paradas não têm nome. */
export const NotaParadas = ({ rota }: { rota: Rota | null }) => (rota?.stops.some(s => !s.mine) ? <p className="rp-n">Por segurança, as paradas das outras famílias aparecem em um ponto aproximado, sem nome nem endereço. O mesmo vale para a sua casa no mapa das outras famílias.</p> : null);
const VanIcon = () => <svg viewBox="0 0 32 32" width="20" height="20" aria-hidden="true"><rect x="3" y="8" width="26" height="15" rx="4" fill="#fff" /><rect x="6" y="11" width="6" height="5" rx="1.2" fill="#0f8f80" /><rect x="14" y="11" width="6" height="5" rx="1.2" fill="#0f8f80" /><rect x="22" y="11" width="5" height="5" rx="1.2" fill="#0f8f80" /><circle cx="10" cy="24" r="2.6" fill="#fff" /><circle cx="22" cy="24" r="2.6" fill="#fff" /></svg>;
