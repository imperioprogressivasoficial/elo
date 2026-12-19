import { useCallback, useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useParams } from 'wouter';
import { getListChildrenQueryKey, useListChildren } from '@workspace/api-client-react';
import { Badge, Button, Card, Field, Logo } from '@/components/elo-ui';

type Van = { code: string; driverName: string; lat: number | null; lng: number | null; heading: number | null; speed: number | null; locationAt: string | null; trail?: [number, number][] };
type Routine = { id: number; title: string; description: string; date: string; time: string; category: string };
type Kid = { id: number; name: string; preferredName?: string | null; photoUrl?: string | null };

const GOOGLE_KEY = (import.meta.env.VITE_GOOGLE_MAPS_KEY as string | undefined) || '';

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api${path}`, { credentials: 'include', headers: { 'Content-Type': 'application/json' }, ...init });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error((data as { error?: string }).error || 'Não foi possível concluir');
  return data as T;
}

function ago(iso: string | null, nowMs: number) {
  if (!iso) return null;
  const seconds = Math.max(0, Math.round((nowMs - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return `${seconds} s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min`;
  return `${Math.floor(seconds / 3600)} h`;
}

const esc = (value: string) => value.replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] as string));
const photoSrc = (path?: string | null) => (path ? (path.startsWith('/objects/') ? `/api/storage${path}` : path) : '');

/** Marcador com o rostinho da criança e um selo de van. */
function faceHtml(kid?: Kid) {
  const name = kid?.preferredName || kid?.name || '';
  const src = photoSrc(kid?.photoUrl);
  const inner = src ? `<img src="${esc(src)}" alt="">` : `<span>${esc(name.slice(0, 1).toUpperCase() || '•')}</span>`;
  return `<div class="face"><i></i><div class="ph">${inner}</div><b><svg viewBox="0 0 32 32" width="14" height="14"><rect x="3" y="8" width="26" height="15" rx="4" fill="#fff"/><rect x="6" y="11" width="6" height="5" rx="1.2" fill="#154059"/><rect x="14" y="11" width="6" height="5" rx="1.2" fill="#154059"/><rect x="22" y="11" width="5" height="5" rx="1.2" fill="#154059"/></svg></b></div>`;
}

/* ----------------------------- Google Maps ----------------------------- */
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
  { elementType: 'geometry', stylers: [{ color: '#f2f5f7' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#ffffff' }] },
  { featureType: 'road.arterial', elementType: 'labels.text.fill', stylers: [{ color: '#7b8a96' }] },
  { featureType: 'water', stylers: [{ color: '#cfe6ef' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#5f6f7b' }] },
];

type MapApi = { update: (van: Van, kid?: Kid) => void; recenter: () => void; destroy: () => void };

function googleMap(el: HTMLElement, onDrag: () => void): Promise<MapApi> {
  return loadGoogle().then(g => {
    const map = new g.maps.Map(el, { center: { lat: -12.9714, lng: -38.5014 }, zoom: 15, disableDefaultUI: true, gestureHandling: 'greedy', styles: GOOGLE_STYLE, clickableIcons: false });
    new g.maps.TrafficLayer().setMap(map);
    const line = new g.maps.Polyline({ map, strokeColor: '#154059', strokeOpacity: 0.85, strokeWeight: 5 });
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
    map.addListener('dragstart', () => { follow = false; onDrag(); });
    return {
      update(van, kid) {
        if (van.lat == null || van.lng == null) return;
        last = new g.maps.LatLng(van.lat, van.lng);
        face.el.innerHTML = faceHtml(kid); face.pos = last; face.draw();
        line.setPath((van.trail ?? []).map(([lat, lng]) => ({ lat, lng })));
        if (first) { map.setZoom(16); map.setCenter(last); map.panBy(0, el.clientHeight * 0.24); first = false; } else if (follow) { map.panTo(last); map.panBy(0, el.clientHeight * 0.24); }
      },
      recenter() { follow = true; if (last) { map.setZoom(16); map.panTo(last); map.panBy(0, el.clientHeight * 0.24); } },
      destroy() { face.setMap(null); line.setMap(null); },
    };
  });
}

/* ------------------------ OpenStreetMap (sem chave) ------------------------ */
function leafletMap(el: HTMLElement, onDrag: () => void): MapApi {
  const map = L.map(el, { zoomControl: false }).setView([-12.9714, -38.5014], 15);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, className: 'map-tiles', attribution: '&copy; OpenStreetMap' }).addTo(map);
  const line = L.polyline([], { color: '#154059', weight: 5, opacity: 0.85 }).addTo(map);
  let marker: L.Marker | null = null; let follow = true; let html = '';
  // Mantém a van na parte de cima, acima da folha de informações.
  const shifted = (pos: L.LatLngExpression) => map.unproject(map.project(pos, map.getZoom()).add([0, el.clientHeight * 0.24]), map.getZoom());
  map.on('dragstart', () => { follow = false; onDrag(); });
  return {
    update(van, kid) {
      if (van.lat == null || van.lng == null) return;
      const pos: L.LatLngExpression = [van.lat, van.lng];
      line.setLatLngs(van.trail ?? []);
      const next = faceHtml(kid);
      if (!marker) { marker = L.marker(pos, { icon: L.divIcon({ className: 'van-marker', html: next, iconSize: [60, 60], iconAnchor: [30, 30] }), keyboard: false }).addTo(map); html = next; map.setView(pos, 16); map.setView(shifted(pos), 16); return; }
      if (next !== html) { marker.setIcon(L.divIcon({ className: 'van-marker', html: next, iconSize: [60, 60], iconAnchor: [30, 30] })); html = next; }
      marker.setLatLng(pos);
      if (follow) map.panTo(shifted(pos), { animate: true, duration: 1.2 });
    },
    recenter() { follow = true; if (marker) map.setView(shifted(marker.getLatLng()), 16, { animate: true }); },
    destroy() { map.remove(); },
  };
}

function LiveMap({ van, kid, children }: { van: Van; kid?: Kid; children?: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const api = useRef<MapApi | null>(null);
  const [away, setAway] = useState(false);
  const latest = useRef({ van, kid });
  latest.current = { van, kid };

  useEffect(() => {
    if (!box.current) return;
    let cancelled = false;
    const el = box.current;
    const ready = (m: MapApi) => { if (cancelled) { m.destroy(); return; } api.current = m; m.update(latest.current.van, latest.current.kid); };
    if (GOOGLE_KEY) googleMap(el, () => setAway(true)).then(ready).catch(() => ready(leafletMap(el, () => setAway(true))));
    else ready(leafletMap(el, () => setAway(true)));
    return () => { cancelled = true; api.current?.destroy(); api.current = null; };
  }, []);

  useEffect(() => { api.current?.update(van, kid); }, [van, kid]);

  return <div className="relative h-[calc(100dvh-220px)] min-h-[560px] overflow-hidden rounded-[34px] border border-white/70 shadow-[0_30px_70px_-30px_rgba(21,64,89,.45)]">
    <div ref={box} className="absolute inset-0 z-0 bg-muted" data-testid="map-van" />
    {away && <button onClick={() => { api.current?.recenter(); setAway(false); }} className="glass absolute right-4 top-4 z-[500] rounded-full px-4 py-2 text-xs font-bold" data-testid="button-recenter">Centralizar</button>}
    {children}
  </div>;
}

export function TrajetoView() {
  const { data: kids } = useListChildren({ query: { queryKey: getListChildrenQueryKey() } });
  const [childId, setChildId] = useState<number | null>(null);
  const [van, setVan] = useState<Van | null | undefined>(undefined);
  const [events, setEvents] = useState<Routine[]>([]);
  const [now, setNow] = useState(Date.now());
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [driver, setDriver] = useState('');
  const [created, setCreated] = useState<Van | null>(null);

  useEffect(() => { if (kids?.length && childId === null) setChildId(kids[0].id); }, [kids, childId]);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);

  const load = useCallback(async () => {
    if (childId === null) return;
    try {
      const [v, r] = await Promise.all([api<{ van: Van | null }>(`/children/${childId}/van`), api<Routine[]>(`/children/${childId}/routines`)]);
      setVan(v.van);
      const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bahia' }).format(new Date());
      setEvents(r.filter(item => item.date?.slice(0, 10) === today && item.category === 'transport').sort((a, b) => b.time.localeCompare(a.time)));
    } catch { /* mantém o último estado */ }
  }, [childId]);
  useEffect(() => { setVan(undefined); setEvents([]); load(); const t = setInterval(load, 4000); return () => clearInterval(t); }, [load]);

  const link = async () => {
    setError('');
    try { await api(`/children/${childId}/van`, { method: 'PUT', body: JSON.stringify({ code }) }); setCode(''); load(); } catch (e) { setError((e as Error).message); }
  };
  const createVan = async () => {
    setError('');
    try { setCreated(await api<Van>('/vans', { method: 'POST', body: JSON.stringify({ driverName: driver }) })); } catch (e) { setError((e as Error).message); }
  };

  const kid = kids?.find(item => item.id === childId) as Kid | undefined;
  const name = kid?.preferredName || kid?.name || '';
  const live = van?.locationAt ? now - new Date(van.locationAt).getTime() < 60_000 : false;
  const kmh = van?.speed != null && van.speed > 0.5 ? Math.round(van.speed * 3.6) : 0;
  const lastEvent = events[0];
  const onboard = lastEvent?.title === 'Embarcou na van';
  const headline = lastEvent ? (onboard ? `${name} está na van` : `${name} desembarcou às ${lastEvent.time}`) : live ? 'A van está a caminho' : van?.locationAt ? 'Sem sinal da van' : 'A van ainda não saiu';
  const where = van?.lat != null && van?.lng != null ? `${van.lat},${van.lng}` : '';

  return <div className="stagger">
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div><p className="font-data text-[11px] uppercase tracking-[.18em] text-primary">trajeto ao vivo</p><h1 className="font-display text-3xl font-extrabold tracking-[-.04em] md:text-4xl">Onde está a van</h1></div>
      <div className="flex gap-2">{kids?.map(item => <button key={item.id} onClick={() => setChildId(item.id)} className={`rounded-full border px-4 py-2 text-sm font-semibold transition-colors ${item.id === childId ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card'}`} data-testid={`button-child-${item.id}`}>{item.preferredName || item.name}</button>)}</div>
    </div>

    {van === undefined && <Card><p className="text-sm text-muted-foreground">Carregando…</p></Card>}

    {van === null && <div className="grid gap-5 lg:grid-cols-2">
      <Card>
        <h2 className="font-display text-xl font-bold">Conectar {name ? `${name} ` : ''}à van</h2>
        <p className="mt-1 text-sm text-muted-foreground">Digite o código de 6 letras que o motorista ou a empresa de transporte enviou.</p>
        <div className="mt-4 space-y-3"><Field label="Código da van" value={code} onChange={e => setCode(e.target.value.toUpperCase())} maxLength={6} placeholder="Ex.: K7M2QX" data-testid="input-van-code" /><Button onClick={link} disabled={code.length !== 6} data-testid="button-link-van">Conectar</Button>{error && <p className="text-sm text-destructive">{error}</p>}</div>
      </Card>
      <Card>
        <h2 className="font-display text-xl font-bold">Sou da empresa de transporte</h2>
        <p className="mt-1 text-sm text-muted-foreground">Cadastre a van, passe o link ao motorista e o código aos pais. O motorista não paga e não precisa de conta.</p>
        {!created ? <div className="mt-4 space-y-3"><Field label="Nome do motorista" value={driver} onChange={e => setDriver(e.target.value)} placeholder="Ex.: Seu João" data-testid="input-driver-name" /><Button variant="secondary" onClick={createVan} disabled={!driver.trim()} data-testid="button-create-van">Cadastrar van</Button></div>
          : <div className="mt-4 space-y-3 rounded-xl bg-accent p-4 text-sm"><p>Código da van: <b className="font-data text-lg tracking-widest" data-testid="text-van-code">{created.code}</b></p><p className="break-all">Link do motorista:<br /><b>{window.location.origin}{import.meta.env.BASE_URL.replace(/\/$/, '')}/motorista/{created.code}</b></p></div>}
      </Card>
    </div>}

    {van && <LiveMap van={van} kid={kid}>
      {van.lat == null && <div className="glass absolute inset-x-4 top-4 z-[500] rounded-2xl p-4 text-sm font-semibold">Aguardando o motorista iniciar o trajeto.</div>}
      <div className="glass-sheet absolute inset-x-0 bottom-0 z-[500] max-h-[50%] overflow-y-auto rounded-t-[32px] p-5 pb-28" data-testid="sheet-van">
        <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-foreground/15" />
        <div className="flex items-center gap-3.5">
          <div className="sheet-face" dangerouslySetInnerHTML={{ __html: faceHtml(kid) }} />
          <div className="min-w-0 flex-1">
            <p className="font-display text-[18px] font-extrabold leading-tight tracking-[-.03em]">{headline}</p>
            <p className="mt-0.5 truncate text-[13px] text-muted-foreground">Motorista {van.driverName}</p>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-2 text-xs font-bold">
          <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 ${live ? 'bg-primary/15 text-primary' : 'bg-foreground/[.06] text-muted-foreground'}`}><span className={`h-2 w-2 rounded-full ${live ? 'bg-primary animate-pulse' : 'bg-muted-foreground/50'}`} />{live ? 'Ao vivo' : 'Sem sinal'}</span>
          {live && <span className="rounded-full bg-foreground px-3 py-1.5 text-background">{kmh} km/h</span>}
          {van.locationAt && <span className="rounded-full bg-foreground/[.06] px-3 py-1.5 text-muted-foreground">atualizado há {ago(van.locationAt, now)}</span>}
        </div>
        {where && <div className="mt-4 grid grid-cols-2 gap-2">
          <a className="rounded-2xl bg-foreground/[.06] px-3 py-3 text-center text-[13px] font-bold" href={`https://www.google.com/maps/search/?api=1&query=${where}`} target="_blank" rel="noreferrer" data-testid="link-google-maps">Google Maps</a>
          <a className="rounded-2xl bg-foreground/[.06] px-3 py-3 text-center text-[13px] font-bold" href={`https://maps.apple.com/?ll=${where}&q=${encodeURIComponent('Van de ' + name)}`} target="_blank" rel="noreferrer" data-testid="link-apple-maps">Apple Maps</a>
        </div>}
        <div className="mt-5 border-t border-foreground/10 pt-4">
          <p className="mb-3 font-data text-[10px] uppercase tracking-[.16em] text-muted-foreground">hoje · {name}</p>
          {events.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum embarque registrado hoje.</p> : <ol className="relative space-y-3 border-l-2 border-primary/30 pl-4">{events.map(item => <li key={item.id} className="relative text-sm"><span className="absolute -left-[22px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-card bg-primary" /><span className="font-data text-xs text-primary">{item.time}</span> <span className="ml-1 font-semibold">{item.title}</span><span className="block text-xs text-muted-foreground">{item.description}</span></li>)}</ol>}
        </div>
      </div>
    </LiveMap>}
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
        <div><p className="font-data text-[11px] uppercase tracking-[.18em] text-primary">app do motorista · gratuito</p><h1 className="font-display text-3xl font-extrabold tracking-[-.04em]">Olá, {info.van.driverName}.</h1></div>
        <Card>
          <p className="text-sm text-muted-foreground">{status}</p>
          <Button className="mt-4 w-full !py-4 !text-base" variant={sharing ? 'secondary' : 'primary'} onClick={sharing ? stop : start} data-testid="button-toggle-share">{sharing ? 'Encerrar trajeto' : 'Iniciar trajeto'}</Button>
          <p className="mt-3 text-xs text-muted-foreground">Mantenha esta tela aberta durante o trajeto. Os pais veem a van no mapa.</p>
        </Card>
        <div className="space-y-3">
          <p className="font-data text-[10px] uppercase tracking-[.16em] text-muted-foreground">crianças da van</p>
          {info.children.length === 0 && <Card><p className="text-sm text-muted-foreground">Nenhuma criança conectada a esta van ainda. Os pais conectam usando o código <b className="font-data">{info.van.code}</b>.</p></Card>}
          {info.children.map(kid => <Card key={kid.id}><div className="flex items-center justify-between gap-3"><p className="font-display text-lg font-bold">{kid.name}</p>{done[kid.id] && <Badge tone="good">{done[kid.id]}</Badge>}</div><div className="mt-3 grid grid-cols-2 gap-2"><Button onClick={() => register(kid.id, 'board')} data-testid={`button-board-${kid.id}`}>Embarcou</Button><Button variant="secondary" onClick={() => register(kid.id, 'alight')} data-testid={`button-alight-${kid.id}`}>Desembarcou</Button></div></Card>)}
        </div>
      </>}
    </div>
  </div>;
}
