import { useEffect, useRef } from 'react';
import type { Map as MlMap, Marker } from 'maplibre-gl';
import type { Veiculo } from '@/veiculo';
import { desliza, lugarNoMapa, paraVan, van3d } from '@/mapa3d';
import { fatia, mins, type Plan } from '@/rota-dados';
import { useDark } from '@/tema';
import { ligaCamadas } from '@/camadas';
import { ligaGiro } from '@/giro';
import { ligaRelevo } from '@/relevo';

type Ponto = { lat: number; lng: number; heading?: number | null };
type Props = { plan: Plan | null; van: Ponto | null; tipo?: Veiculo; cor?: string | null; rostos: string; foco: { key: string; n: number } | null; /** Quanto do mapa o painel cobre embaixo. */ fundo: number; /** Muda a cada toque em centralizar. */ centro: number; onMexeu: () => void };
/** Mapa do Início do motorista: as paradas de hoje em ordem, o tempo até a próxima e a van. Mexer nele abaixa o painel. */
export default function MapaMotorista(p: Props) { const dark = useDark(); return <Dentro key={dark ? 'e' : 'c'} dark={dark} {...p} />; }

/** O caminho até a próxima parada em destaque e o resto da rota mais claro. */
function trechos(c: [number, number][], prox?: { lat: number; lng: number }) {
  let k = c.length - 1;
  if (prox) { let menor = Infinity; c.forEach(([x, y], i) => { const d = (x - prox.lng) ** 2 + (y - prox.lat) ** 2; if (d < menor) { menor = d; k = i; } }); }
  const f = (coordinates: [number, number][], agora: number) => ({ type: 'Feature', properties: { agora }, geometry: { type: 'LineString', coordinates } });
  return { type: 'FeatureCollection', features: [c.slice(k), c.slice(0, k + 1)].map((x, i) => f(x, i)).filter(x => x.geometry.coordinates.length > 1) };
}

function Dentro({ plan, van, tipo, cor, rostos, dark, foco, fundo, centro, onMexeu }: Props & { dark: boolean }) {
  const camadas = useRef<ReturnType<typeof ligaCamadas> | null>(null), relevo = useRef<(() => void) | null>(null), box = useRef<HTMLDivElement>(null), map = useRef<MlMap | null>(null), lib = useRef<typeof import('maplibre-gl') | null>(null);
  const car = useRef<Marker | null>(null), pins = useRef<Marker[]>([]), pronto = useRef(false), vista = useRef(''), solto = useRef(false), base = useRef(-1);
  const agora = useRef({ plan, van, tipo, cor, rostos, fundo, onMexeu }); agora.current = { plan, van, tipo, cor, rostos, fundo, onMexeu };

  const pinta = () => {
    const m = map.current, ml = lib.current; if (!m || !ml || !pronto.current) return;
    const { plan: pl, van: v, tipo, cor, rostos: r, fundo: f } = agora.current, stops = pl?.stops ?? [], coords = (pl?.route?.coords ?? []).map(([y, x]) => [x, y] as [number, number]);
    (m.getSource('rota') as unknown as { setData: (d: unknown) => void })?.setData(trechos(coords, stops[0]));
    (m.getSource('lento') as unknown as { setData: (d: unknown) => void })?.setData({ type: 'FeatureCollection', features: (pl?.trafego?.trechos ?? []).map(t => ({ type: 'Feature', properties: { forte: t.forte ? 1 : 0 }, geometry: { type: 'LineString', coordinates: fatia(pl?.route?.coords ?? [], t.de, t.ate).map(([y, x]) => [x, y]) } })).filter(f => f.geometry.coordinates.length > 1) });
    const chave = `${stops.map(s => `${s.key}${s.lat}${s.lng}`).join()}|${coords.length}|${stops[0]?.seconds ?? ''}`, onde = v ?? null, achou = !!onde && !car.current;
    if (chave !== vista.current) {
      pins.current.forEach(x => x.remove());
      pins.current = stops.map((s, i) => { const el = document.createElement('div'); el.innerHTML = lugarNoMapa(s.kind, stops.length > 1 ? `<b>${i + 1}</b>` : '') + ((i === 0 || i === stops.length - 1) && s.seconds ? `<span class="dv-tempo">${mins(s.seconds)}</span>` : ''); el.classList.add('dv-pino'); if (i && i === stops.length - 1) el.classList.add('fim'); el.dataset.key = s.key; return new ml.Marker({ element: el }).setLngLat([s.lng, s.lat]).addTo(m); });
    }
    if (!onde && car.current) { paraVan(car.current); car.current.remove(); car.current = null; }
    if (onde) {
      if (!car.current) { const el = document.createElement('div'); el.className = 'm3-carro'; car.current = new ml.Marker({ element: el }).setLngLat([onde.lng, onde.lat]).addTo(m); }
      const el = car.current.getElement(); if (el.dataset.r !== r + tipo + cor) { el.dataset.r = r + tipo + cor; el.innerHTML = van3d(tipo, cor) + r; }
      desliza(car.current, [onde.lng, onde.lat], v?.heading ?? NaN);
    }
    // Enquadra as paradas e a van. Reenquadra quando a rota muda ou a van sai da parte visível.
    const q = onde && m.project([onde.lng, onde.lat]), c = m.getContainer(), meio = (74 + c.clientHeight - f) / 2, longeDoMeio = !!q && !stops.length && Math.hypot(q.x - c.clientWidth / 2, q.y - meio) > 46, fora = longeDoMeio || !!q && (q.x < 30 || q.y < 70 || q.x > c.clientWidth - 30 || q.y > c.clientHeight - f - 24);
    // Depois que o motorista mexe no mapa, ele fica como está até tocar em centralizar.
    if (achou || chave !== vista.current || ((fora || f !== base.current) && !solto.current)) {
      const primeira = !vista.current; vista.current = chave; base.current = f; if (solto.current && !primeira && !achou) return;
      // Com pouco mapa à vista, mostra a van e a próxima parada. Com o painel embaixo, a rota inteira.
      const perto = c.clientHeight - f - 128 < 210 && !!onde && stops.length > 0;
      // Já parado na primeira: o que interessa é o caminho até a próxima.
      const alvo = perto && stops.length > 1 && (stops[0].meters ?? 999) < 120 ? 1 : 0;
      const todos: [number, number][] = [...(perto ? stops.slice(alvo, alvo + 1) : stops).map(s => [s.lng, s.lat] as [number, number]), ...(perto ? [] : coords), ...(onde ? [[onde.lng, onde.lat] as [number, number]] : [])];
      // Sem paradas na tela, o mapa anda com a van, no meio da parte que o painel deixa à vista.
      if (onde && !stops.length) { m.easeTo({ center: [onde.lng, onde.lat], zoom: Math.max(15.6, achou ? 0 : m.getZoom()), offset: [0, meio + 14 - c.clientHeight / 2], duration: primeira || achou ? 0 : 620 }); return; }
      // Janela pequena demais para enquadrar: centra entre a van e a parada, sem afastar até virar o mundo.
      if (perto && onde) {
        const [a, z] = [m.project([onde.lng, onde.lat]), m.project([stops[alvo].lng, stops[alvo].lat])], topo = 96, vista = Math.max(60, c.clientHeight - f - topo), escala = 2 ** m.getZoom();
        const zoom = Math.min(15.2, Math.max(12.6, m.getZoom() + Math.log2(Math.min((c.clientWidth - 180) / Math.max(1, Math.abs(a.x - z.x)), Math.max(30, vista - 96) / Math.max(1, Math.abs(a.y - z.y))))));
        if (escala) m.easeTo({ center: [(onde.lng + stops[alvo].lng) / 2, (onde.lat + stops[alvo].lat) / 2], zoom, offset: [-22, topo + vista / 2 + 14 - c.clientHeight / 2], duration: primeira ? 0 : 620 });
      } else if (todos.length) { const b = new ml.LngLatBounds(); todos.forEach(x => b.extend(x)); m.fitBounds(b, { padding: { top: Math.min(perto ? 142 : 150, c.clientHeight * .24), bottom: Math.min(f + (perto ? 24 : 40), c.clientHeight * .74), left: 52, right: 84 }, maxZoom: 15.4, duration: primeira ? 0 : 620 }); }
    }
  };
  useEffect(() => {
    let morto = false;
    (async () => {
      const [ml, worker] = await Promise.all([import('maplibre-gl'), import('maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'), import('maplibre-gl/dist/maplibre-gl.css')]);
      if (morto || !box.current) return;
      ml.setWorkerUrl(worker.default); lib.current = ml; const v = agora.current.van;
      const m = new ml.Map({ container: box.current, style: `https://tiles.openfreemap.org/styles/${dark ? 'dark' : 'positron'}`, center: v ? [v.lng, v.lat] : [-38.5014, -12.9714], zoom: v ? 14.5 : 11.5, attributionControl: false, dragRotate: false, pitchWithRotate: false, touchPitch: false });
      ligaGiro(m, 'motorista', { fundo: () => agora.current.fundo, vans: () => (car.current ? [car.current] : []), aoGirar: () => { solto.current = true; } });
      const mexe = (e: { originalEvent?: unknown }) => { if (e.originalEvent) { solto.current = true; agora.current.onMexeu(); } }; m.on('dragstart', mexe); m.on('zoomstart', mexe); m.on('click', () => agora.current.onMexeu());
      m.addControl(new ml.AttributionControl({ compact: true }), 'bottom-left'); map.current = m;
      m.once('load', () => {
        m.addSource('rota', { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [] } } as never });
        const layout = { 'line-cap': 'round', 'line-join': 'round' } as const;
        m.addLayer({ id: 'rota-c', type: 'line', source: 'rota', layout, paint: { 'line-color': dark ? '#06302b' : '#ffffff', 'line-width': 9 } });
        m.addLayer({ id: 'rota', type: 'line', source: 'rota', layout, paint: { 'line-color': ['case', ['==', ['get', 'agora'], 1], '#0f9f8f', dark ? '#2b6f68' : '#8fd3ca'], 'line-width': ['case', ['==', ['get', 'agora'], 1], 6, 5] } });
        m.addSource('lento', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } as never });
        m.addLayer({ id: 'lento', type: 'line', source: 'lento', layout, paint: { 'line-color': ['case', ['==', ['get', 'forte'], 1], '#d6144f', '#ff4f86'], 'line-width': 6.5 } });
        relevo.current = ligaRelevo(m, { antes: 'rota-c', escuro: dark, graus: 46 });
        pronto.current = true; m.resize(); pinta(); camadas.current = ligaCamadas(m, () => (agora.current.plan?.route?.coords ?? []).map(([y, x]) => [x, y]));
        m.getContainer().querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show');
      });
    })().catch(() => undefined);
    return () => { morto = true; camadas.current?.desliga(); relevo.current?.(); pronto.current = false; if (car.current) paraVan(car.current); car.current = null; pins.current = []; vista.current = ''; map.current?.remove(); map.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(pinta, [plan, van?.lat, van?.lng, rostos, fundo]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { camadas.current?.refaz(); }, [plan?.route?.coords.length]);
  // Parada escolhida na lista: o mapa vai até ela e fica lá até centralizar.
  useEffect(() => {
    const s = foco && plan?.stops.find(x => x.key === foco.key), m = map.current; if (!s || !m || !pronto.current) return;
    solto.current = true; pins.current.forEach(x => x.getElement().classList.toggle('on', x.getElement().dataset.key === s.key));
    const id = setTimeout(() => { const h = m.getContainer().clientHeight; m.easeTo({ center: [s.lng, s.lat], zoom: 15.8, offset: [0, (90 + h - agora.current.fundo) / 2 - h / 2 + 20], duration: 700 }); }, 60);
    return () => clearTimeout(id);
  }, [foco]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (centro) { pins.current.forEach(x => x.getElement().classList.remove('on')); solto.current = false; base.current = -1; map.current?.setBearing(0); pinta(); } }, [centro]); // eslint-disable-line react-hooks/exhaustive-deps
  return <div ref={box} className="dv-mapa-m" />;
}
