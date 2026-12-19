import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'wouter';
import { ChevronDown, ChevronUp, LocateFixed, Navigation } from 'lucide-react';
import { IconBand, ReadIcon, readSentence } from '@/components/icons';
import { getListChildrenQueryKey, useListChildren } from '@workspace/api-client-react';
import { Badge, Button, Card, Field, Logo } from '@/components/elo-ui';

export type Van = { code: string; driverName: string; driverPhotoUrl?: string | null; lat: number | null; lng: number | null; heading: number | null; speed: number | null; locationAt: string | null; trail?: [number, number][] };
export type Routine = { id: number; title: string; description: string; date: string; time: string; category: string };
export type Kid = { id: number; name: string; preferredName?: string | null; photoUrl?: string | null };
export type Place = { lat: number; lng: number; label: string };
export type Places = { home: Place | null; school: Place | null };
export type TripRoute = { kind: 'plan' | 'live'; to: 'home' | 'school'; pickup?: boolean; coords: [number, number][]; distance: number };
type MapState = { van: Van | null; kid?: Kid; places?: Places; route?: TripRoute | null };

const GOOGLE_KEY = (import.meta.env.VITE_GOOGLE_MAPS_KEY as string | undefined) || '';
const MAP_STYLE = 'https://tiles.openfreemap.org/styles/positron';
const MAP_STYLE_DARK = 'https://tiles.openfreemap.org/styles/dark';
/** O app segue a aparência do celular (claro ou escuro), como o Uber. */
export const isDark = () => typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
const ink = () => (isDark() ? { casing: '#0d0e10', plan: '#f2f4f5', bg: '#16181b', water: '#0f2a33' } : { casing: '#ffffff', plan: '#0b1f1e', bg: '#eef1f3', water: '#cfe2ea' });
const SALVADOR: [number, number] = [-38.5014, -12.9714];

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api${path}`, { credentials: 'include', headers: { 'Content-Type': 'application/json' }, ...init });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error((data as { error?: string }).error || 'Não foi possível concluir');
  return data as T;
}

export function ago(iso: string | null, nowMs: number) {
  if (!iso) return null;
  const seconds = Math.max(0, Math.round((nowMs - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return `${seconds} s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min`;
  return `${Math.floor(seconds / 3600)} h`;
}

const esc = (value: string) => value.replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] as string));
export const photoSrc = (path?: string | null) => (path ? (path.startsWith('/objects/') ? `/api/storage${path}` : path) : '');
export const kidName = (kid?: Kid) => kid?.preferredName || kid?.name || '';
export const bahiaToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bahia' }).format(new Date());

/** Marcador com o rostinho da criança e um selo de van. */
export function faceHtml(kid?: Kid) {
  const name = kidName(kid);
  const src = photoSrc(kid?.photoUrl);
  const inner = src ? `<img src="${esc(src)}" alt="">` : `<span>${esc(name.slice(0, 1).toUpperCase() || '•')}</span>`;
  return `<div class="face"><i></i><div class="ph">${inner}</div><b><svg viewBox="0 0 32 32" width="13" height="13"><rect x="3" y="8" width="26" height="15" rx="4" fill="#fff"/><rect x="6" y="11" width="6" height="5" rx="1.2" fill="#0b1f1e"/><rect x="14" y="11" width="6" height="5" rx="1.2" fill="#0b1f1e"/><rect x="22" y="11" width="5" height="5" rx="1.2" fill="#0b1f1e"/></svg></b></div>`;
}

export function Face({ kid, size = 52 }: { kid?: Kid; size?: number }) {
  const src = photoSrc(kid?.photoUrl);
  return <span className="face-avatar" style={{ width: size, height: size, fontSize: size * 0.4 }}>{src ? <img src={src} alt="" /> : kidName(kid).slice(0, 1).toUpperCase()}</span>;
}

/** Van e embarques de hoje de uma criança, atualizados a cada 4 s. */
export function useChildVan(childId: number | null) {
  const [van, setVan] = useState<Van | null | undefined>(undefined);
  const [events, setEvents] = useState<Routine[]>([]);
  const [places, setPlaces] = useState<Places>({ home: null, school: null });
  const [route, setRoute] = useState<TripRoute | null>(null);
  const load = useCallback(async () => {
    if (!childId) return;
    try {
      const [v, r] = await Promise.all([api<{ van: Van | null; places?: Places; route?: TripRoute | null }>(`/children/${childId}/van`), api<Routine[]>(`/children/${childId}/routines`)]);
      setVan(v.van);
      setPlaces(prev => (JSON.stringify(prev) === JSON.stringify(v.places ?? { home: null, school: null }) ? prev : v.places ?? { home: null, school: null }));
      setRoute(prev => (JSON.stringify(prev) === JSON.stringify(v.route ?? null) ? prev : v.route ?? null));
      const today = bahiaToday();
      setEvents(r.filter(item => item.date?.slice(0, 10) === today && item.category === 'transport').sort((a, b) => b.time.localeCompare(a.time)));
    } catch { /* mantém o último estado */ }
  }, [childId]);
  useEffect(() => { setVan(undefined); setEvents([]); setPlaces({ home: null, school: null }); setRoute(null); load(); const t = setInterval(load, 4000); return () => clearInterval(t); }, [load]);
  return { van, events, places, route, reload: load };
}

export function useNow(step = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), step); return () => clearInterval(t); }, [step]);
  return now;
}

export function tripStatus(van: Van | null | undefined, events: Routine[], kid: Kid | undefined, now: number) {
  const name = kidName(kid);
  const live = van?.locationAt ? now - new Date(van.locationAt).getTime() < 60_000 : false;
  const last = events[0];
  const onboard = !!last?.title.startsWith('Embarcou');
  const headline = last ? (onboard ? `${name} está a bordo` : `${readSentence(name, last.title)} às ${last.time}`) : live ? 'O transporte está a caminho' : van?.locationAt ? 'Sem sinal do transporte agora' : 'O transporte ainda não saiu';
  const kmh = van?.speed != null && van.speed > 0.5 ? Math.round(van.speed * 3.6) : 0;
  return { live, onboard, headline, kmh, last };
}

/* ------------------------------- Mapas ------------------------------- */
type MapApi = { update: (state: MapState) => void; recenter: () => void; resize: () => void; destroy: () => void };

const HOME_SVG = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5"/><path d="M5.5 9v11h13V9"/><path d="M10 20v-5h4v5"/></svg>';
const SCHOOL_SVG = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 9.5 12 4l10 5.5-10 5.5z"/><path d="M6 12v5c3 2.2 9 2.2 12 0v-5"/></svg>';
/** Alfinete de casa ou escola, no estilo dos pontos de partida e chegada dos apps de mobilidade. */
function pinHtml(kind: 'home' | 'school', active: boolean) {
  return `<div class="pin ${active ? 'pin-on' : ''}"><span>${kind === 'home' ? HOME_SVG : SCHOOL_SVG}</span><em>${kind === 'home' ? 'Casa' : 'Escola'}</em></div>`;
}
type Opts = { onDrag: () => void; inset: () => number; interactive: boolean };

let googleLoading: Promise<any> | null = null;
function loadGoogle(): Promise<any> {
  const w = window as any;
  if (w.google?.maps) return Promise.resolve(w.google);
  if (!googleLoading) {
    googleLoading = new Promise((resolve, reject) => {
      w.__eloMapsReady = () => resolve(w.google);
      const script = document.createElement('script');
      script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(GOOGLE_KEY)}&v=weekly&language=pt-BR&region=BR&callback=__eloMapsReady`;
      script.async = true;
      script.onerror = reject;
      document.head.appendChild(script);
    });
  }
  return googleLoading;
}

const GOOGLE_STYLE = [
  { featureType: 'poi', stylers: [{ visibility: 'off' }] },
  { featureType: 'transit', stylers: [{ visibility: 'off' }] },
  { elementType: 'geometry', stylers: [{ color: '#eef1f3' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#ffffff' }] },
  { featureType: 'water', stylers: [{ color: '#cfe3ea' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#6b7a85' }] },
];

/** Google Maps com camada de trânsito (usado quando há chave). */
function googleMap(el: HTMLElement, o: Opts): Promise<MapApi> {
  return loadGoogle().then(g => {
    const map = new g.maps.Map(el, { center: { lat: SALVADOR[1], lng: SALVADOR[0] }, zoom: 15, disableDefaultUI: true, gestureHandling: o.interactive ? 'greedy' : 'none', styles: GOOGLE_STYLE, clickableIcons: false, keyboardShortcuts: false });
    new g.maps.TrafficLayer().setMap(map);
    const casing = new g.maps.Polyline({ map, strokeColor: '#ffffff', strokeOpacity: 1, strokeWeight: 9, zIndex: 3 });
    const line = new g.maps.Polyline({ map, strokeColor: '#16a394', strokeOpacity: 1, strokeWeight: 5, zIndex: 4 });
    class Face extends g.maps.OverlayView {
      el = document.createElement('div');
      pos: any = null;
      constructor() { super(); this.el.className = 'face-marker'; }
      onAdd() { (this as any).getPanes().overlayMouseTarget.appendChild(this.el); }
      draw() { const p = this.pos && (this as any).getProjection()?.fromLatLngToDivPixel(this.pos); if (p) { this.el.style.left = `${p.x}px`; this.el.style.top = `${p.y}px`; } }
      onRemove() { this.el.remove(); }
    }
    const face: any = new Face();
    face.setMap(map);
    const pins = { home: new Face() as any, school: new Face() as any };
    for (const pin of Object.values(pins)) { pin.el.className = 'pin-marker'; pin.setMap(map); }
    const planCasing = new g.maps.Polyline({ map, strokeColor: '#ffffff', strokeOpacity: 1, strokeWeight: 9, zIndex: 1 });
    const planLine = new g.maps.Polyline({ map, strokeColor: ink().plan, strokeOpacity: 1, strokeWeight: 5, zIndex: 2 });
    let follow = true; let first = true; let last: any = null;
    map.addListener('dragstart', () => { follow = false; o.onDrag(); });
    const focus = () => { if (!last) return; map.panTo(last); map.panBy(0, o.inset() / 2); };
    return {
      update({ van, kid, places, route }) {
        for (const kind of ['home', 'school'] as const) {
          const place = places?.[kind];
          pins[kind].el.innerHTML = place ? pinHtml(kind, route?.to === kind) : '';
          pins[kind].pos = place ? new g.maps.LatLng(place.lat, place.lng) : null; pins[kind].draw();
        }
        const plan = (route?.coords ?? []).map(([lat, lng]) => ({ lat, lng }));
        planCasing.setPath(plan); planLine.setPath(plan);
        planLine.setOptions({ strokeOpacity: route?.kind === 'plan' ? 0.45 : 1 });
        const end = van?.trail?.at(-1);
        if (van && (end || (van.lat != null && van.lng != null))) {
          last = end ? new g.maps.LatLng(end[0], end[1]) : new g.maps.LatLng(van.lat, van.lng);
          face.el.innerHTML = faceHtml(kid); face.pos = last; face.draw();
        } else { last = null; face.el.innerHTML = ''; }
        const path = (van?.trail ?? []).map(([lat, lng]) => ({ lat, lng }));
        casing.setPath(path); line.setPath(path);
        if (first || follow) {
          const bounds = new g.maps.LatLngBounds();
          let n = 0;
          const add = (p: any) => { bounds.extend(p); n++; };
          if (last) add(last);
          plan.forEach(add);
          if (!last) for (const kind of ['home', 'school'] as const) { const place = places?.[kind]; if (place) add({ lat: place.lat, lng: place.lng }); }
          if (n > 1) map.fitBounds(bounds, { top: 90, bottom: o.inset() + 20, left: 50, right: 50 });
          else if (last) focus();
          first = false;
        }
      },
      recenter() { follow = true; map.setZoom(16); focus(); },
      resize() { focus(); },
      destroy() { face.setMap(null); line.setMap(null); casing.setMap(null); planLine.setMap(null); planCasing.setMap(null); pins.home.setMap(null); pins.school.setMap(null); },
    };
  });
}

type LL = [number, number];

/** Distância em metros entre dois pontos [lng, lat]. */
function meters(a: LL, b: LL) {
  const x = (b[0] - a[0]) * Math.cos(((a[1] + b[1]) / 2) * Math.PI / 180);
  return Math.hypot(x, b[1] - a[1]) * 111320;
}

/** Trecho da rota entre a posição atual do marcador e o fim do trajeto; null quando é melhor saltar. */
function pathAhead(coords: LL[], from: LL): { base: number; path: LL[] } | null {
  let base = -1; let best = Infinity;
  for (let i = Math.max(0, coords.length - 800); i < coords.length; i++) {
    const d = meters(coords[i], from);
    if (d < best) { best = d; base = i; }
  }
  if (base < 0 || best > 150 || base === coords.length - 1) return null;
  const path = [from, ...coords.slice(base + 1)];
  let total = 0;
  for (let i = 1; i < path.length; i++) total += meters(path[i - 1], path[i]);
  return total > 3000 ? null : { base, path };
}

/** Mapa vetorial OpenFreeMap (sem chave), desenhado com MapLibre. */
async function vectorMap(el: HTMLElement, o: Opts): Promise<MapApi> {
  const [ml, worker] = await Promise.all([import('maplibre-gl'), import('maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'), import('maplibre-gl/dist/maplibre-gl.css')]);
  ml.setWorkerUrl(worker.default);
  const c = ink();
  const map = new ml.Map({ container: el, style: isDark() ? MAP_STYLE_DARK : MAP_STYLE, center: SALVADOR, zoom: 14.6, attributionControl: false, dragRotate: false, pitchWithRotate: false, touchPitch: false, interactive: o.interactive, fadeDuration: 0 });
  map.touchZoomRotate?.disableRotation();
  map.addControl(new ml.AttributionControl({ compact: true }), 'bottom-right');
  // Créditos do mapa recolhidos no botão “i” (o MapLibre abre expandido em telas largas).
  const tuck = () => el.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show');
  map.once('idle', tuck); setTimeout(tuck, 1200); setTimeout(tuck, 3500);
  await new Promise<void>(resolve => (map.loaded() ? resolve() : map.once('load', () => resolve())));
  // Tons mais limpos, no estilo dos apps de mobilidade.
  for (const [id, prop, value] of [['background', 'background-color', c.bg], ['water', 'fill-color', c.water]] as const) {
    try { if (map.getLayer(id)) map.setPaintProperty(id, prop, value); } catch { /* estilo pode mudar */ }
  }
  const empty = { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [] } } as const;
  // Caminho que falta (escuro) e caminho já percorrido (verde-água), ambos pelas ruas.
  map.addSource('plan', { type: 'geojson', data: empty as never });
  map.addLayer({ id: 'plan-casing', type: 'line', source: 'plan', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': c.casing, 'line-width': 10 } });
  map.addLayer({ id: 'plan-line', type: 'line', source: 'plan', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': c.plan, 'line-width': 5 } });
  map.addSource('trail', { type: 'geojson', data: empty as never });
  map.addLayer({ id: 'trail-casing', type: 'line', source: 'trail', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': c.casing, 'line-width': 10 } });
  map.addLayer({ id: 'trail-line', type: 'line', source: 'trail', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#16a394', 'line-width': 5 } });
  const pinNodes = { home: document.createElement('div'), school: document.createElement('div') };
  const pins = { home: new ml.Marker({ element: pinNodes.home, anchor: 'bottom' }), school: new ml.Marker({ element: pinNodes.school, anchor: 'bottom' }) };
  const pinOn = { home: false, school: false };
  const node = document.createElement('div');
  node.className = 'face-ml';
  const marker = new ml.Marker({ element: node, anchor: 'center' });
  let added = false; let follow = true; let html = '';
  let cur: LL | null = null; let raf = 0;
  map.on('dragstart', (e: { originalEvent?: unknown }) => { if (e.originalEvent) { follow = false; o.onDrag(); } });
  const focus = (target: LL, duration = 1400) => {
    const ch = map.getContainer().clientHeight;
    if (ch < 80 || !Number.isFinite(target[0]) || !Number.isFinite(target[1])) return;
    map.easeTo({ center: target, padding: { top: Math.min(90, ch * 0.2), bottom: Math.min(o.inset(), Math.max(0, ch * 0.8 - 90)), left: 0, right: 0 }, duration, zoom: Math.max(map.getZoom(), 15.6) });
  };
  const draw = (coords: LL[]) => (map.getSource('trail') as { setData: (d: unknown) => void } | undefined)?.setData({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: coords } });
  // O rostinho anda pela própria rota (pelas ruas) e a linha cresce junto, sem atalhos em linha reta.
  const glide = (coords: LL[]) => {
    cancelAnimationFrame(raf);
    const target = coords[coords.length - 1];
    const ahead = cur ? pathAhead(coords, cur) : null;
    if (!ahead) { cur = target; marker.setLngLat(target); draw(coords); return; }
    const { base, path } = ahead;
    const lengths = [0];
    for (let i = 1; i < path.length; i++) lengths.push(lengths[i - 1] + meters(path[i - 1], path[i]));
    const total = lengths[lengths.length - 1];
    const start = performance.now(); const span = 3800;
    const step = (t: number) => {
      const goal = total * Math.min(1, (t - start) / span);
      let i = 1;
      while (i < path.length - 1 && lengths[i] < goal) i++;
      const seg = lengths[i] - lengths[i - 1];
      const f = seg > 0 ? Math.min(1, Math.max(0, (goal - lengths[i - 1]) / seg)) : 1;
      cur = [path[i - 1][0] + (path[i][0] - path[i - 1][0]) * f, path[i - 1][1] + (path[i][1] - path[i - 1][1]) * f];
      marker.setLngLat(cur);
      draw([...coords.slice(0, base + 1), ...path.slice(1, i), cur]);
      if (goal < total) raf = requestAnimationFrame(step); else draw(coords);
    };
    raf = requestAnimationFrame(step);
  };
  let route: TripRoute | null | undefined = null;
  let first = true;
  const frame = (pts: LL[], duration: number) => {
    if (pts.length < 2) { if (pts[0]) focus(pts[0], duration); return; }
    let w = Infinity, so = Infinity, e = -Infinity, n = -Infinity;
    for (const [x, y] of pts) { w = Math.min(w, x); e = Math.max(e, x); so = Math.min(so, y); n = Math.max(n, y); }
    const { clientWidth: cw, clientHeight: ch } = map.getContainer();
    if (cw < 80 || ch < 80) return;
    // Margens que cabem no mapa: em telas pequenas o painel não pode “esmagar” o enquadramento.
    const top = Math.min(100, ch * 0.2); const bottom = Math.min(o.inset() + 30, Math.max(0, ch - top - 60)); const side = Math.min(72, cw * 0.16);
    if (ch - top - bottom < 160) { focus(pts[0], duration); return; }
    try { map.fitBounds([[w, so], [e, n]], { padding: { top, bottom, left: side, right: side }, maxZoom: 16.4, duration }); } catch { focus([(w + e) / 2, (so + n) / 2], duration); }
  };
  const view = (duration: number) => {
    const ahead: LL[] = (route?.kind === 'live' ? route.coords : []).map(([lat, lng]) => [lng, lat]);
    if (cur && ahead.length) return frame([cur, ...ahead], duration);
    if (cur) return focus(cur, duration);
    const pts: LL[] = (route?.coords ?? []).map(([lat, lng]) => [lng, lat]);
    for (const kind of ['home', 'school'] as const) if (pinOn[kind]) { const p = pins[kind].getLngLat(); pts.push([p.lng, p.lat]); }
    frame(pts, duration);
  };
  return {
    update({ van, kid, places, route: next }) {
      route = next;
      for (const kind of ['home', 'school'] as const) {
        const place = places?.[kind];
        if (place) {
          pinNodes[kind].innerHTML = pinHtml(kind, next?.to === kind && next.kind === 'live');
          pins[kind].setLngLat([place.lng, place.lat]);
          if (!pinOn[kind]) { pins[kind].addTo(map); pinOn[kind] = true; }
        } else if (pinOn[kind]) { pins[kind].remove(); pinOn[kind] = false; }
      }
      (map.getSource('plan') as { setData: (d: unknown) => void } | undefined)?.setData({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: (next?.coords ?? []).map(([lat, lng]) => [lng, lat]) } });
      map.setPaintProperty('plan-line', 'line-opacity', next?.kind === 'plan' ? 0.35 : 1);
      map.setPaintProperty('plan-casing', 'line-opacity', next?.kind === 'plan' ? 0.6 : 1);
      const coords: LL[] = (van?.trail ?? []).map(([lat, lng]) => [lng, lat]);
      if (!coords.length && van?.lat != null && van.lng != null) coords.push([van.lng, van.lat]);
      if (!coords.length) { if (first) { view(0); first = false; } else if (follow) view(1200); return; }
      const end = coords[coords.length - 1];
      const face = faceHtml(kid);
      if (face !== html) { node.innerHTML = face; html = face; }
      if (!added) { draw(coords); marker.setLngLat(end).addTo(map); added = true; cur = end; view(0); first = false; return; }
      if (cur && meters(cur, end) > 0.5) glide(coords); else draw(coords);
      if (follow) {
        const ahead: LL[] = (next?.kind === 'live' ? next.coords : []).map(([lat, lng]) => [lng, lat]);
        if (ahead.length) frame([end, ...ahead], 3600); else focus(end, 3600);
      }
    },
    recenter() { follow = true; view(900); },
    resize() { map.resize(); if (follow) view(600); },
    destroy() { cancelAnimationFrame(raf); map.remove(); },
  };
}
export function LiveMap({ van, kid, places, route, inset = 0, interactive = true, onAway, controls }: { van: Van | null; kid?: Kid; places?: Places; route?: TripRoute | null; inset?: number; interactive?: boolean; onAway?: (away: boolean) => void; controls?: React.MutableRefObject<{ recenter: () => void } | null> }) {
  const box = useRef<HTMLDivElement>(null);
  const handle = useRef<MapApi | null>(null);
  const latest = useRef({ van, kid, places, route, inset });
  latest.current = { van, kid, places, route, inset };
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!box.current) return;
    let cancelled = false;
    const el = box.current;
    const opts: Opts = { onDrag: () => onAway?.(true), inset: () => latest.current.inset, interactive };
    const done = (m: MapApi) => { if (cancelled) { m.destroy(); return; } handle.current = m; setReady(true); m.update(latest.current); };
    const fallback = () => vectorMap(el, opts).then(done).catch(() => undefined);
    if (GOOGLE_KEY) googleMap(el, opts).then(done).catch(fallback); else fallback();
    return () => { cancelled = true; handle.current?.destroy(); handle.current = null; };
  }, [interactive]);

  useEffect(() => { handle.current?.update({ van, kid, places, route }); }, [van, kid, places, route, ready]);
  useEffect(() => { handle.current?.resize(); }, [inset]);
  useEffect(() => {
    const r = () => handle.current?.resize();
    window.addEventListener('resize', r);
    return () => window.removeEventListener('resize', r);
  }, []);
  if (controls) controls.current = { recenter: () => { handle.current?.recenter(); onAway?.(false); } };

  return <div className="map-bg absolute inset-0" data-testid="map-van"><div ref={box} className="h-full w-full" /></div>;
}

/* ------------------------------ Trajeto ------------------------------ */
export const kmText = (m: number) => (m < 1000 ? `${Math.max(50, Math.round(m / 50) * 50)} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`);

/** Distância que falta, pela rota, até casa ou escola. */
export function routeLabel(route: TripRoute | null | undefined, name: string) {
  if (!route || route.kind !== 'live') return '';
  const place = route.to === 'school' ? 'a escola' : 'casa';
  return route.pickup ? `${kmText(route.distance)} até buscar ${name || 'a criança'}` : `${kmText(route.distance)} até ${place}`;
}

type Hit = { label: string; full: string; lat: number; lng: number };

/** Casa e escola da criança: aparecem no mapa e definem o caminho do transporte. */
function PlacesEditor({ childId, places, onSaved }: { childId: number; places: Places; onSaved: () => void }) {
  const [editing, setEditing] = useState<'home' | 'school' | null>(null);
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<Hit[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  useEffect(() => {
    if (!editing || q.trim().length < 4) { setHits([]); return; }
    const t = setTimeout(async () => {
      try { setHits(await api<Hit[]>(`/geocode?q=${encodeURIComponent(q.trim())}`)); setMsg(''); } catch (e) { setMsg((e as Error).message); }
    }, 450);
    return () => clearTimeout(t);
  }, [q, editing]);
  const save = async (kind: 'home' | 'school', lat: number, lng: number, label: string) => {
    setBusy(true); setMsg('');
    try { await api(`/children/${childId}/places`, { method: 'PUT', body: JSON.stringify({ kind, lat, lng, label }) }); setEditing(null); setQ(''); setHits([]); onSaved(); }
    catch (e) { setMsg((e as Error).message); }
    finally { setBusy(false); }
  };
  const here = () => {
    if (!navigator.geolocation) { setMsg('Este aparelho não tem localização'); return; }
    setBusy(true);
    navigator.geolocation.getCurrentPosition(p => save('home', p.coords.latitude, p.coords.longitude, 'Minha casa'), () => { setBusy(false); setMsg('Permita o acesso à localização'); }, { enableHighAccuracy: true, timeout: 15000 });
  };
  const row = (kind: 'home' | 'school') => {
    const place = places[kind];
    return <div className="flex items-center gap-3 py-2.5">
      <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${kind === 'home' ? 'bg-[#0b1f1e] dark:bg-[#3a3a3c]' : 'bg-[#16a394]'}`} dangerouslySetInnerHTML={{ __html: kind === 'home' ? HOME_SVG : SCHOOL_SVG }} />
      <div className="min-w-0 flex-1"><p className="text-[15px] font-semibold">{kind === 'home' ? 'Casa' : 'Escola'}</p><p className="truncate text-[13px] text-muted-foreground">{place ? place.label : 'Toque em definir para mostrar no mapa'}</p></div>
      <button onClick={() => { setEditing(editing === kind ? null : kind); setQ(''); setHits([]); setMsg(''); }} className="shrink-0 rounded-full bg-foreground/[.07] px-3.5 py-2 text-[13px] font-semibold" data-testid={`button-place-${kind}`}>{editing === kind ? 'Fechar' : place ? 'Alterar' : 'Definir'}</button>
    </div>;
  };
  return <div className="divide-y divide-foreground/10" data-testid="places-editor">
    {row('home')}
    {editing === 'home' && search()}
    {row('school')}
    {editing === 'school' && search()}
    {msg && <p className="pt-2 text-[13px] text-destructive">{msg}</p>}
  </div>;
  function search() {
    return <div className="space-y-2 pb-3 pt-1">
      <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder={editing === 'home' ? 'Rua e número, bairro' : 'Nome ou endereço da escola'} className="w-full rounded-2xl bg-foreground/[.06] px-4 py-3 text-[15px] outline-none focus:ring-2 focus:ring-primary/40" data-testid="input-place-search" />
      {editing === 'home' && <button onClick={here} disabled={busy} className="flex w-full items-center gap-2 rounded-2xl px-1 py-2 text-left text-[14px] font-semibold text-[#0f7f72] disabled:opacity-40"><LocateFixed size={16} />Usar minha localização atual</button>}
      {hits.map(hit => <button key={`${hit.lat},${hit.lng}`} onClick={() => save(editing!, hit.lat, hit.lng, hit.label)} disabled={busy} className="block w-full rounded-2xl px-1 py-2 text-left disabled:opacity-40" data-testid="button-place-hit"><span className="block text-[14px] font-semibold">{hit.label}</span><span className="block truncate text-[12px] text-muted-foreground">{hit.full}</span></button>)}
    </div>;
  }
}
/**
 * Rota do motorista, como no Uber: de onde a criança embarcou, onde o transporte está agora e
 * para onde vai, com a distância que falta pelas ruas. O mesmo caminho aparece desenhado no mapa.
 */
function DriverRoute({ van, events, places, route, live, kmh, now }: { van: Van; events: Routine[]; places: Places; route: TripRoute | null; live: boolean; kmh: number; now: number }) {
  const boarded = events.find(item => item.title.startsWith('Embarcou'));
  const dest = route?.to ? places[route.to] : null;
  const destName = route?.to === 'home' ? 'Casa' : route?.to === 'school' ? 'Escola' : '';
  if (!live && !boarded && !dest) return null;
  const from = boarded ? (boarded.description || 'Embarque').replace(/^Pulseira lida (em |na |no )?/i, '') : null;
  const stops: { key: string; dot: 'done' | 'now' | 'next'; title: string; text: string; side: string }[] = [];
  if (boarded) stops.push({ key: 'from', dot: 'done', title: 'Embarque', text: from ? from.charAt(0).toUpperCase() + from.slice(1) : 'Pulseira lida', side: boarded.time });
  if (live) stops.push({ key: 'now', dot: 'now', title: 'Agora', text: kmh ? `Em movimento · ${kmh} km/h` : 'Parado agora', side: van.locationAt ? `há ${ago(van.locationAt, now)}` : '' });
  if (dest && route) stops.push({ key: 'to', dot: 'next', title: destName, text: dest.label, side: route.kind === 'live' ? `faltam ${kmText(route.distance)}` : kmText(route.distance) });
  return <div className="mt-4 rounded-[20px] bg-foreground/[.045] px-4 py-3.5" data-testid="card-driver-route">
    <p className="mb-2.5 flex items-center justify-between text-[14px] font-semibold"><span>Rota do motorista</span>{route?.kind === 'live' && <span className="text-[12px] font-semibold text-muted-foreground">pelas ruas, ao vivo</span>}</p>
    <ol>{stops.map((stop, i) => <li key={stop.key} className="relative flex gap-3 pb-3 last:pb-0">
      {i < stops.length - 1 && <span className={`absolute left-[6px] top-[18px] h-[calc(100%-14px)] w-[2px] ${stop.dot === 'done' ? 'bg-[#16a394]' : 'route-dash'}`} />}
      <span className={`mt-[3px] h-[14px] w-[14px] shrink-0 rounded-full ${stop.dot === 'done' ? 'bg-[#16a394]' : stop.dot === 'now' ? 'route-now' : 'border-[3px] border-foreground bg-card'}`} />
      <div className="min-w-0 flex-1"><p className="flex items-baseline justify-between gap-3"><span className="text-[15px] font-semibold">{stop.title}</span><span className="shrink-0 text-[13px] font-semibold tabular-nums text-muted-foreground">{stop.side}</span></p><p className="truncate text-[13px] text-muted-foreground">{stop.text}</p></div>
    </li>)}</ol>
  </div>;
}

function Timeline({ events }: { events: Routine[] }) {
  if (!events.length) return <p className="text-[15px] text-muted-foreground">Nenhuma leitura da pulseira hoje.</p>;
  return <ol className="space-y-0">{events.map((item, i) => {
    return <li key={item.id} className="relative flex gap-3.5 pb-4 last:pb-0">
      {i < events.length - 1 && <span className="absolute left-[15px] top-9 h-[calc(100%-30px)] w-px bg-foreground/12" />}
      <ReadIcon title={item.title} size={31} />
      <div className="min-w-0 flex-1"><p className="flex items-baseline justify-between gap-3 text-[15px] font-semibold"><span>{item.title}</span><span className="tabular-nums text-[15px] font-semibold text-foreground/70">{item.time}</span></p><p className="truncate text-[13px] text-muted-foreground">{item.description}</p></div>
    </li>;
  })}</ol>;
}

export function TrajetoView() {
  const { data: kids } = useListChildren({ query: { queryKey: getListChildrenQueryKey() } });
  const [childId, setChildId] = useState<number | null>(null);
  useEffect(() => {
    if (!kids?.length || childId !== null) return;
    const saved = Number(sessionStorage.getItem('elo.kid'));
    setChildId(kids.some(item => item.id === saved) ? saved : kids[0].id);
  }, [kids, childId]);
  useEffect(() => { if (childId) sessionStorage.setItem('elo.kid', String(childId)); }, [childId]);
  const { van, events, places, route, reload } = useChildVan(childId);
  const now = useNow();
  const [open, setOpen] = useState(false);
  const [away, setAway] = useState(false);
  const sheet = useRef<HTMLDivElement>(null);
  const [inset, setInset] = useState(320);
  useEffect(() => {
    if (!sheet.current) return;
    const ro = new ResizeObserver(() => setInset((sheet.current?.offsetHeight ?? 320) + 8));
    ro.observe(sheet.current);
    return () => ro.disconnect();
  }, []);

  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [driver, setDriver] = useState('');
  const [created, setCreated] = useState<Van | null>(null);
  const link = async () => {
    setError('');
    try { await api(`/children/${childId}/van`, { method: 'PUT', body: JSON.stringify({ code }) }); setCode(''); reload(); } catch (e) { setError((e as Error).message); }
  };
  const createVan = async () => {
    setError('');
    try { setCreated(await api<Van>('/vans', { method: 'POST', body: JSON.stringify({ driverName: driver }) })); } catch (e) { setError((e as Error).message); }
  };

  const kid = kids?.find(item => item.id === childId) as Kid | undefined;
  const name = kidName(kid);
  const { live, headline, kmh } = tripStatus(van, events, kid, now);
  const where = van?.lat != null && van?.lng != null ? `${van.lat},${van.lng}` : '';
  const controls = useRef<{ recenter: () => void } | null>(null);
  const recenter = () => { controls.current?.recenter(); setAway(false); };

  return <div className="map-bg fixed inset-0 overflow-hidden">
    <LiveMap van={van ?? null} kid={kid} places={places} route={route} inset={inset} onAway={setAway} controls={controls} />

    <div className="pointer-events-none absolute inset-x-0 top-0 z-20 px-4 pt-[max(14px,env(safe-area-inset-top))]">
      <div className="pointer-events-auto flex items-center gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
        <Link href="/" className="glass grid h-11 w-11 shrink-0 place-items-center rounded-full" aria-label="Voltar ao início" data-testid="link-trajeto-home"><svg viewBox="0 0 64 34" width="26" height="14" fill="none"><circle cx="16" cy="17" r="13" stroke="#0b1f1e" strokeWidth="5"/><circle cx="48" cy="17" r="13" stroke="#0b1f1e" strokeWidth="5"/></svg></Link>
        {kids?.map(item => { const active = item.id === childId; return <button key={item.id} onClick={() => setChildId(item.id)} className={`glass flex h-11 shrink-0 items-center gap-2 rounded-full pl-1.5 pr-4 text-[15px] font-semibold transition ${active ? '!bg-foreground text-background' : 'text-foreground'}`} data-testid={`button-child-${item.id}`}><Face kid={item as Kid} size={32} />{item.preferredName || item.name}</button>; })}
      </div>
    </div>

    {away && (van || places.home || places.school) && <button onClick={recenter} className="glass absolute right-4 z-20 grid h-12 w-12 place-items-center rounded-full" style={{ bottom: inset + 14 }} aria-label="Centralizar no transporte" data-testid="button-recenter"><LocateFixed size={20} /></button>}

    <div ref={sheet} className="sheet absolute inset-x-0 bottom-0 z-30 mx-auto max-w-[640px] rounded-t-[30px] px-5 pt-2.5 pb-[calc(env(safe-area-inset-bottom)+104px)]" data-testid="sheet-van">
      <button onClick={() => setOpen(v => !v)} className="mx-auto mb-3 block h-[5px] w-10 rounded-full bg-foreground/20" aria-label={open ? 'Recolher' : 'Expandir'} />

      {van === undefined && childId !== null && <div className="space-y-3 py-2"><div className="skeleton h-6 w-2/3 rounded-lg" /><div className="skeleton h-4 w-1/2 rounded-lg" /></div>}
      {kids && kids.length === 0 && <div className="py-2"><p className="text-[22px] font-bold tracking-[-.02em]">Adicione seu filho</p><p className="mt-1 text-[15px] text-muted-foreground">Crie o perfil da criança para acompanhar a van.</p><Link href="/criancas" className="mt-4 block rounded-2xl bg-foreground py-4 text-center text-[16px] font-semibold text-background" data-testid="link-trajeto-add-child">Adicionar criança</Link></div>}

      {van === null && <div className="max-h-[52dvh] space-y-5 overflow-y-auto py-1">
        <div><p className="text-[22px] font-bold tracking-[-.02em]">Conectar {name ? `${name} ` : ''}ao transporte</p><p className="mt-1 text-[15px] text-muted-foreground">Digite o código de 6 letras que a empresa de transporte enviou.</p></div>
        <div className="flex gap-2"><input value={code} onChange={e => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} maxLength={6} placeholder="K7M2QX" className="min-w-0 flex-1 rounded-2xl bg-foreground/[.06] px-4 py-3.5 text-center text-[20px] font-bold tracking-[.3em] outline-none placeholder:text-foreground/25 focus:ring-2 focus:ring-primary/40" data-testid="input-van-code" /><button onClick={link} disabled={code.length !== 6} className="rounded-2xl bg-foreground px-5 text-[16px] font-semibold text-background disabled:opacity-30" data-testid="button-link-van">Conectar</button></div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        {childId !== null && <div className="rounded-2xl bg-foreground/[.04] px-4 pt-2"><p className="pt-1 text-[14px] font-semibold">Casa e escola</p><PlacesEditor childId={childId} places={places} onSaved={reload} /></div>}
        <details className="rounded-2xl bg-foreground/[.04] p-4"><summary className="cursor-pointer text-[15px] font-semibold">Sou da empresa de transporte</summary>
          <p className="mt-2 text-[14px] text-muted-foreground">Cadastre o veículo (van ou ônibus), passe o link ao motorista e o código aos pais. O transporte não paga e o motorista não precisa de conta.</p>
          {!created ? <div className="mt-3 space-y-3"><Field label="Nome do motorista" value={driver} onChange={e => setDriver(e.target.value)} placeholder="Ex.: Seu João" data-testid="input-driver-name" /><Button variant="secondary" onClick={createVan} disabled={!driver.trim()} data-testid="button-create-van">Cadastrar veículo</Button></div>
            : <div className="mt-3 space-y-2 text-sm"><p>Código do veículo: <b className="text-lg tracking-widest" data-testid="text-van-code">{created.code}</b></p><p className="break-all">Link do motorista:<br /><b>{window.location.origin}{import.meta.env.BASE_URL.replace(/\/$/, '')}/motorista/{created.code}</b></p></div>}
        </details>
      </div>}

      {van && <>
        <div className="flex items-center gap-3.5">
          <div className="sheet-face" dangerouslySetInnerHTML={{ __html: faceHtml(kid) }} />
          <div className="min-w-0 flex-1">
            <p className="text-[21px] font-bold leading-tight tracking-[-.025em]">{headline}</p>
            <p className="mt-0.5 truncate text-[15px] text-muted-foreground">Rastreio da pulseira · Código {van.code}</p>
          </div>
        </div>
        <div className="mt-3.5 flex items-center gap-3 rounded-[18px] bg-foreground/[.045] p-2.5 pr-3.5" data-testid="card-driver">
          {van.driverPhotoUrl ? <img src={photoSrc(van.driverPhotoUrl)} alt="" className="driver-ph" /> : <span className="driver-ph grid place-items-center bg-foreground text-[17px] font-bold text-background">{van.driverName.slice(0, 1).toUpperCase()}</span>}
          <div className="min-w-0 flex-1"><p className="truncate text-[16px] font-semibold leading-tight">{van.driverName}</p><p className="truncate text-[13px] text-muted-foreground">Motorista do transporte</p></div>
          <span className="flex items-center gap-1.5 shrink-0 rounded-full bg-card px-2.5 py-1.5 text-[12px] font-semibold text-foreground/75 shadow-[0_1px_2px_rgba(11,31,30,.08)]"><IconBand size={15} strokeWidth={2} />Pulseira ativa</span>
        </div>
        <div className="mt-3.5 flex flex-wrap gap-2 text-[13px] font-semibold">
          <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 ${live ? 'bg-primary/15 text-[#0f7f72]' : 'bg-foreground/[.06] text-muted-foreground'}`}><span className={`h-2 w-2 rounded-full ${live ? 'bg-primary animate-pulse' : 'bg-muted-foreground/50'}`} />{live ? 'Ao vivo' : 'Sem sinal'}</span>
          {live && <span className="rounded-full bg-foreground px-3 py-1.5 tabular-nums text-background">{kmh} km/h</span>}
          {live && routeLabel(route, name) && <span className="rounded-full bg-[#16a394] px-3 py-1.5 tabular-nums text-white" data-testid="text-route-distance">{routeLabel(route, name)}</span>}
          {van.locationAt && <span className="rounded-full bg-foreground/[.06] px-3 py-1.5 tabular-nums text-muted-foreground">atualizado há {ago(van.locationAt, now)}</span>}
          {GOOGLE_KEY && <span className="rounded-full bg-foreground/[.06] px-3 py-1.5 text-muted-foreground">Trânsito ao vivo</span>}
        </div>
        <DriverRoute van={van} events={events} places={places} route={route} live={live} kmh={kmh} now={now} />
        {(!places.home || !places.school) && childId !== null && <div className="mt-4 rounded-2xl bg-foreground/[.04] px-4 pt-2"><p className="pt-1 text-[14px] font-semibold">Mostre casa e escola no mapa</p><PlacesEditor childId={childId} places={places} onSaved={reload} /></div>}
        {where && <div className="mt-4 grid grid-cols-2 gap-2">
          <a className="flex items-center justify-center gap-2 rounded-2xl bg-foreground py-3.5 text-[15px] font-semibold text-background" href={`https://www.google.com/maps/search/?api=1&query=${where}`} target="_blank" rel="noreferrer" data-testid="link-google-maps"><Navigation size={16} />Google Maps</a>
          <a className="flex items-center justify-center gap-2 rounded-2xl bg-foreground/[.07] py-3.5 text-[15px] font-semibold" href={`https://maps.apple.com/?ll=${where}&q=${encodeURIComponent('Transporte de ' + name)}`} target="_blank" rel="noreferrer" data-testid="link-apple-maps"><Navigation size={16} />Apple Maps</a>
        </div>}
        <button onClick={() => setOpen(v => !v)} className="mt-4 flex w-full items-center justify-between border-t border-foreground/10 pt-3.5 text-[15px] font-semibold" data-testid="button-toggle-today"><span>Hoje · {name}</span><span className="flex items-center gap-1 text-muted-foreground">{events.length} {events.length === 1 ? 'leitura' : 'leituras'}{open ? <ChevronDown size={18} /> : <ChevronUp size={18} />}</span></button>
        {open && <div className="mt-3 max-h-[40dvh] space-y-4 overflow-y-auto"><Timeline events={events} />{places.home && places.school && childId !== null && <div className="border-t border-foreground/10 pt-1"><PlacesEditor childId={childId} places={places} onSaved={reload} /></div>}</div>}
      </>}
    </div>
  </div>;
}

export function DriverPage() {
  const { code = '' } = useParams<{ code: string }>();
  const [info, setInfo] = useState<{ van: Van; children: { id: number; name: string }[] } | null>(null);
  const [error, setError] = useState('');
  const [sharing, setSharing] = useState(false);
  const [status, setStatus] = useState('Localização desligada');
  const [done, setDone] = useState<Record<string, string>>({});
  const last = useRef(0);
  const watch = useRef<number | null>(null);
  const wake = useRef<{ release: () => Promise<void> } | null>(null);

  useEffect(() => { api<typeof info>(`/driver/${code}`).then(setInfo).catch(e => setError((e as Error).message)); }, [code]);

  const stop = () => {
    if (watch.current !== null) navigator.geolocation.clearWatch(watch.current);
    watch.current = null; setSharing(false); setStatus('Localização desligada');
    wake.current?.release().catch(() => undefined); wake.current = null;
  };
  useEffect(() => stop, []);

  const start = async () => {
    if (!navigator.geolocation) { setStatus('Este aparelho não tem GPS disponível'); return; }
    try { wake.current = await (navigator as unknown as { wakeLock?: { request: (t: string) => Promise<{ release: () => Promise<void> }> } }).wakeLock?.request('screen') ?? null; } catch { /* opcional */ }
    setSharing(true); setStatus('Procurando sinal de GPS…');
    watch.current = navigator.geolocation.watchPosition(async position => {
      if (Date.now() - last.current < 4000) return;
      last.current = Date.now();
      try {
        await api(`/driver/${code}/location`, { method: 'POST', body: JSON.stringify({ lat: position.coords.latitude, lng: position.coords.longitude, heading: position.coords.heading, speed: position.coords.speed }) });
        setStatus(`Compartilhando · enviado às ${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`);
      } catch { setStatus('Sem conexão. Tentando de novo…'); }
    }, () => { setStatus('Permita o acesso à localização para iniciar'); setSharing(false); }, { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 });
  };

  const register = async (id: number, type: 'board' | 'alight') => {
    try { const result = await api<{ time: string }>(`/driver/${code}/events`, { method: 'POST', body: JSON.stringify({ childId: id, type }) }); setDone(prev => ({ ...prev, [`${id}`]: `${type === 'board' ? 'Embarcou' : 'Desembarcou'} às ${result.time}` })); } catch (e) { setError((e as Error).message); }
  };

  return <div className="min-h-[100dvh] bg-background px-5 py-6 text-foreground">
    <div className="mx-auto max-w-md space-y-5">
      <Logo />
      {error && !info && <Card><p className="font-semibold">Link inválido</p><p className="mt-1 text-sm text-muted-foreground">{error}. Peça um novo link à empresa de transporte.</p></Card>}
      {info && <>
        <div><p className="font-data text-[11px] uppercase tracking-[.18em] text-primary">app do transporte · gratuito</p><h1 className="font-display text-3xl font-extrabold tracking-[-.04em]">Olá, {info.van.driverName}.</h1></div>
        <Card>
          <p className="text-sm text-muted-foreground">{status}</p>
          <Button className="mt-4 w-full !py-4 !text-base" variant={sharing ? 'secondary' : 'primary'} onClick={sharing ? stop : start} data-testid="button-toggle-share">{sharing ? 'Encerrar trajeto' : 'Iniciar trajeto'}</Button>
          <p className="mt-3 text-xs text-muted-foreground">Mantenha esta tela aberta durante o trajeto. Os pais veem o veículo no mapa.</p>
        </Card>
        <div className="space-y-3">
          <p className="font-data text-[10px] uppercase tracking-[.16em] text-muted-foreground">crianças do transporte</p>
          {info.children.length === 0 && <Card><p className="text-sm text-muted-foreground">Nenhuma criança conectada a este veículo ainda. Os pais conectam usando o código <b className="font-data">{info.van.code}</b>.</p></Card>}
          {info.children.map(kid => <Card key={kid.id}><div className="flex items-center justify-between gap-3"><p className="font-display text-lg font-bold">{kid.name}</p>{done[kid.id] && <Badge tone="good">{done[kid.id]}</Badge>}</div><div className="mt-3 grid grid-cols-2 gap-2"><Button onClick={() => register(kid.id, 'board')} data-testid={`button-board-${kid.id}`}>Embarcou</Button><Button variant="secondary" onClick={() => register(kid.id, 'alight')} data-testid={`button-alight-${kid.id}`}>Desembarcou</Button></div></Card>)}
        </div>
      </>}
    </div>
  </div>;
}
