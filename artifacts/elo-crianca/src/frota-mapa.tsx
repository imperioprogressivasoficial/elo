import { useEffect, useRef } from 'react';
import type { Map as MlMap, Marker } from 'maplibre-gl';
import { isDark } from '@/trajeto';
import { useDark } from '@/tema';

export type FleetVan = { id: number; driverName: string; plate: string | null; live: boolean; lat: number | null; lng: number | null; onboard: number };
const esc = (v: string) => v.replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] as string));

/** Todos os veículos em rota no mesmo mapa. O marcador mostra quantas crianças estão a bordo. */
type Props = { vans: FleetVan[]; selected: number | null; onSelect: (id: number | null) => void };
export function FleetMap(props: Props) { const dark = useDark(); return <Inner key={dark ? 'e' : 'c'} {...props} />; }
function Inner({ vans, selected, onSelect }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MlMap | null>(null);
  const lib = useRef<typeof import('maplibre-gl') | null>(null);
  const marks = useRef(new Map<number, { marker: Marker; el: HTMLButtonElement }>());
  const fitted = useRef('');
  const state = useRef({ vans, selected, onSelect });
  state.current = { vans, selected, onSelect };

  const draw = () => {
    const ml = lib.current, m = map.current; if (!ml || !m) return;
    const on = state.current.vans.filter(v => v.live && v.lat !== null && v.lng !== null);
    for (const [id, x] of marks.current) if (!on.some(v => v.id === id)) { x.marker.remove(); marks.current.delete(id); }
    for (const v of on) {
      let x = marks.current.get(v.id);
      if (!x) {
        const el = document.createElement('button'); el.type = 'button';
        el.onclick = e => { e.stopPropagation(); state.current.onSelect(v.id); };
        x = { el, marker: new ml.Marker({ element: el, anchor: 'bottom' }).setLngLat([v.lng!, v.lat!]).addTo(m) };
        marks.current.set(v.id, x);
      }
      x.marker.setLngLat([v.lng!, v.lat!]);
      x.el.classList.add('fl-pin'); x.el.classList.toggle('on', state.current.selected === v.id);
      x.el.setAttribute('aria-label', `${v.driverName}, ${v.onboard} a bordo`);
      x.el.innerHTML = `<b>${v.onboard}</b><span>${esc(v.driverName)}</span>`;
    }
    // Enquadra quando muda o conjunto de veículos em rota; depois respeita o que a pessoa moveu.
    const key = on.map(v => v.id).join(',');
    if (on.length && key !== fitted.current) {
      fitted.current = key;
      const bounds = new ml.LngLatBounds(); on.forEach(v => bounds.extend([v.lng!, v.lat!]));
      m.fitBounds(bounds, { padding: 90, maxZoom: 15, duration: 0 });
    }
  };

  useEffect(() => {
    let dead = false;
    (async () => {
      const [ml, worker] = await Promise.all([import('maplibre-gl'), import('maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'), import('maplibre-gl/dist/maplibre-gl.css')]);
      if (dead || !box.current) return;
      ml.setWorkerUrl(worker.default); lib.current = ml;
      const m = new ml.Map({ container: box.current, style: `https://tiles.openfreemap.org/styles/${isDark() ? 'dark' : 'positron'}`, center: [-38.5014, -12.9714], zoom: 11.5, attributionControl: false, dragRotate: false, pitchWithRotate: false });
      m.addControl(new ml.AttributionControl({ compact: true }), 'bottom-right');
      m.addControl(new ml.NavigationControl({ showCompass: false }), 'top-right');
      m.on('click', () => state.current.onSelect(null));
      map.current = m; draw();
    })().catch(() => undefined);
    return () => { dead = true; marks.current.clear(); map.current?.remove(); map.current = null; };
  }, []);
  useEffect(draw, [vans, selected]);
  useEffect(() => { const v = vans.find(x => x.id === selected); if (v?.live && v.lat !== null && v.lng !== null) map.current?.easeTo({ center: [v.lng, v.lat], zoom: Math.max(map.current.getZoom(), 14.5) }); }, [selected]);
  return <div ref={box} className="fl-map" data-testid="fleet-map" />;
}
