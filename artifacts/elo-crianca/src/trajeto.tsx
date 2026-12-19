import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'wouter';
import { ChevronDown, ChevronUp, LocateFixed, Navigation } from 'lucide-react';
import { getListChildrenQueryKey, useListChildren } from '@workspace/api-client-react';
import { Badge, Button, Card, Field, Logo } from '@/components/elo-ui';

export type Van = { code: string; driverName: string; lat: number | null; lng: number | null; heading: number | null; speed: number | null; locationAt: string | null; trail?: [number, number][] };
export type Routine = { id: number; title: string; description: string; date: string; time: string; category: string };
export type Kid = { id: number; name: string; preferredName?: string | null; photoUrl?: string | null };

const GOOGLE_KEY = (import.meta.env.VITE_GOOGLE_MAPS_KEY as string | undefined) || '';
const MAP_STYLE = 'https://tiles.openfreemap.org/styles/positron';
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
  const load = useCallback(async () => {
    if (!childId) return;
    try {
      const [v, r] = await Promise.all([api<{ van: Van | null }>(`/children/${childId}/van`), api<Routine[]>(`/children/${childId}/routines`)]);
      setVan(v.van);
      const today = bahiaToday();
      setEvents(r.filter(item => item.date?.slice(0, 10) === today && item.category === 'transport').sort((a, b) => b.time.localeCompare(a.time)));
    } catch { /* mantém o último estado */ }
  }, [childId]);
  useEffect(() => { setVan(undefined); setEvents([]); load(); const t = setInterval(load, 4000); return () => clearInterval(t); }, [load]);
  return { van, events, reload: load };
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
  const headline = last ? (onboard ? `${name} está a bordo` : `${name} desembarcou às ${last.time}`) : live ? 'O transporte está a caminho' : van?.locationAt ? 'Sem sinal do transporte agora' : 'O transporte ainda não saiu';
  const kmh = van?.speed != null && van.speed > 0.5 ? Math.round(van.speed * 3.6) : 0;
  return { live, onboard, headline, kmh, last };
}

/* ------------------------------- Mapas ------------------------------- */
type MapApi = { update: (van: Van, kid?: Kid) => void; recenter: () => void; resize: () => void; destroy: () => void };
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
    const casing = new g.maps.Polyline({ map, strokeColor: '#ffffff', strokeOpacity: 1, strokeWeight: 9 });
    const line = new g.maps.Polyline({ map, strokeColor: '#0b1f1e', strokeOpacity: 1, strokeWeight: 5 });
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
    let follow = true; let first = true; let last: any = null;
    map.addListener('dragstart', () => { follow = false; o.onDrag(); });
    const focus = () => { if (!last) return; map.panTo(last); map.panBy(0, o.inset() / 2); };
    return {
      update(van, kid) {
        if (van.lat == null || van.lng == null) return;
        last = new g.maps.LatLng(van.lat, van.lng);
        face.el.innerHTML = faceHtml(kid); face.pos = last; face.draw();
        const path = (van.trail ?? []).map(([lat, lng]) => ({ lat, lng }));
        casing.setPath(path); line.setPath(path);
        if (first) { map.setZoom(16); first = false; focus(); } else if (follow) focus();
      },
      recenter() { follow = true; map.setZoom(16); focus(); },
      resize() { focus(); },
      destroy() { face.setMap(null); line.setMap(null); casing.setMap(null); },
    };
  });
}

/** Mapa vetorial OpenFreeMap (sem chave), desenhado com MapLibre. */
async function vectorMap(el: HTMLElement, o: Opts): Promise<MapApi> {
  const [ml, worker] = await Promise.all([import('maplibre-gl'), import('maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'), import('maplibre-gl/dist/maplibre-gl.css')]);
  ml.setWorkerUrl(worker.default);
  const map = new ml.Map({ container: el, style: MAP_STYLE, center: SALVADOR, zoom: 14.6, attributionControl: false, dragRotate: false, pitchWithRotate: false, touchPitch: false, interactive: o.interactive, fadeDuration: 0 });
  map.touchZoomRotate?.disableRotation();
  map.addControl(new ml.AttributionControl({ compact: true }), 'bottom-right');
  map.once('idle', () => el.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'));
  await new Promise<void>(resolve => (map.loaded() ? resolve() : map.once('load', () => resolve())));
  // Tons mais limpos, no estilo dos apps de mobilidade.
  for (const [id, prop, value] of [['background', 'background-color', '#eef1f3'], ['water', 'fill-color', '#cfe2ea']] as const) {
    try { if (map.getLayer(id)) map.setPaintProperty(id, prop, value); } catch { /* estilo pode mudar */ }
  }
  map.addSource('trail', { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [] } } });
  map.addLayer({ id: 'trail-casing', type: 'line', source: 'trail', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 10 } });
  map.addLayer({ id: 'trail-line', type: 'line', source: 'trail', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#0b1f1e', 'line-width': 5 } });
  const node = document.createElement('div');
  node.className = 'face-ml';
  const marker = new ml.Marker({ element: node, anchor: 'center' });
  let added = false; let follow = true; let html = '';
  let cur: [number, number] | null = null; let raf = 0;
  map.on('dragstart', (e: { originalEvent?: unknown }) => { if (e.originalEvent) { follow = false; o.onDrag(); } });
  const focus = (target: [number, number], duration = 1400) => map.easeTo({ center: target, padding: { top: 90, bottom: o.inset(), left: 0, right: 0 }, duration, zoom: Math.max(map.getZoom(), 15.6) });
  const glide = (from: [number, number], to: [number, number]) => {
    cancelAnimationFrame(raf);
    const start = performance.now(); const span = 3600;
    const step = (t: number) => {
      const k = Math.min(1, (t - start) / span);
      cur = [from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k];
      marker.setLngLat(cur);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  };
  return {
    update(van, kid) {
      const source = map.getSource('trail') as { setData: (d: unknown) => void } | undefined;
      source?.setData({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: (van.trail ?? []).map(([lat, lng]) => [lng, lat]) } });
      if (van.lat == null || van.lng == null) return;
      const next: [number, number] = [van.lng, van.lat];
      const face = faceHtml(kid);
      if (face !== html) { node.innerHTML = face; html = face; }
      if (!added) { marker.setLngLat(next).addTo(map); added = true; cur = next; map.jumpTo({ center: next, zoom: 15.8, padding: { top: 90, bottom: o.inset(), left: 0, right: 0 } }); return; }
      if (cur && (cur[0] !== next[0] || cur[1] !== next[1])) glide(cur, next);
      if (follow) focus(next, 3600);
    },
    recenter() { follow = true; if (cur) focus(cur, 900); },
    resize() { map.resize(); if (follow && cur) focus(cur, 600); },
    destroy() { cancelAnimationFrame(raf); map.remove(); },
  };
}

export function LiveMap({ van, kid, inset = 0, interactive = true, onAway, controls }: { van: Van | null; kid?: Kid; inset?: number; interactive?: boolean; onAway?: (away: boolean) => void; controls?: React.MutableRefObject<{ recenter: () => void } | null> }) {
  const box = useRef<HTMLDivElement>(null);
  const handle = useRef<MapApi | null>(null);
  const latest = useRef({ van, kid, inset });
  latest.current = { van, kid, inset };
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!box.current) return;
    let cancelled = false;
    const el = box.current;
    const opts: Opts = { onDrag: () => onAway?.(true), inset: () => latest.current.inset, interactive };
    const done = (m: MapApi) => { if (cancelled) { m.destroy(); return; } handle.current = m; setReady(true); if (latest.current.van) m.update(latest.current.van, latest.current.kid); };
    const fallback = () => vectorMap(el, opts).then(done).catch(() => undefined);
    if (GOOGLE_KEY) googleMap(el, opts).then(done).catch(fallback); else fallback();
    return () => { cancelled = true; handle.current?.destroy(); handle.current = null; };
  }, [interactive]);

  useEffect(() => { if (van) handle.current?.update(van, kid); }, [van, kid, ready]);
  useEffect(() => { handle.current?.resize(); }, [inset]);
  useEffect(() => {
    const r = () => handle.current?.resize();
    window.addEventListener('resize', r);
    return () => window.removeEventListener('resize', r);
  }, []);
  if (controls) controls.current = { recenter: () => { handle.current?.recenter(); onAway?.(false); } };

  return <div className="absolute inset-0 bg-[#eef1f3]" data-testid="map-van"><div ref={box} className="h-full w-full" /></div>;
}

/* ------------------------------ Trajeto ------------------------------ */
function Timeline({ events }: { events: Routine[] }) {
  if (!events.length) return <p className="text-[15px] text-muted-foreground">Nenhum embarque registrado hoje.</p>;
  return <ol className="space-y-0">{events.map((item, i) => {
    const board = item.title.startsWith('Embarcou');
    return <li key={item.id} className="relative flex gap-3.5 pb-4 last:pb-0">
      {i < events.length - 1 && <span className="absolute left-[7px] top-5 h-[calc(100%-12px)] w-px bg-foreground/12" />}
      <span className={`mt-1.5 h-[15px] w-[15px] shrink-0 rounded-full border-[3px] ${board ? 'border-primary bg-white' : 'border-foreground bg-white'}`} />
      <div className="min-w-0 flex-1"><p className="flex items-baseline justify-between gap-3 text-[15px] font-semibold"><span>{item.title}</span><span className="tabular-nums text-[15px] font-semibold text-foreground/70">{item.time}</span></p><p className="truncate text-[13px] text-muted-foreground">{item.description}</p></div>
    </li>;
  })}</ol>;
}

export function TrajetoView() {
  const { data: kids } = useListChildren({ query: { queryKey: getListChildrenQueryKey() } });
  const [childId, setChildId] = useState<number | null>(null);
  useEffect(() => { if (kids?.length && childId === null) setChildId(kids[0].id); }, [kids, childId]);
  const { van, events, reload } = useChildVan(childId);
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

  return <div className="fixed inset-0 overflow-hidden bg-[#eef1f3]">
    <LiveMap van={van ?? null} kid={kid} inset={inset} onAway={setAway} controls={controls} />

    <div className="pointer-events-none absolute inset-x-0 top-0 z-20 px-4 pt-[max(14px,env(safe-area-inset-top))]">
      <div className="pointer-events-auto flex items-center gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
        <Link href="/" className="glass grid h-11 w-11 shrink-0 place-items-center rounded-full" aria-label="Voltar ao início" data-testid="link-trajeto-home"><svg viewBox="0 0 64 34" width="26" height="14" fill="none"><circle cx="16" cy="17" r="13" stroke="#0b1f1e" strokeWidth="5"/><circle cx="48" cy="17" r="13" stroke="#0b1f1e" strokeWidth="5"/></svg></Link>
        {kids?.map(item => { const active = item.id === childId; return <button key={item.id} onClick={() => setChildId(item.id)} className={`glass flex h-11 shrink-0 items-center gap-2 rounded-full pl-1.5 pr-4 text-[15px] font-semibold transition ${active ? '!bg-foreground text-background' : 'text-foreground'}`} data-testid={`button-child-${item.id}`}><Face kid={item as Kid} size={32} />{item.preferredName || item.name}</button>; })}
      </div>
    </div>

    {away && van && <button onClick={recenter} className="glass absolute right-4 z-20 grid h-12 w-12 place-items-center rounded-full" style={{ bottom: inset + 14 }} aria-label="Centralizar no transporte" data-testid="button-recenter"><LocateFixed size={20} /></button>}

    <div ref={sheet} className="sheet absolute inset-x-0 bottom-0 z-30 mx-auto max-w-[640px] rounded-t-[30px] px-5 pt-2.5 pb-[calc(env(safe-area-inset-bottom)+104px)]" data-testid="sheet-van">
      <button onClick={() => setOpen(v => !v)} className="mx-auto mb-3 block h-[5px] w-10 rounded-full bg-foreground/20" aria-label={open ? 'Recolher' : 'Expandir'} />

      {van === undefined && childId !== null && <div className="space-y-3 py-2"><div className="skeleton h-6 w-2/3 rounded-lg" /><div className="skeleton h-4 w-1/2 rounded-lg" /></div>}
      {kids && kids.length === 0 && <div className="py-2"><p className="text-[22px] font-bold tracking-[-.02em]">Adicione seu filho</p><p className="mt-1 text-[15px] text-muted-foreground">Crie o perfil da criança para acompanhar a van.</p><Link href="/criancas" className="mt-4 block rounded-2xl bg-foreground py-4 text-center text-[16px] font-semibold text-background" data-testid="link-trajeto-add-child">Adicionar criança</Link></div>}

      {van === null && <div className="max-h-[52dvh] space-y-5 overflow-y-auto py-1">
        <div><p className="text-[22px] font-bold tracking-[-.02em]">Conectar {name ? `${name} ` : ''}ao transporte</p><p className="mt-1 text-[15px] text-muted-foreground">Digite o código de 6 letras que a empresa de transporte enviou.</p></div>
        <div className="flex gap-2"><input value={code} onChange={e => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} maxLength={6} placeholder="K7M2QX" className="min-w-0 flex-1 rounded-2xl bg-foreground/[.06] px-4 py-3.5 text-center text-[20px] font-bold tracking-[.3em] outline-none placeholder:text-foreground/25 focus:ring-2 focus:ring-primary/40" data-testid="input-van-code" /><button onClick={link} disabled={code.length !== 6} className="rounded-2xl bg-foreground px-5 text-[16px] font-semibold text-background disabled:opacity-30" data-testid="button-link-van">Conectar</button></div>
        {error && <p className="text-sm text-destructive">{error}</p>}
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
            <p className="mt-0.5 truncate text-[15px] text-muted-foreground">Transporte escolar · Código {van.code}</p>
          </div>
        </div>
        <div className="mt-3.5 flex flex-wrap gap-2 text-[13px] font-semibold">
          <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 ${live ? 'bg-primary/15 text-[#0f7f72]' : 'bg-foreground/[.06] text-muted-foreground'}`}><span className={`h-2 w-2 rounded-full ${live ? 'bg-primary animate-pulse' : 'bg-muted-foreground/50'}`} />{live ? 'Ao vivo' : 'Sem sinal'}</span>
          {live && <span className="rounded-full bg-foreground px-3 py-1.5 tabular-nums text-background">{kmh} km/h</span>}
          {van.locationAt && <span className="rounded-full bg-foreground/[.06] px-3 py-1.5 tabular-nums text-muted-foreground">atualizado há {ago(van.locationAt, now)}</span>}
        </div>
        {where && <div className="mt-4 grid grid-cols-2 gap-2">
          <a className="flex items-center justify-center gap-2 rounded-2xl bg-foreground py-3.5 text-[15px] font-semibold text-background" href={`https://www.google.com/maps/search/?api=1&query=${where}`} target="_blank" rel="noreferrer" data-testid="link-google-maps"><Navigation size={16} />Google Maps</a>
          <a className="flex items-center justify-center gap-2 rounded-2xl bg-foreground/[.07] py-3.5 text-[15px] font-semibold" href={`https://maps.apple.com/?ll=${where}&q=${encodeURIComponent('Transporte de ' + name)}`} target="_blank" rel="noreferrer" data-testid="link-apple-maps"><Navigation size={16} />Apple Maps</a>
        </div>}
        <button onClick={() => setOpen(v => !v)} className="mt-4 flex w-full items-center justify-between border-t border-foreground/10 pt-3.5 text-[15px] font-semibold" data-testid="button-toggle-today"><span>Hoje · {name}</span><span className="flex items-center gap-1 text-muted-foreground">{events.length} {events.length === 1 ? 'registro' : 'registros'}{open ? <ChevronDown size={18} /> : <ChevronUp size={18} />}</span></button>
        {open && <div className="mt-3 max-h-[34dvh] overflow-y-auto"><Timeline events={events} /></div>}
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
