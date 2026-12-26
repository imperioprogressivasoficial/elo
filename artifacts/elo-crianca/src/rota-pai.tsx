import { useCallback, useEffect, useState } from 'react';
import { Check, GraduationCap, House, MapPin } from 'lucide-react';
import { api, Face, kidName, kmText, type Kid, type TripRoute } from '@/trajeto';
import { fala, type Veiculo } from '@/veiculo';
import { useAtiva } from '@/ativa';
import '@/rota-pai.css';

export type Parada = { mine: boolean; /** Número da parada na viagem inteira. */ n: number; kind: 'casa' | 'ponto' | 'escola' | 'parada'; label: string | null; lat: number | null; lng: number | null; meters: number | null; seconds: number | null };
/** Horas previstas antes de sair, contadas do horário da escola. */
type Previsto = { sai: string; passa: string; chega: string; dia: string };
export type Rota = { live: boolean; garagem?: boolean; saiuAs?: string | null; comGaragem?: boolean; previsto?: Previsto | null; /** Hora do último sinal, quando ele parou de chegar. */ sinalAs?: string | null; /** Rua em que a van está agora. */ rua: string | null; reason: string | null; sentido: 'ida' | 'volta' | null; onboard: boolean; before: number; /** Número da parada da criança nesta viagem. */ vez: number; /** Paradas que a van já fez. */ feitas: number; target: Parada['kind'] | null; seconds: number | null; meters: number | null; stops: Parada[]; coords: [number, number][]; lento?: [number, number][][] };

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
export const rotaNoMapa = (r: Rota | null): TripRoute | null => (r && r.coords.length > 1 && r.target ? { kind: r.live ? 'live' : 'plan', to: r.target === 'escola' ? 'school' : 'home', pickup: !r.onboard, coords: r.coords, lento: r.lento, distance: r.meters ?? 0, ...(r.live && !r.before && r.meters != null && r.meters <= 1500 && { perto: r.meters }) } : null);
export const minutos = (s: number | null) => (s == null ? '' : s < 60 ? '1 min' : `${Math.round(s / 60)} min`);
const HORA = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Bahia' });
/** A hora em que a van chega, para a família se programar. */
export const chegaAs = (s: number | null) => (s == null ? '' : HORA.format(Date.now() + s * 1000));
/** Resumo curto para o cartão do Início. */
export const resumoRota = (r: Rota | null) => (!r?.live || r.seconds == null ? '' : `${r.before ? `${paradas(r.before)} antes` : 'Próxima parada'} · chega às ${chegaAs(r.seconds)}`);
const paradas = (n: number) => `${n} ${n === 1 ? 'parada' : 'paradas'}`;

export function fraseRota(r: Rota, name: string) {
  const eta = r.live && r.seconds != null ? `chega às ${chegaAs(r.seconds)}` : '';
  if (!r.live) {
    const lado = r.previsto ? `previsto ${r.previsto.passa}` : 'previsto', a = r.stops.findIndex(s => s.mine), b = r.stops.findLastIndex(s => s.mine), mid = Math.max(0, b - a - 1);
    if (r.sentido === 'ida') return { title: r.before ? `${paradas(r.before)} antes de ${name}` : `${name} é a primeira parada`, side: lado };
    return { title: mid ? `${paradas(mid)} entre a escola e a casa` : 'Da escola direto para casa', side: lado };
  }
  if (!r.before) return { title: r.onboard ? (r.target === 'escola' ? 'Próxima parada: escola' : 'Próxima parada: casa') : `${name} é a próxima parada`, side: eta };
  return { title: r.onboard ? `${paradas(r.before)} até ${r.target === 'escola' ? 'a escola' : 'a casa'}` : `${paradas(r.before)} antes de ${name}`, side: eta };
}

type Linha = { key: string; tipo: 'feita' | 'van' | 'mine' | 'stop' | 'mais'; icone: React.ReactNode; t: string; s?: string | null; seg?: number | null };
/** As paradas de cima para baixo, com a rua e a hora de cada uma: o que a van já fez, onde ela está, quem vem antes e a parada da criança. */
export function LinhaRota({ rota, kid, tipo }: { rota: Rota; kid?: Kid; tipo?: Veiculo }) {
  const name = kidName(kid), f = fraseRota(rota, name), [aberta, setTodas] = useState(() => window.matchMedia('(min-width: 1024px) and (min-height: 500px)').matches);
  const cabe = rota.stops.length <= 3, todas = aberta || cabe;
  const linhas: Linha[] = [], dela = rota.stops.map((s, i) => (s.mine ? i : -1)).filter(i => i >= 0), alvo = rota.sentido === 'volta' ? dela.at(-1) ?? 0 : dela[0] ?? 0;
  if (rota.live && rota.saiuAs && todas) linhas.push({ key: 'saiu', tipo: 'feita', icone: <Check size={14} strokeWidth={3} />, t: `Saiu da garagem às ${rota.saiuAs}` });
  if (rota.live && rota.feitas > 0 && todas) linhas.push({ key: 'feitas', tipo: 'feita', icone: <Check size={14} strokeWidth={3} />, t: `${paradas(rota.feitas)} já ${rota.feitas === 1 ? 'feita' : 'feitas'}` });
  if (rota.garagem) linhas.push({ key: 'garagem', tipo: 'van', icone: <VanIcon />, t: `${fala(tipo).O} ainda está na garagem`, s: 'Avisamos quando sair' });
  if (rota.live) linhas.push({ key: 'van', tipo: 'van', icone: rota.onboard ? <Face kid={kid} size={26} /> : <VanIcon />, t: rota.onboard ? `${name} está ${fala(tipo).no}` : `${fala(tipo).O} está aqui`, s: [rota.rua, rota.meters ? `a ${kmText(rota.meters)} ${rota.target === 'escola' ? 'da escola' : 'de casa'}` : ''].filter(Boolean).join(', ').replace(/^a /, 'A ') });
  const mostra = (s: Parada, i: number) => linhas.push(s.mine
    ? { key: `m${i}`, tipo: 'mine', icone: s.kind === 'escola' ? <GraduationCap size={15} /> : s.kind === 'ponto' ? <MapPin size={14} /> : <House size={14} />, t: s.kind === 'escola' ? 'Escola' : s.kind === 'ponto' ? 'Ponto de encontro' : 'Sua casa', s: s.label, seg: s.seconds }
    : { key: `p${i}`, tipo: 'stop', icone: s.n, t: s.label ?? `Parada ${s.n}`, seg: s.seconds });
  // Fechada, a lista mostra a próxima parada e a da criança. As do meio abrem com um toque.
  let guarda: Parada[] = [];
  const solta = () => { if (guarda.length === 1) mostra(guarda[0], rota.stops.indexOf(guarda[0])); else if (guarda.length) linhas.push({ key: `g${guarda[0].n}`, tipo: 'mais', icone: null, t: `Mais ${paradas(guarda.length)}` }); guarda = []; };
  rota.stops.forEach((s, i) => { if (!todas && i > alvo && rota.stops.length > 3) return; if (!todas && !s.mine && i > 0) { guarda.push(s); return; } solta(); mostra(s, i); });
  solta();
  return <div className="rp" data-testid="card-rota-pai">
    <p className="rp-t"><b>{f.title}</b>{f.side && <span>{f.side}</span>}</p>
    <ol className={rota.live ? 'live' : ''}>
      {linhas.map(l => <li key={l.key} className={l.tipo}><i>{l.icone}</i><span className="rp-l">{l.tipo === 'mais' ? <button type="button" onClick={() => setTodas(true)} data-testid="rota-mais">{l.t}</button> : <b>{l.t}</b>}{l.s && <small>{l.s}</small>}</span>{rota.live && l.seg != null && <span className="rp-h"><b>{chegaAs(l.seg)}</b><small>{minutos(l.seg)}</small></span>}</li>)}
    </ol>
    {!cabe && <button type="button" className="rp-v" onClick={() => setTodas(v => !v)} aria-expanded={todas} data-testid="rota-todas">{todas ? 'Mostrar menos' : 'Ver todas as paradas'}</button>}
  </div>;
}
/** Por que as outras paradas não têm nome. */
export const NotaParadas = ({ rota }: { rota: Rota | null }) => (rota?.stops.some(s => !s.mine) ? <p className="rp-n">Por segurança, das outras paradas você vê só a rua, sem o número e sem o nome da criança. As outras famílias veem o mesmo da sua casa.</p> : null);
const VanIcon = () => <svg viewBox="0 0 32 32" width="20" height="20" aria-hidden="true"><rect x="3" y="8" width="26" height="15" rx="4" fill="#fff" /><rect x="6" y="11" width="6" height="5" rx="1.2" fill="#0f8f80" /><rect x="14" y="11" width="6" height="5" rx="1.2" fill="#0f8f80" /><rect x="22" y="11" width="5" height="5" rx="1.2" fill="#0f8f80" /><circle cx="10" cy="24" r="2.6" fill="#fff" /><circle cx="22" cy="24" r="2.6" fill="#fff" /></svg>;
