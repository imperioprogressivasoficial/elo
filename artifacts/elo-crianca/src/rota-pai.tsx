import { useCallback, useEffect, useRef, useState } from 'react';
import { GraduationCap, House, MapPin, Volume2, VolumeX } from 'lucide-react';
import { api, Face, kidName, kmText, type Kid, type TripRoute } from '@/trajeto';
import { tocar } from '@/som';
import { useAtiva } from '@/ativa';
import '@/rota-pai.css';

export type Parada = { mine: boolean; kind: 'casa' | 'ponto' | 'escola' | 'parada'; label: string | null; lat: number | null; lng: number | null; meters: number | null; seconds: number | null };
export type Rota = { live: boolean; reason: string | null; sentido: 'ida' | 'volta' | null; onboard: boolean; before: number; target: Parada['kind'] | null; seconds: number | null; meters: number | null; stops: Parada[]; coords: [number, number][] };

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
export const rotaNoMapa = (r: Rota | null): TripRoute | null => (r && r.coords.length > 1 && r.target ? { kind: r.live ? 'live' : 'plan', to: r.target === 'escola' ? 'school' : 'home', pickup: !r.onboard, coords: r.coords, distance: r.meters ?? 0 } : null);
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
      {rota.live && <li className="van"><i><Face kid={rota.onboard ? kid : undefined} size={34} />{!rota.onboard && <VanIcon />}</i><b>Agora</b><small>ao vivo</small></li>}
      {nodes.map(s => <li key={s.key} className={s.mine ? 'mine' : 'stop'}><i>{s.mine ? (s.kind === 'escola' ? <GraduationCap size={17} /> : s.kind === 'ponto' ? <MapPin size={16} /> : <House size={16} />) : s.qtd > 1 ? '' : s.n}</i>{s.text ? <b>{s.text}</b> : <b className="sr-only">Parada {s.n}</b>}<small>{s.time || '\u00a0'}</small></li>)}
    </ol>
  </div>;
}
/** Por que as outras paradas não têm nome. */
export const NotaParadas = ({ rota }: { rota: Rota | null }) => (rota?.stops.some(s => !s.mine) ? <p className="rp-n">Por segurança, as paradas das outras famílias aparecem em um ponto aproximado, sem nome nem endereço. O mesmo vale para a sua casa no mapa das outras famílias.</p> : null);
const VanIcon = () => <svg viewBox="0 0 32 32" width="20" height="20" aria-hidden="true"><rect x="3" y="8" width="26" height="15" rx="4" fill="#fff" /><rect x="6" y="11" width="6" height="5" rx="1.2" fill="#0f8f80" /><rect x="14" y="11" width="6" height="5" rx="1.2" fill="#0f8f80" /><rect x="22" y="11" width="5" height="5" rx="1.2" fill="#0f8f80" /><circle cx="10" cy="24" r="2.6" fill="#fff" /><circle cx="22" cy="24" r="2.6" fill="#fff" /></svg>;

/* ---------- voz ---------- */
const KEY = 'elo.voz.pai';
const falar = (text: string) => {
  if (!('speechSynthesis' in window)) return;
  const u = new SpeechSynthesisUtterance(text); u.lang = 'pt-BR'; u.rate = 1.02;
  const v = speechSynthesis.getVoices().filter(x => x.lang.replace('_', '-').toLowerCase() === 'pt-br'); const best = v.find(x => /google|luciana|natural|premium/i.test(x.name)) ?? v[0]; if (best) u.voice = best;
  speechSynthesis.cancel(); speechSynthesis.speak(u);
};
const quanto = (s: number) => { const m = Math.max(1, Math.round(s / 60)); return `cerca de ${m === 1 ? 'um minuto' : `${m} minutos`}`; };
const vozParadas = (n: number) => (n === 1 ? 'uma parada' : n === 2 ? 'duas paradas' : `${n} paradas`);
function resumo(r: Rota, name: string) {
  const eta = r.seconds != null ? `, ${quanto(r.seconds)}` : '';
  if (!r.live) return `A van ainda não saiu. Eu aviso quando ela começar o trajeto.`;
  const alvo = r.onboard ? (r.target === 'escola' ? 'da escola' : 'de casa') : `de ${name}`;
  if (r.onboard) return r.before ? `${name} está na van. Faltam ${vozParadas(r.before)} até ${r.target === 'escola' ? 'a escola' : 'a casa'}${eta}.`.replace('Faltam uma', 'Falta uma') : `${name} está na van. A próxima parada é ${r.target === 'escola' ? 'a escola' : 'a sua casa'}${eta}.`;
  return r.before ? `A van está a ${vozParadas(r.before)} ${alvo}${eta}.` : `${name} é a próxima parada${eta}.`;
}
/** Guia em voz do pai: fala quando a van sai, a cada parada que passa, quando está perto e quando a criança embarca ou desce. */
export function useVozRota(rota: Rota | null, name: string) {
  const [on, setOn] = useState(() => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } });
  const prev = useRef<{ live: boolean; onboard: boolean; before: number; near: boolean; reason: string | null } | null>(null);
  useEffect(() => {
    if (!rota) return;
    const near = rota.live && rota.before === 0 && rota.seconds != null && rota.seconds <= 150;
    const p = prev.current, cur = { live: rota.live, onboard: rota.onboard, before: rota.before, near: near || (!!p?.near && p.onboard === rota.onboard && rota.live), reason: rota.reason };
    prev.current = cur;
    if (!on || !p || !name) return;
    if (p.onboard && p.live && rota.reason === 'sem-trajeto') { falar(`${name} desceu da van. Trajeto concluído.`); return; }
    if (!rota.live) return;
    if (!p.live) falar(`A van de ${name} saiu. ${resumo(rota, name)}`);
    else if (!p.onboard && rota.onboard) falar(`${name} embarcou. ${resumo(rota, name).replace(`${name} está na van. `, '')}`);
    else if (cur.near && !p.near) falar(rota.onboard ? (rota.target === 'escola' ? `A van está chegando na escola.` : `A van está chegando em casa com ${name}.`) : `A van está chegando para buscar ${name}.`);
    else if (rota.before < p.before) falar(resumo(rota, name));
  }, [rota, on, name]);
  useEffect(() => () => { if ('speechSynthesis' in window) speechSynthesis.cancel(); }, []);
  const flip = () => { const v = !on; setOn(v); try { localStorage.setItem(KEY, v ? '1' : '0'); } catch { /* modo privado */ } if (v) falar(`Voz ligada. ${rota && !rota.reason ? resumo(rota, name) : ''}`); else { if ('speechSynthesis' in window) speechSynthesis.cancel(); tocar('botao'); } };
  return { on, flip };
}
export const BotaoVoz = ({ on, flip }: { on: boolean; flip: () => void }) => ('speechSynthesis' in window ? <button onClick={flip} aria-pressed={on} className={`rp-voz ${on ? 'on' : ''}`} data-testid="button-voz-pai">{on ? <Volume2 size={18} /> : <VolumeX size={18} />}{on ? 'Voz ligada' : 'Ligar voz'}</button> : null);
