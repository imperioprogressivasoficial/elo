import { useEffect, useRef } from 'react';
import type { Map as MlMap, Marker } from 'maplibre-gl';
import { desliza, lugarNoMapa, paraVan, van3d } from '@/mapa3d';
import type { Plan } from '@/rota';
import { useDark } from '@/tema';

type Ponto = { lat: number; lng: number; heading?: number | null };
type Props = { plan: Plan | null; van: Ponto | null; rostos: string };
/** Mapa do Início do motorista: as paradas de hoje em ordem e a van. Tocar nele abre a rota. */
export default function MapaMotorista(p: Props) { const dark = useDark(); return <Dentro key={dark ? 'e' : 'c'} dark={dark} {...p} />; }

function Dentro({ plan, van, rostos, dark }: Props & { dark: boolean }) {
  const box = useRef<HTMLDivElement>(null), map = useRef<MlMap | null>(null), lib = useRef<typeof import('maplibre-gl') | null>(null);
  const car = useRef<Marker | null>(null), pins = useRef<Marker[]>([]), pronto = useRef(false), vista = useRef('');
  const agora = useRef({ plan, van, rostos }); agora.current = { plan, van, rostos };

  const pinta = () => {
    const m = map.current, ml = lib.current; if (!m || !ml || !pronto.current) return;
    const { plan: pl, van: v, rostos: r } = agora.current, stops = pl?.stops ?? [], coords = (pl?.route?.coords ?? []).map(([y, x]) => [x, y] as [number, number]);
    (m.getSource('rota') as unknown as { setData: (d: unknown) => void })?.setData({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: coords } });
    const chave = `${stops.map(s => `${s.key}${s.lat}${s.lng}`).join()}|${coords.length}`, onde = v ?? pl?.start ?? null;
    if (chave !== vista.current) {
      pins.current.forEach(x => x.remove());
      pins.current = stops.map((s, i) => { const el = document.createElement('div'); el.innerHTML = lugarNoMapa(s.kind, stops.length > 1 ? `<b>${i + 1}</b>` : ''); return new ml.Marker({ element: el }).setLngLat([s.lng, s.lat]).addTo(m); });
    }
    if (onde) {
      if (!car.current) { const el = document.createElement('div'); el.className = 'm3-carro'; car.current = new ml.Marker({ element: el }).setLngLat([onde.lng, onde.lat]).addTo(m); }
      const el = car.current.getElement(); if (el.dataset.r !== r + '.') { el.dataset.r = r + '.'; el.innerHTML = van3d + r; }
      desliza(car.current, [onde.lng, onde.lat], v?.heading ?? NaN);
    }
    // Enquadra as paradas e a van. Reenquadra quando a rota muda ou a van sai da parte visível.
    const q = onde && m.project([onde.lng, onde.lat]), c = m.getContainer(), fora = !!q && (q.x < 30 || q.y < 70 || q.x > c.clientWidth - 30 || q.y > c.clientHeight - 60);
    if (chave !== vista.current || fora) {
      const primeira = !vista.current; vista.current = chave;
      const todos: [number, number][] = [...stops.map(s => [s.lng, s.lat] as [number, number]), ...coords, ...(onde ? [[onde.lng, onde.lat] as [number, number]] : [])];
      if (todos.length) { const b = new ml.LngLatBounds(); todos.forEach(x => b.extend(x)); m.fitBounds(b, { padding: { top: Math.min(104, c.clientHeight * .3), bottom: Math.min(74, c.clientHeight * .2), left: 48, right: 48 }, maxZoom: 15.4, duration: primeira ? 0 : 900 }); }
    }
  };
  useEffect(() => {
    let morto = false;
    (async () => {
      const [ml, worker] = await Promise.all([import('maplibre-gl'), import('maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'), import('maplibre-gl/dist/maplibre-gl.css')]);
      if (morto || !box.current) return;
      ml.setWorkerUrl(worker.default); lib.current = ml; const v = agora.current.van;
      const m = new ml.Map({ container: box.current, style: `https://tiles.openfreemap.org/styles/${dark ? 'dark' : 'positron'}`, center: v ? [v.lng, v.lat] : [-38.5014, -12.9714], zoom: v ? 14.5 : 11.5, attributionControl: false, interactive: false });
      m.addControl(new ml.AttributionControl({ compact: true }), 'bottom-right'); map.current = m;
      m.once('load', () => {
        m.addSource('rota', { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [] } } as never });
        const layout = { 'line-cap': 'round', 'line-join': 'round' } as const;
        m.addLayer({ id: 'rota-c', type: 'line', source: 'rota', layout, paint: { 'line-color': dark ? '#06302b' : '#ffffff', 'line-width': 9 } });
        m.addLayer({ id: 'rota', type: 'line', source: 'rota', layout, paint: { 'line-color': '#12b5a2', 'line-width': 5 } });
        pronto.current = true; m.resize(); pinta();
        m.getContainer().querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show');
      });
    })().catch(() => undefined);
    return () => { morto = true; pronto.current = false; if (car.current) paraVan(car.current); car.current = null; pins.current = []; vista.current = ''; map.current?.remove(); map.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(pinta, [plan, van?.lat, van?.lng, rostos]); // eslint-disable-line react-hooks/exhaustive-deps
  return <div ref={box} className="dv-mapa-m" />;
}
