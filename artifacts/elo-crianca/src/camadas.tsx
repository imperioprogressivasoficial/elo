import { useEffect, useState } from 'react';
import { Check, Layers } from 'lucide-react';
import type { GeoJSONSource, Map as MlMap } from 'maplibre-gl';
import { Folha } from '@/folha';
import { tocar } from '@/som';
import { trocaRelevo, useRelevo } from '@/relevo';
import '@/camadas.css';

/** O que o motorista pode ligar e desligar no mapa. A escolha fica guardada no celular e vale no Início e na navegação. */
export type Camada = 'semaforo' | 'radar' | 'lombada' | 'posto' | 'transito';
const NOME: Record<Camada, string> = { semaforo: 'Semáforos', radar: 'Radares', lombada: 'Lombadas', posto: 'Postos', transito: 'Trânsito' };
const PONTOS = ['semaforo', 'radar', 'lombada', 'posto'] as const;
const svg = (corpo: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 48 48">${corpo}</svg>`;
/** Desenhos próprios, no jeito das placas de rua. Os mesmos aparecem no mapa e na folha de escolha. */
const DESENHO: Record<Camada, string> = {
  semaforo: svg('<rect x="13.5" y="4.5" width="21" height="39" rx="8" fill="#1c2b2d" stroke="#fff" stroke-width="2.6"/><circle cx="24" cy="13.2" r="4.5" fill="#ff4b4b"/><circle cx="24" cy="24" r="4.5" fill="#ffc42e"/><circle cx="24" cy="34.8" r="4.5" fill="#2fd07f"/>'),
  radar: svg('<circle cx="24" cy="24" r="18.5" fill="#fff" stroke="#d81f3c" stroke-width="4.4"/><rect x="13" y="18.4" width="22" height="14" rx="3.4" fill="#1c2b2d"/><path d="M19 18.6l2-3.4h6l2 3.4z" fill="#1c2b2d"/><circle cx="24" cy="25.4" r="4.4" fill="#fff"/><circle cx="24" cy="25.4" r="2" fill="#1c2b2d"/>'),
  lombada: svg('<rect x="9.4" y="9.4" width="29.2" height="29.2" rx="4.6" transform="rotate(45 24 24)" fill="#ffc42e" stroke="#1c2b2d" stroke-width="2.4"/><path d="M12.6 29h5c2.200 0 2.900-7.600 6.400-7.600s4.200 7.600 6.400 7.600h5" fill="none" stroke="#1c2b2d" stroke-width="3.600" stroke-linecap="round" stroke-linejoin="round"/>'),
  posto: svg('<rect x="5" y="5" width="38" height="38" rx="11" fill="#1769d2" stroke="#fff" stroke-width="2.6"/><path d="M15 34.500V16.500a3 3 0 0 1 3-3h7a3 3 0 0 1 3 3v18M13 34.500h17" fill="none" stroke="#fff" stroke-width="2.900" stroke-linecap="round" stroke-linejoin="round"/><path d="M18.600 18h5.800v4.800h-5.800z" fill="#fff"/><path d="M28 24.500h1.800a2 2 0 0 1 2 2v3.300a1.800 1.800 0 0 0 3.600 0V20.200l-3.800-3.800" fill="none" stroke="#fff" stroke-width="2.500" stroke-linecap="round" stroke-linejoin="round"/>'),
  transito: svg('<rect x="5" y="5" width="38" height="38" rx="11" fill="#fff"/><path d="M14 37c0-9 20-10 20-26" fill="none" stroke="#8fd3ca" stroke-width="7.500" stroke-linecap="round"/><path d="M20 26.500c4.500-3 9-5 11.500-8.500" fill="none" stroke="#fa3c6e" stroke-width="7.500" stroke-linecap="round"/>'),
};
const TRES = svg('<path d="M5 33.500l19 9.500 19-9.500-19-9.500z" fill="#8fd3ca"/><path d="M11 17l10 5v18l-10-5z" fill="#0f8577"/><path d="M31 12l-10 5v23l10-5z" fill="#14b8a6"/><path d="M11 17l10-5 10 0-10 5v5z" fill="#c9f0ea"/><path d="M31 23l7 3.500v9l-7-3.500z" fill="#16324f"/><path d="M42 23.500l-4 3v9l4-2z" fill="#2c5c86"/>');
const CHAVE = 'elo.mapa.ver', PADRAO: Camada[] = ['semaforo', 'radar', 'transito'];
const le = (): Camada[] => { try { const v = JSON.parse(localStorage.getItem(CHAVE) ?? 'null'); if (Array.isArray(v)) return v.filter((x): x is Camada => x in NOME); } catch { /* modo privado */ } return PADRAO; };
let atual = le();
const ouvintes = new Set<() => void>();
const guarda = (v: Camada[]) => { atual = v; try { localStorage.setItem(CHAVE, JSON.stringify(v)); } catch { /* modo privado */ } ouvintes.forEach(f => f()); };
function useCamadas() { const [v, setV] = useState(atual); useEffect(() => { const f = () => setV(atual); ouvintes.add(f); return () => { ouvintes.delete(f); }; }, []); return v; }

/** Botão do mapa e a folha com o que mostrar. */
export function BotaoCamadas({ className, transito, test }: { className?: string; /** Só aparece quando o serviço de trânsito está ligado. */ transito: boolean; test?: string }) {
  const [aberto, setAberto] = useState(false), v = useCamadas(), tres = useRelevo(), opcoes = [...(transito ? ['transito' as const] : []), ...PONTOS];
  return <><button type="button" className={className} onClick={() => setAberto(true)} aria-label="O que mostrar no mapa" data-testid={test ?? 'mapa-camadas'}><Layers size={19} /></button>
    {aberto && <Folha titulo="Mostrar no mapa" onClose={() => setAberto(false)} test="folha-camadas"><div className="cm-g"><button type="button" role="switch" aria-checked={tres} onClick={() => { tocar('toque'); trocaRelevo(); }} data-testid="camada-3d"><img src={`data:image/svg+xml,${encodeURIComponent(TRES)}`} alt="" /><b>Mapa 3D</b><i>{tres && <Check size={13} strokeWidth={3.4} />}</i></button>{opcoes.map(c => { const on = v.includes(c); return <button key={c} type="button" role="switch" aria-checked={on} onClick={() => { tocar('toque'); guarda(on ? v.filter(x => x !== c) : [...v, c]); }} data-testid={`camada-${c}`}><img src={`data:image/svg+xml,${encodeURIComponent(DESENHO[c])}`} alt="" /><b>{NOME[c]}</b><i>{on && <Check size={13} strokeWidth={3.4} />}</i></button>; })}</div>
      <p className="cm-n">Semáforos, radares, lombadas e postos vêm do mapa aberto OpenStreetMap e podem faltar em algumas ruas. Siga sempre a sinalização.</p></Folha>}</>;
}

const quadros = new Map<string, Promise<Record<string, [number, number][]>>>();
const quadro = (y: number, x: number) => { const k = `${y}/${x}`; let q = quadros.get(k); if (!q) { q = fetch(`/api/mapa/pontos/${k}`).then(r => { if (!r.ok) throw new Error(); return r.json(); }); q.catch(() => quadros.delete(k)); quadros.set(k, q); } return q; };
/** Está a menos de uns 30 m da rota? */
const noCaminho = (p: [number, number], rota: [number, number][]) => {
  const kx = Math.cos((p[1] * Math.PI) / 180) * 111_320, ky = 110_540;
  for (let i = 1; i < rota.length; i++) {
    const ax = (rota[i - 1][0] - p[0]) * kx, ay = (rota[i - 1][1] - p[1]) * ky, dx = (rota[i][0] - rota[i - 1][0]) * kx, dy = (rota[i][1] - rota[i - 1][1]) * ky, l = dx * dx + dy * dy, t = l ? Math.min(1, Math.max(0, -(ax * dx + ay * dy) / l)) : 0;
    if (Math.hypot(ax + dx * t, ay + dy * t) < 30) return true;
  }
  return false;
};
/**
 * Liga os pontos em um mapa já carregado e busca só o pedaço que está na tela. De perto aparecem todos; de longe, só os que
 * estão no caminho da van. `rota` devolve o caminho de agora, em longitude e latitude.
 */
export function ligaCamadas(m: MlMap, rota: () => [number, number][]) {
  let fim = false, vez = 0;
  const mostra = () => {
    PONTOS.forEach(t => { if (m.getLayer(`pt-${t}`)) m.setLayoutProperty(`pt-${t}`, 'visibility', atual.includes(t) ? 'visible' : 'none'); });
    ['lento'].forEach(id => { if (m.getLayer(id)) m.setLayoutProperty(id, 'visibility', atual.includes('transito') ? 'visible' : 'none'); });
  };
  const busca = async () => {
    if (fim || m.getZoom() < 9.5 || !PONTOS.some(t => atual.includes(t))) return;
    const b = m.getBounds(), n = ++vez, lista: Promise<Record<string, [number, number][]>>[] = [];
    for (let y = Math.floor(b.getSouth() * 10); y <= Math.floor(b.getNorth() * 10); y++) for (let x = Math.floor(b.getWest() * 10); x <= Math.floor(b.getEast() * 10); x++) if (lista.length < 20) lista.push(quadro(y, x));
    const r = (await Promise.allSettled(lista)).flatMap(p => (p.status === 'fulfilled' ? [p.value] : [])); if (fim || n !== vez) return;
    const longe = m.getZoom() < 13, caminho = longe ? rota() : [];
    PONTOS.forEach(t => (m.getSource(`pt-${t}`) as GeoJSONSource | undefined)?.setData({ type: 'FeatureCollection', features: r.flatMap(q => q[t] ?? []).filter(c => atual.includes(t) && (!longe || noCaminho(c, caminho))).map(c => ({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: c } })) } as never));
  };
  const monta = PONTOS.map(async t => {
    const img = new Image(96, 96); img.src = `data:image/svg+xml,${encodeURIComponent(DESENHO[t])}`; await img.decode().catch(() => undefined); if (fim) return;
    if (!m.hasImage(`pt-${t}`)) m.addImage(`pt-${t}`, img, { pixelRatio: 3 });
    m.addSource(`pt-${t}`, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } as never });
    m.addLayer({ id: `pt-${t}`, type: 'symbol', source: `pt-${t}`, minzoom: 9.5, layout: { 'icon-image': `pt-${t}`, 'icon-size': ['interpolate', ['linear'], ['zoom'], 10, .5, 14, .56, 16, .86, 18, 1.05], 'icon-padding': 1, 'icon-pitch-alignment': 'viewport', 'icon-rotation-alignment': 'viewport', visibility: 'none' } });
  });
  const muda = () => { mostra(); void busca(); };
  void Promise.all(monta).then(() => { if (!fim) muda(); }).catch(() => undefined);
  mostra(); m.on('moveend', busca); ouvintes.add(muda);
  return { refaz: () => void busca(), desliga: () => { fim = true; ouvintes.delete(muda); m.off('moveend', busca); } };
}
