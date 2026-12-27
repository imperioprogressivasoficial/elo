import { BotoesMapa, girando, ligaGiro } from '@/giro';
import { ligaRelevo } from '@/relevo';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'wouter';
import { ArrowLeft, ChevronDown, ChevronUp, LocateFixed, Navigation } from 'lucide-react';
import { IconBand, ReadIcon, readSentence } from '@/components/icons';
import { useDark } from '@/tema';
import { useAtiva } from '@/ativa';
import { BuscaEndereco } from '@/endereco';
import { FaltaLiberar, useLiberacao } from '@/libera';
import { Protecao } from '@/protecao';
import { useVoltar } from '@/casca';
import { LinhaRota, NotaParadas, rotaNoMapa, useRota, type Parada } from '@/rota-pai';
import { FamilyMap, FamilyRows, useFamilyLive } from '@/familia-mapa';
import { doTransporte } from '@/foco';
import { vivoFamilia } from '@/vivo';
import { giraAos, lugarNoMapa, naRua, ritmo, rostos3d, rumo, rumoFinal, van3d, viraVan } from '@/mapa3d';
import { guarda, lembra } from '@/cofre';
import { FaltaCard, absentNow, useFaltas } from '@/faltas';
import { getListChildrenQueryKey, useListChildren } from '@workspace/api-client-react';
import { Badge, Button, Card, Field, Logo } from '@/components/elo-ui';

import { leCodigo } from '@/convite-dados';
import { SeloConta } from '@/selo';
import { FichaMotorista, NotaMedia, PedeNota, type NotaPublica } from '@/nota';
import { fala, QuemLeva, type Veiculo } from '@/veiculo';

export type Van = { code: string; driverName: string; driverPhotoUrl?: string | null; tipo?: Veiculo; cor?: string | null; /** Trajeto ligado, ainda na garagem. */ naGaragem?: boolean; saiuEm?: string | null; /** Rua do último sinal, quando a internet do motorista caiu. */ ultimaRua?: string | null; plate?: string | null; model?: string | null; verified?: boolean; /** Tudo enviado, esperando o ELO conferir. */ analise?: boolean; cracha?: string | null; nota?: NotaPublica; lat: number | null; lng: number | null; heading: number | null; speed: number | null; locationAt: string | null; trail?: [number, number][] };
export type Routine = { id: number; title: string; description: string; date: string; time: string; category: string; place?: string | null };
export type Kid = { id: number; name: string; preferredName?: string | null; photoUrl?: string | null };
export type Place = { lat: number; lng: number; label: string };
export type Places = { home: Place | null; school: Place | null };
export type TripRoute = { kind: 'plan' | 'live'; to: 'home' | 'school'; pickup?: boolean; coords: [number, number][]; distance: number; /** Trechos engarrafados, em rosa. */ lento?: [number, number][][]; /** Metros que faltam, quando a criança é a próxima parada. */ perto?: number };
type MapState = { van: Van | null; kid?: Kid; places?: Places; route?: TripRoute | null; stops?: Parada[] };

const GOOGLE_KEY = (import.meta.env.VITE_GOOGLE_MAPS_KEY as string | undefined) || '';
const MAP_STYLE = 'https://tiles.openfreemap.org/styles/positron';
const MAP_STYLE_DARK = 'https://tiles.openfreemap.org/styles/dark';
/** O app segue a aparência do celular (claro ou escuro). */
export const isDark = () => typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
const ink = () => (isDark() ? { casing: '#0d0e10', plan: '#f2f4f5', bg: '#16181b', water: '#0f2a33' } : { casing: '#ffffff', plan: '#0b1f1e', bg: '#eef1f3', water: '#cfe2ea' });
const SALVADOR: [number, number] = [-38.5014, -12.9714];

/** Chave do celular do motorista (veio no link ou no QR Code do painel). Fica só neste aparelho. */
export const driverKey = (code: string) => { try { return localStorage.getItem(`elo.chave.${code.toUpperCase()}`); } catch { return null; } };

/** Sem internet ou com o servidor reiniciando: vale guardar e enviar depois. */
export const semResposta = (e: unknown) => { const { status = 0, message } = e as { status?: number; message?: string }; return e instanceof TypeError || !navigator.onLine || status >= 500 || status === 408 || status === 429 || (status === 404 && message === SEM_TEXTO); };
const SEM_TEXTO = 'Não foi possível concluir';
export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const van = path.match(/^\/driver\/([A-Za-z0-9]{6})/)?.[1];
  const key = van ? driverKey(van) : null;
  const response = await fetch(`/api${path}`, { credentials: 'include', headers: { 'Content-Type': 'application/json', ...(key ? { 'x-driver-key': key } : {}) }, ...init }).catch(() => { throw new TypeError('Sem internet. Tente de novo.'); });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error((data as { error?: string }).error || SEM_TEXTO), { status: response.status, motivo: (data as { motivo?: string }).motivo, campo: (data as { campo?: string }).campo });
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
  const inner = src ? `<img src="${esc(src)}" alt="" onerror="this.replaceWith('${esc(name.slice(0, 1).toUpperCase()).replace(/['\\&]/g, '') || '•'}')">` : `<span>${esc(name.slice(0, 1).toUpperCase() || '•')}</span>`;
  return `<div class="face"><i></i><div class="ph">${inner}</div><b><svg viewBox="0 0 32 32" width="13" height="13"><rect x="3" y="8" width="26" height="15" rx="4" fill="#fff"/><rect x="6" y="11" width="6" height="5" rx="1.2" fill="#0b1f1e"/><rect x="14" y="11" width="6" height="5" rx="1.2" fill="#0b1f1e"/><rect x="22" y="11" width="5" height="5" rx="1.2" fill="#0b1f1e"/></svg></b></div>`;
}

/** Foto com a inicial no lugar quando não há foto ou o arquivo não abre. */
export function Foto({ src, alt, letra }: { src?: string; alt: string; letra: string }) {
  const [falhou, setFalhou] = useState('');
  return src && falhou !== src ? <img src={src} alt={alt} onError={() => setFalhou(src)} /> : <>{letra}</>;
}
export function Face({ kid, size = 52 }: { kid?: Kid; size?: number }) {
  const src = photoSrc(kid?.photoUrl);
  return <span className="face-avatar" style={{ width: size, height: size, fontSize: size * 0.4 }}><Foto src={src} alt="" letra={kidName(kid).slice(0, 1).toUpperCase()} /></span>;
}

/** Última passagem de hoje pelo portão da escola. */
export const noPortao = (r: Routine[], hoje: string) => r.filter(i => i.date?.slice(0, 10) === hoje && (i.title === 'Chegou na escola' || i.title === 'Saiu da escola')).sort((a, b) => b.time.localeCompare(a.time))[0] ?? null;
type Viagem = { van: Van | null | undefined; events: Routine[]; portao?: Routine | null; places: Places; route: TripRoute | null };
const VAZIA: Viagem = { van: undefined, events: [], places: { home: null, school: null }, route: null };
/** O último estado de cada criança fica guardado: abrir o mapa ou trocar de filho já mostra algo na hora. */
const ultima = new Map<number, Viagem>();
export const esquecerViagens = () => ultima.clear();
const igual = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** Van e embarques de hoje de uma criança, com a posição em tempo real enquanto a tela está aberta. */
export function useChildVan(childId: number | null) {
  const ativa = useAtiva();
  const [estado, setEstado] = useState<{ id: number | null; v: Viagem }>(() => ({ id: childId, v: (childId && ultima.get(childId)) || VAZIA }));
  const atual = estado.id === childId ? estado.v : (childId && ultima.get(childId)) || VAZIA;
  const load = useCallback(async () => {
    if (!childId) return;
    try {
      const [v, r] = await Promise.all([api<{ van: Van | null; places?: Places; route?: TripRoute | null }>(`/children/${childId}/van`), api<Routine[]>(`/children/${childId}/routines`)]);
      const today = bahiaToday(), had = ultima.get(childId) ?? VAZIA;
      const places = v.places ?? VAZIA.places, route = v.route ?? null, events = r.filter(item => item.date?.slice(0, 10) === today && item.category === 'transport' && doTransporte(item)).sort((a, b) => b.time.localeCompare(a.time));
      const next: Viagem = { van: igual(had.van, v.van) ? had.van : v.van, places: igual(had.places, places) ? had.places : places, route: igual(had.route, route) ? had.route : route, events: igual(had.events, events) ? had.events : events, portao: noPortao(r, today) };
      ultima.set(childId, next); setEstado({ id: childId, v: next });
    } catch { /* mantém o último estado */ }
  }, [childId]);
  useEffect(() => { if (!ativa) return; void load(); const t = setInterval(() => { if (!document.hidden) void load(); }, 4000);
    const solta = vivoFamilia.ouve({ muda: () => void load(), van: p => { if (!childId) return; const had = ultima.get(childId); if (had?.van?.code !== p.code) return; const next = { ...had, van: { ...had.van, lat: p.lat, lng: p.lng, heading: p.heading, speed: p.speed, locationAt: p.locationAt } }; ultima.set(childId, next); setEstado({ id: childId, v: next }); } });
    return () => { clearInterval(t); solta(); }; }, [load, ativa, childId]);
  return { ...atual, reload: load };
}

export function useNow(step = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), step); return () => clearInterval(t); }, [step]);
  return now;
}

const brHora = (iso: string) => new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Bahia' }).format(new Date(iso));
export function tripStatus(van: Van | null | undefined, events: Routine[], kid: Kid | undefined, now: number) {
  const name = kidName(kid);
  const sinal = van?.locationAt ? new Date(van.locationAt).getTime() : 0, live = !!sinal && !van?.naGaragem && now - sinal < 60_000, v = fala(van?.tipo);
  const last = events[0];
  const onboard = !!last?.title.startsWith('Embarcou');
  const headline = last ? (onboard ? `${name} está a bordo` : `${last.title === 'Desembarcou do transporte' && last.place === 'Na escola' ? `${name} chegou na escola` : last.title === 'Desembarcou do transporte' && last.place === 'Em casa' ? `${name} chegou em casa` : readSentence(name, last.title)} às ${last.time}`) : van?.naGaragem ? `${v.O} ainda está na garagem` : live ? `${v.O} está a caminho` : sinal ? `Sem sinal ${v.do} desde ${brHora(van!.locationAt!)}` : `${v.O} ainda não saiu`;
  const kmh = van?.speed != null && van.speed > 0.5 ? Math.round(van.speed * 3.6) : 0;
  return { live, onboard, headline, kmh, last };
}

/* ------------------------------- Mapas ------------------------------- */
type MapApi = { update: (state: MapState) => void; recenter: () => void; resize: () => void; destroy: () => void };

const HOME_SVG = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5"/><path d="M5.5 9v11h13V9"/><path d="M10 20v-5h4v5"/></svg>';
const SCHOOL_SVG = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 9.5 12 4l10 5.5-10 5.5z"/><path d="M6 12v5c3 2.2 9 2.2 12 0v-5"/></svg>';
/** Casa ou escola em 3D. */
function pinHtml(kind: 'home' | 'school') {
  return lugarNoMapa(kind);
}
type Opts = { onDrag: () => void; inset: () => number; interactive: boolean; centro?: [number, number] };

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
    const map = new g.maps.Map(el, { center: { lat: (o.centro ?? SALVADOR)[1], lng: (o.centro ?? SALVADOR)[0] }, zoom: 15, disableDefaultUI: true, gestureHandling: o.interactive ? 'greedy' : 'none', styles: GOOGLE_STYLE, clickableIcons: false, keyboardShortcuts: false });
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
          pins[kind].el.innerHTML = place ? pinHtml(kind) : '';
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
  const map = new ml.Map({ container: el, style: isDark() ? MAP_STYLE_DARK : MAP_STYLE, center: o.centro ?? SALVADOR, zoom: o.centro ? 14.6 : 12, attributionControl: false, dragRotate: false, pitchWithRotate: false, touchPitch: false, interactive: o.interactive, fadeDuration: 0 });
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
  map.addSource('lento', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } as never });
  map.addLayer({ id: 'lento', type: 'line', source: 'lento', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ff3f7a', 'line-width': 5.5 } });
  map.addSource('trail', { type: 'geojson', data: empty as never });
  map.addLayer({ id: 'trail-casing', type: 'line', source: 'trail', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': c.casing, 'line-width': 10 } });
  map.addLayer({ id: 'trail-line', type: 'line', source: 'trail', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#16a394', 'line-width': 5 } });
  const semRelevo = ligaRelevo(map, { antes: 'plan-casing', escuro: isDark(), graus: 46 });
  let graus = NaN; const viraJa = () => viraVan(node, graus - map.getBearing());
  if (o.interactive) { ligaGiro(map, 'pai', { fundo: o.inset }); }
  map.on('rotate', () => { if (Number.isFinite(graus)) viraJa(); });
  const pinNodes = { home: document.createElement('div'), school: document.createElement('div') };
  const pins = { home: new ml.Marker({ element: pinNodes.home }), school: new ml.Marker({ element: pinNodes.school }) };
  const pinOn = { home: false, school: false };
  let stopMarks: { remove: () => void }[] = []; let stopKey = '';
  const node = document.createElement('div');
  node.className = 'm3-carro'; const falta = document.createElement('span'); falta.className = 'm3-falta';
  const marker = new ml.Marker({ element: node, anchor: 'center' });
  let added = false; let follow = true; let html = '';
  let cur: LL | null = null; let raf = 0; let tracado = 0, camera = 0;
  map.on('dragstart', (e: { originalEvent?: unknown }) => { if (e.originalEvent) { follow = false; o.onDrag(); } });
  const focus = (target: LL, duration = 1400, easing?: (t: number) => number) => {
    const ch = map.getContainer().clientHeight;
    if (ch < 80 || !Number.isFinite(target[0]) || !Number.isFinite(target[1])) return;
    map.easeTo({ center: target, padding: { top: Math.min(90, ch * 0.2), bottom: Math.min(o.inset(), Math.max(0, ch * 0.8 - 90)), left: 0, right: 0 }, duration, ...(easing && { easing }), zoom: Math.max(map.getZoom(), 15.6) });
  };
  const draw = (coords: LL[]) => (map.getSource('trail') as { setData: (d: unknown) => void } | undefined)?.setData({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: coords } });
  // O rostinho anda pela própria rota (pelas ruas) e a linha cresce junto, sem atalhos em linha reta.
  const glide = (coords: LL[]) => {
    cancelAnimationFrame(raf);
    const target = coords[coords.length - 1];
    const ahead = cur ? pathAhead(coords, cur) ?? (meters(cur, target) < 1500 ? { base: coords.length - 2, path: [cur, target] } : null) : null;
    if (!ahead) { cur = target; marker.setLngLat(target); draw(coords); return; }
    const { base, path } = ahead;
    const lengths = [0];
    for (let i = 1; i < path.length; i++) lengths.push(lengths[i - 1] + meters(path[i - 1], path[i]));
    const total = lengths[lengths.length - 1];
    const start = performance.now(), span = ritmo(marker); let quadro = start;
    const step = (t: number) => {
      const goal = total * Math.min(1, (t - start) / span);
      let i = 1;
      while (i < path.length - 1 && lengths[i] < goal) i++;
      const seg = lengths[i] - lengths[i - 1];
      const f = seg > 0 ? Math.min(1, Math.max(0, (goal - lengths[i - 1]) / seg)) : 1;
      if (seg > 1) { const r = rumo(path[i - 1], path[i]); graus = Number.isFinite(graus) ? giraAos(graus, r, 1 - Math.exp((quadro - t) / 160)) : r; viraJa(); }
      cur = [path[i - 1][0] + (path[i][0] - path[i - 1][0]) * f, path[i - 1][1] + (path[i][1] - path[i - 1][1]) * f];
      marker.setLngLat(cur);
      // O traçado cresce 12 vezes por segundo: é o que o olho percebe, e o celular não esquenta.
      if (t - tracado > 83) { tracado = t; draw([...coords.slice(0, base + 1), ...path.slice(1, i), cur]); }
      quadro = t;
      if (goal < total) raf = requestAnimationFrame(step); else draw(coords);
    };
    raf = requestAnimationFrame(step);
  };
  let route: TripRoute | null | undefined = null;
  let first = true;
  const frame = (pts: LL[], duration: number, easing?: (t: number) => number) => {
    if (pts.length < 2) { if (pts[0]) focus(pts[0], duration, easing); return; }
    let w = Infinity, so = Infinity, e = -Infinity, n = -Infinity;
    for (const [x, y] of pts) { w = Math.min(w, x); e = Math.max(e, x); so = Math.min(so, y); n = Math.max(n, y); }
    const { clientWidth: cw, clientHeight: ch } = map.getContainer();
    if (cw < 80 || ch < 80) return;
    // Margens que cabem no mapa: em telas pequenas o painel não pode “esmagar” o enquadramento.
    const top = Math.min(140, ch * 0.28); const bottom = Math.min(o.inset() + 30, Math.max(0, ch - top - 60)); const side = Math.min(72, cw * 0.16);
    if (ch - top - bottom < 160) { focus(pts[0], duration, easing); return; }
    try { map.fitBounds([[w, so], [e, n]], { padding: { top, bottom, left: side, right: side }, maxZoom: 16.4, bearing: map.getBearing(), duration, ...(easing && { easing }) }); } catch { focus([(w + e) / 2, (so + n) / 2], duration); }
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
    update({ van, kid, places, route: next, stops }) {
      route = next;
      // Paradas de outras famílias: só um ponto numerado, em lugar aproximado.
      const others = (stops ?? []).filter(s => !s.mine && s.lat != null && s.lng != null), key = others.map(s => `${s.n}:${s.lat!.toFixed(5)},${s.lng!.toFixed(5)}`).join('|') + (next?.kind ?? '');
      if (key !== stopKey) { stopKey = key; stopMarks.forEach(m => m.remove()); stopMarks = others.map(s => { const d = document.createElement('div'); d.className = `stop-ml ${next?.kind === 'plan' ? 'plano' : ''}`; d.textContent = String(s.n); return new ml.Marker({ element: d, anchor: 'center' }).setLngLat([s.lng!, s.lat!]).addTo(map); }); }
      for (const kind of ['home', 'school'] as const) {
        const place = places?.[kind];
        if (place) {
          if (!pinNodes[kind].firstChild) pinNodes[kind].innerHTML = pinHtml(kind);
          pins[kind].setLngLat([place.lng, place.lat]);
          if (!pinOn[kind]) { pins[kind].addTo(map); pinOn[kind] = true; }
        } else if (pinOn[kind]) { pins[kind].remove(); pinOn[kind] = false; }
      }
      (map.getSource('plan') as { setData: (d: unknown) => void } | undefined)?.setData({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: (next?.coords ?? []).map(([lat, lng]) => [lng, lat]) } });
      (map.getSource('lento') as { setData: (d: unknown) => void } | undefined)?.setData({ type: 'FeatureCollection', features: (next?.lento ?? []).map(c => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: c.map(([lat, lng]) => [lng, lat]) } })) });
      map.setPaintProperty('plan-line', 'line-opacity', next?.kind === 'plan' ? 0.35 : 1);
      map.setPaintProperty('plan-casing', 'line-opacity', next?.kind === 'plan' ? 0.6 : 1);
      const coords: LL[] = (van?.trail ?? []).map(([lat, lng]) => [lng, lat]);
      // O traçado chega a cada 4 s; a posição, a cada segundo. A van fica sempre na posição mais nova.
      const agora: LL | null = van?.lat != null && van.lng != null ? naRua([van.lng, van.lat], (next?.kind === 'live' ? next.coords : []).map(([lat, lng]) => [lng, lat] as LL)) : null;
      if (agora && (!coords.length || meters(coords[coords.length - 1], agora) > 4)) coords.push(agora);
      if (!coords.length) { if (first) { view(0); first = false; } else if (follow) view(1200); return; }
      const end = coords[coords.length - 1];
      const face = `${van3d(van?.tipo, van?.cor)}${next?.pickup ? '' : rostos3d([{ name: kidName(kid), src: photoSrc(kid?.photoUrl) }])}`;
      if (face !== html) { node.innerHTML = face; html = face; if (!Number.isFinite(graus)) graus = rumoFinal(coords) ?? van?.heading ?? 90; viraJa(); }
      falta.textContent = next?.perto ? (next.perto < 1000 ? `${Math.max(10, Math.round(next.perto / 10) * 10)} m` : kmText(next.perto)) : ''; if (falta.parentNode !== node) node.appendChild(falta);
      if (!added) { draw(coords); marker.setLngLat(end).addTo(map); added = true; cur = end; view(0); first = false; return; }
      if (cur && meters(cur, end) > 0.5) glide(coords); else draw(coords);
      // A câmera acompanha em movimentos longos; quem anda a cada segundo é a van.
      const px = map.project(end), { clientWidth: cw, clientHeight: ch } = map.getContainer(), fora = px.x < 36 || px.x > cw - 36 || px.y < 130 || px.y > ch - o.inset() - 20;
      if (follow && !girando(map) && performance.now() - camera > (fora ? 900 : 3500)) {
        const ms = fora ? 1200 : 3800; camera = performance.now();
        const ahead: LL[] = (next?.kind === 'live' ? next.coords : []).map(([lat, lng]) => [lng, lat]);
        if (ahead.length) frame([end, ...ahead], ms, fora ? undefined : t => t); else focus(end, ms, fora ? undefined : t => t);
      }
    },
    recenter() { follow = true; map.setBearing(0); view(900); },
    resize() { map.resize(); if (follow) view(600); },
    destroy() { cancelAnimationFrame(raf); semRelevo(); map.remove(); },
  };
}
type LiveMapProps = { centro?: [number, number]; van: Van | null; kid?: Kid; places?: Places; route?: TripRoute | null; stops?: Parada[]; inset?: number; interactive?: boolean; onAway?: (away: boolean) => void; controls?: React.MutableRefObject<{ recenter: () => void } | null> };
/** Troca de claro para escuro monta o mapa de novo com o outro estilo. */
export function LiveMap(props: LiveMapProps) { const dark = useDark(); return <LiveMapInner key={dark ? 'e' : 'c'} {...props} />; }
function LiveMapInner({ van, kid, places, route, stops, inset = 0, interactive = true, onAway, controls, centro }: LiveMapProps) {
  const box = useRef<HTMLDivElement>(null);
  const handle = useRef<MapApi | null>(null);
  const latest = useRef({ van, kid, places, route, stops, inset });
  latest.current = { van, kid, places, route, stops, inset };
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!box.current) return;
    let cancelled = false;
    const el = box.current;
    const opts: Opts = { onDrag: () => onAway?.(true), inset: () => latest.current.inset, interactive, centro };
    const done = (m: MapApi) => { if (cancelled) { m.destroy(); return; } handle.current = m; setReady(true); m.update(latest.current); };
    const fallback = () => vectorMap(el, opts).then(done).catch(() => undefined);
    if (GOOGLE_KEY) googleMap(el, opts).then(done).catch(fallback); else fallback();
    return () => { cancelled = true; handle.current?.destroy(); handle.current = null; };
  }, [interactive]);

  useEffect(() => { handle.current?.update({ van, kid, places, route, stops }); }, [van, kid, places, route, stops, ready]);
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

/** Casa e escola da criança: aparecem no mapa e definem o caminho do transporte. */
export function PlacesEditor({ childId, places, onSaved, name }: { childId: number; places: Places; onSaved: () => void; name?: string }) {
  const [editing, setEditing] = useState<'home' | 'school' | null>(null);
  const row = (kind: 'home' | 'school') => {
    const place = places[kind];
    return <button type="button" onClick={() => setEditing(kind)} className="flex w-full items-center gap-3 py-3 text-left" data-testid={`button-place-${kind}`}>
      <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${kind === 'home' ? 'bg-[#0b1f1e] dark:bg-[#3a3a3c]' : 'bg-[#16a394]'}`} dangerouslySetInnerHTML={{ __html: kind === 'home' ? HOME_SVG : SCHOOL_SVG }} />
      <span className="min-w-0 flex-1"><b className="block text-[16px] font-semibold">{kind === 'home' ? 'Casa' : 'Escola'}</b><small className="block truncate text-[14px] text-muted-foreground">{place ? place.label : kind === 'home' ? 'Onde a van busca e deixa' : 'Para onde a van leva'}</small></span>
      <span className="shrink-0 rounded-full bg-foreground/[.07] px-3.5 py-2 text-[14px] font-semibold">{place ? 'Trocar' : 'Colocar'}</span>
    </button>;
  };
  return <div className="divide-y divide-foreground/10" data-testid="places-editor">
    {row('home')}{row('school')}
    {editing && <BuscaEndereco titulo={editing === 'home' ? `Casa${name ? ` de ${name}` : ''}` : `Escola${name ? ` de ${name}` : ''}`} dica={editing === 'home' ? 'Rua e número' : 'Nome ou rua da escola'} aqui={editing === 'home'} perto={places[editing] ?? places[editing === 'home' ? 'school' : 'home']} onClose={() => setEditing(null)}
      onPick={async p => { await api(`/children/${childId}/places`, { method: 'PUT', body: JSON.stringify({ kind: editing, ...p }) }); setEditing(null); onSaved(); }} />}
  </div>;
}
/**
 * Rota do motorista: de onde a criança embarcou, onde o transporte está agora e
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

/** Mapa: com mais de uma criança, abre em "Todos" e mostra a família inteira no mesmo mapa. */
export function TrajetoView() {
  const { data } = useListChildren({ query: { queryKey: getListChildrenQueryKey() } });
  const [view, setView] = useState<string>(() => lembra('elo.trajeto', 'sessao') ?? 'todos');
  const pick = (v: string) => { guarda('elo.trajeto', v, 'sessao'); if (v !== 'todos') guarda('elo.kid', v, 'sessao'); setView(v); };
  if ((data?.length ?? 0) > 1 && view === 'todos') return <FamilyView kids={data as Kid[]} onKid={id => pick(String(id))} />;
  return <TrajetoKid key={view} onAll={(data?.length ?? 0) > 1 ? () => pick('todos') : undefined} />;
}

function FamilyView({ kids, onKid }: { kids: Kid[]; onKid: (id: number) => void }) {
  const list = useFamilyLive(kids), { l: libera } = useLiberacao();
  const wide = window.matchMedia('(min-width: 1024px) and (min-height: 500px)').matches;
  return <div className="map-bg map-stage fixed inset-0 overflow-hidden" data-testid="view-todos">
    <FamilyMap list={list ?? []} onKid={onKid} soVan botoes pad={wide ? { top: 110, bottom: 60, left: 450, right: 70 } : { top: 110, bottom: 130 + kids.length * 72, left: 54, right: 54 }} />
    <KidBar kids={kids} active={null} onKid={onKid} onAll={() => {}} />
    <div className="sheet absolute inset-x-0 bottom-0 z-30 mx-auto max-h-[82dvh] max-w-[640px] overflow-y-auto rounded-t-[30px] px-5 pt-4 pb-[calc(env(safe-area-inset-bottom)+104px)] lado:pb-[calc(env(safe-area-inset-bottom)+22px)]"><h1 className="hidden text-[22px] font-bold tracking-[-.02em] lg:block">Todos no mapa</h1><FaltaLiberar l={libera} />{list ? <FamilyRows list={list} onKid={onKid} /> : <div className="skeleton h-28 rounded-2xl" />}</div>
  </div>;
}
function KidBar({ kids, active, onKid, onAll }: { kids: Kid[] | undefined; active: number | null; onKid: (id: number) => void; onAll?: () => void }) {
  const voltar = useVoltar();
  const chip = (on: boolean) => `glass flex h-11 shrink-0 items-center gap-2 rounded-full pl-1.5 pr-4 text-[15px] font-semibold transition ${on ? '!bg-foreground text-background' : 'text-foreground'}`;
  return <div className="pointer-events-none absolute inset-x-0 top-0 z-20 px-4 pt-[max(14px,env(safe-area-inset-top))] lado:px-6 lado:pt-6"><div className="pointer-events-auto flex items-center gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
    <button onClick={voltar} className="glass grid h-11 w-11 shrink-0 place-items-center rounded-full lado:hidden" aria-label="Voltar" data-testid="button-mapa-voltar"><ArrowLeft size={21} /></button>
    {onAll && <button onClick={onAll} aria-pressed={active === null} className={`${chip(active === null)} !pl-4`} data-testid="button-child-todos">Todos</button>}
    {kids?.map(item => <button key={item.id} onClick={() => onKid(item.id)} aria-pressed={item.id === active} className={chip(item.id === active)} data-testid={`button-child-${item.id}`}><Face kid={item} size={32} />{kidName(item)}</button>)}
  </div></div>;
}

function TrajetoKid({ onAll }: { onAll?: () => void }) {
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
  const [open, setOpen] = useState(() => window.matchMedia('(min-width: 1024px) and (min-height: 500px)').matches);
  const [away, setAway] = useState(false);
  const sheet = useRef<HTMLDivElement>(null);
  const [inset, setInset] = useState(320);
  useEffect(() => {
    if (!sheet.current) return;
    const wide = window.matchMedia('(min-width: 1024px) and (min-height: 500px)');
    const ro = new ResizeObserver(() => setInset(wide.matches ? 40 : (sheet.current?.offsetHeight ?? 320) + 8));
    ro.observe(sheet.current);
    return () => ro.disconnect();
  }, []);

  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const link = async () => {
    setError('');
    try { await api(`/children/${childId}/van`, { method: 'PUT', body: JSON.stringify({ code }) }); setCode(''); reload(); } catch (e) { setError((e as Error).message); }
  };

  const kid = kids?.find(item => item.id === childId) as Kid | undefined;
  const name = kidName(kid);
  const trip = tripStatus(van, events, kid, now);
  const { live, kmh, onboard } = trip;
  // A posição chega a cada poucos segundos. Mais de 35 s calada é internet que caiu, não veículo parado.
  const mudo = live && !!van?.locationAt && now - new Date(van.locationAt).getTime() > 35_000;
  const faltas = useFaltas(childId);
  const absent = !onboard && absentNow(faltas.todayItem);
  const headline = absent ? `${name} não vai hoje${faltas.todayItem?.period === 'volta' ? ' na volta' : faltas.todayItem?.period === 'ida' ? ' na ida' : ''}` : trip.headline;
  const where = van?.lat != null && van?.lng != null ? `${van.lat},${van.lng}` : '';
  const rota = useRota(childId, !!van && !absent);
  const desenho = useMemo(() => rotaNoMapa(rota), [rota]);
  const [quemE, setQuemE] = useState('');
  const controls = useRef<{ recenter: () => void } | null>(null);
  const recenter = () => { controls.current?.recenter(); setAway(false); };

  const { l: libera } = useLiberacao(!!childId), preso = !!libera?.criancas.find(c => c.id === childId)?.falta;
  const quem = van && <QuemLeva foto={van.driverPhotoUrl && photoSrc(van.driverPhotoUrl)} nome={van.driverName} tipo={van.tipo} cor={van.cor} modelo={van.model} placa={van.plate} onAbre={van.cracha ? () => setQuemE(van.cracha!) : undefined}><span className="flex flex-wrap items-center gap-x-3 gap-y-0.5">{van.nota && <NotaMedia nota={van.nota} />}<SeloConta ok={van.verified} analise={van.analise} /></span></QuemLeva>;
  // A última viagem de hoje já terminou: a família pode dar a nota.
  const desceu = events.findIndex(e => e.title.startsWith('Desembarcou')), subiu = desceu === 0 ? events.find((e, i) => i > 0 && e.title.startsWith('Embarcou')) : undefined;
  return <div className="map-bg map-stage fixed inset-0 overflow-hidden">
    <LiveMap van={van ?? null} kid={kid} places={places} route={absent ? null : desenho ?? route} stops={absent ? undefined : rota?.stops} inset={inset} onAway={setAway} controls={controls} />

    <KidBar kids={kids as Kid[] | undefined} active={childId} onKid={id => { sessionStorage.setItem('elo.trajeto', String(id)); setChildId(id); }} onAll={onAll} />

    <div className="mapa-lado" style={{ bottom: inset + 14 }}>
      {away && (van || places.home || places.school) && <button onClick={recenter} className="recenter glass grid h-11 w-11 place-items-center rounded-full" aria-label="Centralizar no transporte" data-testid="button-recenter"><LocateFixed size={20} /></button>}
      <BotoesMapa mapa="pai" />
    </div>

    <div ref={sheet} className="sheet absolute inset-x-0 bottom-0 z-30 mx-auto max-w-[640px] rounded-t-[30px] px-5 pt-2.5 pb-[calc(env(safe-area-inset-bottom)+104px)] lado:pb-[calc(env(safe-area-inset-bottom)+22px)]" data-testid="sheet-van">
      <button onClick={() => setOpen(v => !v)} className="mx-auto mb-3 block h-[5px] w-10 rounded-full bg-foreground/20" aria-label={open ? 'Recolher' : 'Expandir'} />

      {van === undefined && childId !== null && <div className="space-y-3 py-2"><div className="skeleton h-6 w-2/3 rounded-lg" /><div className="skeleton h-4 w-1/2 rounded-lg" /></div>}
      {kids && kids.length === 0 && <div className="py-2"><p className="text-[22px] font-bold tracking-[-.02em]">Adicione seu filho</p><p className="mt-1 text-[15px] text-muted-foreground">Crie o perfil da criança para acompanhar a van.</p><Link href="/criancas" className="mt-4 block rounded-2xl bg-foreground py-4 text-center text-[16px] font-semibold text-background" data-testid="link-trajeto-add-child">Adicionar criança</Link></div>}

      {van === null && <div className="max-h-[52dvh] space-y-5 overflow-y-auto py-1">
        <div><p className="text-[22px] font-bold tracking-[-.02em]">Conectar {name ? `${name} ` : ''}ao transporte</p><p className="mt-1 text-[15px] text-muted-foreground">Digite o código de 6 letras do motorista ou cole o link que ele mandou.</p></div>
        <div className="flex gap-2"><input value={code} onChange={e => setCode(leCodigo(e.target.value))} placeholder="K7M2QX" className="min-w-0 flex-1 rounded-2xl bg-foreground/[.06] px-4 py-3.5 text-center text-[20px] font-bold tracking-[.3em] outline-none placeholder:text-foreground/25 focus:ring-2 focus:ring-primary/40" data-testid="input-van-code" /><button onClick={link} disabled={code.length !== 6} className="rounded-2xl bg-foreground px-5 text-[16px] font-semibold text-background disabled:opacity-30" data-testid="button-link-van">Conectar</button></div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        {childId !== null && <div className="rounded-2xl bg-foreground/[.04] px-4 pt-2"><p className="pt-1 text-[14px] font-semibold">Casa e escola</p><PlacesEditor childId={childId} places={places} onSaved={reload} /></div>}
      </div>}

      {van && preso && <div className="space-y-3 pb-1">{quem}<FaltaLiberar l={libera} /></div>}
      {van && !preso && <>
        <div className="flex items-center gap-3.5">
          <div className="sheet-face" dangerouslySetInnerHTML={{ __html: faceHtml(kid) }} />
          <div className="min-w-0 flex-1">
            <p className="text-[21px] font-bold leading-tight tracking-[-.025em]">{headline}</p>
            <p className="mt-0.5 flex items-center gap-1.5 truncate text-[15px] text-muted-foreground" data-testid="text-live">{live && mudo ? <><span className="h-2 w-2 shrink-0 rounded-full bg-[#e08a00]" /><span className="truncate">Sem sinal do motorista há {ago(van.locationAt!, now)}</span></> : live ? <><span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-[#12b5a2]" /><span className="truncate tabular-nums">{[kmh ? `${kmh} km/h` : 'parado agora', !onboard && van.saiuEm && `saiu às ${brHora(van.saiuEm)}`].filter(Boolean).join(' · ')}</span></> : <span className="truncate">{van.naGaragem ? 'O motorista já iniciou. Você recebe um aviso quando sair' : van.locationAt ? van.ultimaRua ? `Sem sinal há ${ago(van.locationAt, now)} · último lugar: ${van.ultimaRua}` : `Visto há ${ago(van.locationAt, now)}` : rota?.previsto ? `Passa até as ${rota.previsto.passa}. Avisamos na saída` : 'Aguardando o trajeto'}</span>}</p>
          </div>
        </div>
        {/* Antes de a criança subir, a placa e o motorista vêm primeiro. Depois, o caminho. */}{!onboard && subiu && <PedeNota key={subiu.id} viagem={subiu.id} nome={name} motorista={van.driverName} />}{!onboard && quem}
        {!absent && rota?.stops.length ? <LinhaRota rota={rota} kid={kid} tipo={van.tipo} /> : !absent && <DriverRoute van={van} events={events} places={places} route={route} live={live} kmh={kmh} now={now} />}
        {onboard && quem}
        {!absent && <Protecao van={van} kid={kid} rota={rota} live={live} subiu={events.find(e => e.title.startsWith('Embarcou'))?.time ?? null} />}
        <div className="mt-3 flex items-center gap-2 overflow-x-auto text-[13.5px] font-semibold [scrollbar-width:none]">
          {childId !== null && !onboard && <FaltaCard compact childId={childId} name={name} faltas={faltas} />}
        </div>
        {(!places.home || !places.school) && childId !== null && <div className="mt-4 rounded-2xl bg-foreground/[.04] px-4 pt-2"><p className="pt-1 text-[14px] font-semibold">Mostre casa e escola no mapa</p><PlacesEditor childId={childId} places={places} onSaved={reload} /></div>}
        <button onClick={() => setOpen(v => !v)} className="mt-3 flex min-h-[44px] w-full items-center justify-between border-t border-foreground/10 pt-2 text-[15px] font-semibold" data-testid="button-toggle-today"><span>Leituras de hoje</span><span className="flex items-center gap-1 text-muted-foreground">{events.length}{open ? <ChevronDown size={18} /> : <ChevronUp size={18} />}</span></button>
        {open && <div className="mt-3 max-h-[40dvh] space-y-4 overflow-y-auto lg:max-h-none">
          <NotaParadas rota={rota} />{where && <div className="grid grid-cols-2 gap-2">
          <a className="flex items-center justify-center gap-2 rounded-2xl bg-foreground py-3.5 text-[15px] font-semibold text-background" href={`https://www.google.com/maps/search/?api=1&query=${where}`} target="_blank" rel="noreferrer" data-testid="link-google-maps"><Navigation size={16} />Google Maps</a>
          <a className="flex items-center justify-center gap-2 rounded-2xl bg-foreground/[.07] py-3.5 text-[15px] font-semibold" href={`https://maps.apple.com/?ll=${where}&q=${encodeURIComponent('Transporte de ' + name)}`} target="_blank" rel="noreferrer" data-testid="link-apple-maps"><Navigation size={16} />Apple Maps</a>
        </div>}<Timeline events={events} />{places.home && places.school && childId !== null && <div className="border-t border-foreground/10 pt-1"><PlacesEditor childId={childId} places={places} onSaved={reload} /></div>}</div>}
      </>}
    </div>
    {quemE && <FichaMotorista cracha={quemE} onClose={() => setQuemE('')} />}
  </div>;
}

