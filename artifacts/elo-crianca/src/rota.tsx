import { desliza as andaMarca, lugarNoMapa, paraVan, ritmo, rostos3d, van3d } from '@/mapa3d';
import type { Veiculo } from '@/veiculo';
import { tocar } from '@/som';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Map as MlMap, Marker } from 'maplibre-gl';
import { ArrowUp, Building2, Check, CornerUpLeft, CornerUpRight, GraduationCap, House, List, LocateFixed, MapPinOff, MoveUpLeft, MoveUpRight, Navigation, Phone, RotateCw, Undo2, Volume2, VolumeX, WifiOff, X } from 'lucide-react';
import { telHref } from '@/ficha';
import { BotaoCamadas, ligaCamadas } from '@/camadas';
import { api, isDark, photoSrc } from '@/trajeto';
import { fatia, km, loadPlan, mins, type LL, type Plan, type Step, type Stop } from '@/rota-dados';
import { BotoesMapa, ligaGiro } from '@/giro';
import { inclinacao, ligaRelevo } from '@/relevo';
import { Desliza } from '@/desliza';
import './rota.css';

export { km, loadPlan, mins, type Plan };

export type Fix = { lat: number; lng: number; heading: number | null; speed: number | null };
export type RouteKid = { id: number; name: string; photoUrl?: string | null; last: { type: 'board' | 'alight'; time: string } | null; ficha?: { phone?: string | null; allergies?: string | null } | null };

const dist = (a: LL, b: LL) => { const x = (b[1] - a[1]) * Math.cos(((a[0] + b[0]) / 2) * Math.PI / 180); return Math.hypot(x, b[0] - a[0]) * 111320; };
const course = (a: LL, b: LL) => (Math.atan2((b[1] - a[1]) * Math.cos(a[0] * Math.PI / 180), b[0] - a[0]) * 180 / Math.PI + 360) % 360;
const spoken = (m: number) => (m < 950 ? `${Math.max(10, Math.round(m / 10) * 10)} metros` : `${(m / 1000).toFixed(1).replace('.', ',').replace(',0', '')} quilômetros`);

/** Prepara a rota: distância acumulada de cada ponto e onde fica cada manobra. */
function measure(plan: Plan | null) {
  const coords = plan?.route?.coords ?? [];
  const acc = [0]; for (let i = 1; i < coords.length; i++) acc.push(acc[i - 1] + dist(coords[i - 1], coords[i]));
  let from = 0;
  const steps = (plan?.route?.steps ?? []).map(step => {
    let best = from, d = Infinity;
    for (let i = from; i < coords.length; i++) { const x = dist(coords[i], step.at); if (x < d - 0.01) { d = x; best = i; } if (d < 3 && x > 200) break; }
    from = best; return { ...step, pos: acc[best] ?? 0 };
  });
  return { coords, acc, steps, total: acc[acc.length - 1] ?? 0 };
}
type Line = ReturnType<typeof measure>;
/** Encaixa a posição na rota, olhando perto de onde o veículo já estava. */
function snap(line: Line, at: LL, near: number) {
  let out = { along: near, off: Infinity, point: at, heading: 0 };
  for (let i = 1; i < line.coords.length; i++) {
    if (line.acc[i] < near - 120) continue; if (line.acc[i - 1] > near + 900) break;
    const a = line.coords[i - 1], b = line.coords[i], k = Math.cos(at[0] * Math.PI / 180);
    const vx = (b[1] - a[1]) * k, vy = b[0] - a[0], len = vx * vx + vy * vy || 1e-12;
    const t = Math.max(0, Math.min(1, (((at[1] - a[1]) * k) * vx + (at[0] - a[0]) * vy) / len));
    const p: LL = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], d = dist(p, at);
    if (d < out.off) out = { along: line.acc[i - 1] + (line.acc[i] - line.acc[i - 1]) * t, off: d, point: p, heading: course(a, b) };
  }
  return out;
}
function pointAt(line: Line, along: number): { point: LL; heading: number; i: number } {
  let i = 1; while (i < line.acc.length - 1 && line.acc[i] < along) i++;
  const a = line.coords[i - 1], b = line.coords[i] ?? a, seg = (line.acc[i] ?? 0) - line.acc[i - 1];
  const t = seg > 0 ? Math.max(0, Math.min(1, (along - line.acc[i - 1]) / seg)) : 0;
  return { point: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], heading: course(a, b), i };
}

function Turn({ step, size = 34 }: { step?: Step; size?: number }) {
  const p = { size, strokeWidth: 2.6 };
  if (!step) return <Navigation {...p} />;
  if (step.type === 'arrive') return step.text.startsWith('Chegada') ? <GraduationCap {...p} /> : <House {...p} />;
  if (step.type.includes('roundabout') || step.type === 'rotary') return <RotateCw {...p} />;
  const m = step.modifier ?? '';
  if (m === 'uturn') return <Undo2 {...p} />;
  if (m.startsWith('slight') || step.type === 'fork') return m.includes('left') ? <MoveUpLeft {...p} /> : m.includes('right') ? <MoveUpRight {...p} /> : <ArrowUp {...p} />;
  if (m.includes('left')) return <CornerUpLeft {...p} />;
  if (m.includes('right')) return <CornerUpRight {...p} />;
  return <ArrowUp {...p} />;
}

const horaEm = (s: number) => new Date(Date.now() + s * 1000).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Bahia' });
let pulados: { code: string; way: string; t: number; ids: number[] } = { code: '', way: '', t: 0, ids: [] };
/** Navegação do motorista dentro do ELO: paradas em ordem, curva a curva com voz, sem sair do app. */
export default function RotaPage({ code, tipo, cor, trajeto = null, badge, way, onWay, fix, kids, dito, semNet, onManual, onDesfaz, onAtraso, onEncerrar, onClose } : { semNet?: boolean; /** Todos entregues: encerra daqui mesmo. */ onEncerrar?: () => void; code: string; tipo?: Veiculo; cor?: string | null; trajeto?: { id: number; texto: string } | null; badge?: string; way: 'ida' | 'volta'; onWay: (w: 'ida' | 'volta') => void; fix: Fix | null; kids: RouteKid[]; /** Quem acabou de embarcar ou descer: a voz fala o nome. */ dito?: string | null; /** Devolve quem foi registrado. */ onManual: (ids: number[], type: 'board' | 'alight') => Promise<number[]>; onDesfaz: (id: number) => Promise<void>; onAtraso?: (min: number) => Promise<boolean>; onClose: () => void }) {
  const [plan, setPlan] = useState<Plan | null>(null);
  const [error, setError] = useState(''), [falhas, setFalhas] = useState(0);
  const [busy, setBusy] = useState(false);
  const [list, setList] = useState(false);
  // Fechar e abrir esta tela não perde nada: quem não apareceu continua fora da rota enquanto o trajeto for o mesmo.
  const [skipped, setSkipped] = useState<number[]>(() => (pulados.code === code && pulados.way === way && pulados.t === (trajeto?.id ?? 0) ? pulados.ids : []));
  useEffect(() => { pulados = { code, way, t: trajeto?.id ?? 0, ids: skipped }; }, [code, way, skipped, trajeto?.id]);
  const [first, setFirst] = useState<string | undefined>();
  const [muted, setMuted] = useState(() => { try { return localStorage.getItem('elo.voz') === '0'; } catch { return false; } });
  const [free, setFree] = useState(false);
  const [along, setAlong] = useState(0);
  const line = useMemo(() => measure(plan), [plan]);
  const live = useRef({ line, along: 0, off: 0, last: 0, fix, plan, free: false, muted, way, skipped, first }); Object.assign(live.current, { line, fix, plan, free, muted, way, skipped, first });
  const seq = useRef(0);

  const load = useCallback(async () => {
    const id = ++seq.current; const s = live.current; s.last = Date.now(); setBusy(true);
    try {
      const next = await loadPlan(code, { lat: s.fix?.lat, lng: s.fix?.lng, sentido: s.way, primeiro: s.first, pular: s.skipped.join(',') });
      if (id !== seq.current) return;
      s.along = 0; s.off = 0; setAlong(0); said.current = ''; setPlan(next); setError('');
    } catch (e) { if (id === seq.current) { setFalhas(n => n + 1); setError(e instanceof TypeError ? 'Sem internet. A rota volta quando a conexão voltar.' : (e as Error).message); } }
    if (id === seq.current) setBusy(false);
  }, [code]);
  // Recalcula quando alguém embarca ou desce, muda o sentido, pula ou escolhe outra parada.
  const sig = kids.map(k => `${k.id}${k.last?.type ?? '-'}`).join();
  const choice = `${way}|${skipped.join()}|${first}|${sig}|${fix ? 1 : 0}`;
  useEffect(() => { load(); }, [choice, load]);
  useEffect(() => { if (!error) return; const t = window.setTimeout(load, 8000); window.addEventListener('online', load); return () => { window.clearTimeout(t); window.removeEventListener('online', load); }; }, [error, falhas, load]);

  const stops = plan?.stops ?? [];
  const target = stops[0];
  const targetPos = useMemo(() => line.steps.find(s => s.type === 'arrive' && s.leg === 0)?.pos ?? 0, [line]);

  /* ---------- mapa ---------- */
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MlMap | null>(null);
  const lib = useRef<typeof import('maplibre-gl') | null>(null);
  const car = useRef<Marker | null>(null);
  const pins = useRef<Marker[]>([]);
  const ready = useRef(false), aBordo = useRef('');
  // Rosto de quem está a bordo, em cima da van.
  const rostos = rostos3d(kids.filter(k => k.last?.type === 'board').map(k => ({ name: k.name, src: photoSrc(k.photoUrl) })));
  useEffect(() => { aBordo.current = rostos; const el = car.current?.getElement(); if (!el) return; el.querySelector('.m3-rosto')?.remove(); el.insertAdjacentHTML('beforeend', rostos); }, [rostos]);
  const draw = useCallback(() => {
    const m = map.current, ml = lib.current; if (!m || !ml || !ready.current) return;
    const { line: l, along: at } = live.current;
    const feature = (coords: LL[]) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: coords.map(([y, x]) => [x, y]) } });
    if (!l.coords.length) return;
    const here = pointAt(l, at);
    (m.getSource('ahead') as unknown as { setData: (d: unknown) => void })?.setData(feature([here.point, ...l.coords.slice(here.i)]));
    (m.getSource('done') as unknown as { setData: (d: unknown) => void })?.setData(feature([...l.coords.slice(0, here.i), here.point]));
    const total = live.current.plan?.route?.distance ?? 0, ja = total ? at / Math.max(1, l.total) : 0;
    (m.getSource('lento') as unknown as { setData: (d: unknown) => void })?.setData({ type: 'FeatureCollection', features: (live.current.plan?.trafego?.trechos ?? []).map(t => feature(fatia(l.coords, Math.max(t.de, ja), t.ate))).filter(f => f.geometry.coordinates.length > 1) });
  }, []);
  const place = useCallback((point: LL, heading: number, ms: number) => {
    const m = map.current, ml = lib.current; if (!m || !ml) return;
    if (!car.current) { const el = document.createElement('div'); el.className = 'm3-carro'; el.innerHTML = van3d(tipo, cor) + aBordo.current; car.current = new ml.Marker({ element: el }).setLngLat([point[1], point[0]]).addTo(m); }
    andaMarca(car.current, [point[1], point[0]], heading, ms, () => m.getBearing());
    if (live.current.free) return;
    const h = m.getContainer().clientHeight;
    m.easeTo({ center: [point[1], point[0]], bearing: heading, pitch: inclinacao(56), zoom: 16.8, padding: { top: h * 0.34, bottom: h * 0.16, left: 0, right: 0 }, duration: ms, easing: t => t });
  }, []);
  useEffect(() => {
    let dead = false, desliga: (() => void) | undefined;
    (async () => {
      const [ml, worker] = await Promise.all([import('maplibre-gl'), import('maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'), import('maplibre-gl/dist/maplibre-gl.css')]);
      if (dead || !box.current) return;
      ml.setWorkerUrl(worker.default); lib.current = ml;
      const dark = isDark(); const s = live.current.plan?.start ?? live.current.fix;
      const m = new ml.Map({ container: box.current, style: `https://tiles.openfreemap.org/styles/${dark ? 'dark' : 'positron'}`, center: s ? [s.lng, s.lat] : [-38.5014, -12.9714], zoom: 15.5, attributionControl: false });
      m.addControl(new ml.AttributionControl({ compact: true }), 'top-left');
      map.current = m;
      ligaGiro(m, 'rota', { fundo: () => 260, vans: () => (car.current ? [car.current] : []), aoGirar: () => { live.current.free = true; setFree(true); } });
      m.on('dragstart', (e: { originalEvent?: unknown }) => { if (e.originalEvent) setFree(true); });
      m.once('load', () => {
        const none = { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [] } } as never;
        const layout = { 'line-cap': 'round', 'line-join': 'round' } as const;
        m.addSource('done', { type: 'geojson', data: none }); m.addSource('ahead', { type: 'geojson', data: none });
        m.addLayer({ id: 'done', type: 'line', source: 'done', layout, paint: { 'line-color': dark ? '#3b4a49' : '#b9c7c6', 'line-width': 8 } });
        m.addLayer({ id: 'ahead-c', type: 'line', source: 'ahead', layout, paint: { 'line-color': dark ? '#06302b' : '#ffffff', 'line-width': 15 } });
        m.addLayer({ id: 'ahead', type: 'line', source: 'ahead', layout, paint: { 'line-color': '#12b5a2', 'line-width': 9 } });
        m.addSource('lento', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } as never });
        m.addLayer({ id: 'lento', type: 'line', source: 'lento', layout, paint: { 'line-color': '#ff3f7a', 'line-width': 9 } });
        ready.current = true; m.resize(); draw(); const cam = ligaCamadas(m, () => live.current.line.coords.map(([y, x]) => [x, y])).desliga, rel = ligaRelevo(m, { antes: 'done', escuro: dark, graus: 56 }); desliga = () => { cam(); rel(); }; window.dispatchEvent(new Event('elo-rota-mapa'));
        m.getContainer().querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show');
      });
    })().catch(() => undefined);
    return () => { dead = true; desliga?.(); ready.current = false; if (car.current) paraVan(car.current); car.current = null; pins.current = []; map.current?.remove(); map.current = null; };
  }, [draw]);
  // Números das paradas no mapa.
  useEffect(() => {
    const paint = () => {
      const m = map.current, ml = lib.current; if (!m || !ml || !ready.current) return;
      pins.current.forEach(p => p.remove());
      pins.current = stops.map((s, i) => { const el = document.createElement('div'); el.className = 'rt-lugar'; el.innerHTML = lugarNoMapa(s.kind === 'school' ? 'school' : 'home', `<b>${i + 1}</b>`); return new ml.Marker({ element: el, offset: [32, -14] }).setLngLat([s.lng, s.lat]).addTo(m); });
      draw();
      const p = plan?.start; if (p && line.coords.length > 1) place(line.coords[0], pointAt(line, 0).heading, 600);
    };
    paint(); window.addEventListener('elo-rota-mapa', paint); return () => window.removeEventListener('elo-rota-mapa', paint);
  }, [plan, line, draw, place]);

  /* ---------- andamento ---------- */
  const move = useCallback((at: number, ms: number) => { live.current.along = at; setAlong(at); const p = pointAt(live.current.line, at); place(p.point, p.heading, ms); draw(); }, [draw, place]);
  useEffect(() => {
    if (!fix || !line.coords.length || plan?.demo) return;
    const ms = ritmo(live), s = live.current, hit = snap(line, [fix.lat, fix.lng], s.along);
    if (hit.off <= 45) { s.off = 0; move(hit.along, ms); return; }
    place([fix.lat, fix.lng], fix.heading ?? hit.heading, ms);
    // Saiu da rota em três leituras seguidas: calcula outra a partir daqui.
    if (++s.off >= 3 && Date.now() - s.last > 12_000) { say('Recalculando a rota.'); load(); }
  }, [fix]);
  // Demonstração: o veículo anda sozinho pela rota e espera em cada parada.
  useEffect(() => {
    if (!plan?.demo || !line.coords.length) return;
    const t = window.setInterval(() => { const at = Math.min(targetPos, live.current.along + 6.5); if (at !== live.current.along) move(at, 460); }, 450);
    return () => window.clearInterval(t);
  }, [plan, line, targetPos, move]);

  const chegada = line.steps.find(s => s.leg === 0 && s.type === 'arrive');
  // Na parada, o topo mostra a chegada. A próxima curva só aparece depois que o veículo sai dali.
  const next = chegada && along >= targetPos - 45 && along < targetPos + 60 ? chegada : line.steps.find(s => s.pos > along + 12) ?? chegada;
  const after = next ? line.steps[line.steps.indexOf(next) + 1] : undefined;
  const toNext = next ? Math.max(0, next.pos - along) : 0;
  const toStop = Math.max(0, targetPos - along);
  const arrived = !!target && !!plan?.route && toStop < 45;
  const pace = plan?.route && plan.route.distance > 0 ? plan.route.duration / plan.route.distance : 0;

  /* ---------- voz ---------- */
  const said = useRef('');
  /** Enquanto fala quem embarcou, a próxima curva espera a vez. */
  const segura = useRef(0), depois = useRef(0);
  const fala = (text: string) => { clearTimeout(depois.current); const d = segura.current - Date.now(); if (d > 0) depois.current = window.setTimeout(() => say(text), d); else say(text); };
  const say = (text: string) => {
    if (live.current.muted || !('speechSynthesis' in window)) return;
    const u = new SpeechSynthesisUtterance(text); u.lang = 'pt-BR'; u.rate = 1.02;
    const voice = speechSynthesis.getVoices().find(v => v.lang.replace('_', '-').toLowerCase() === 'pt-br'); if (voice) u.voice = voice;
    speechSynthesis.cancel(); speechSynthesis.speak(u);
  };
  /** Nas paradas toca o som do ELO e a voz vem logo depois. */
  const sayAfter = useRef(0);
  const sayStop = (som: 'proxima_parada' | 'chegou_parada', text: string) => { tocar(som); clearTimeout(sayAfter.current); sayAfter.current = window.setTimeout(() => fala(text), som === 'chegou_parada' ? 900 : 700); };
  useEffect(() => () => { clearTimeout(sayAfter.current); clearTimeout(depois.current); }, []);
  useEffect(() => {
    if (!plan?.route || !next) return;
    // Parado na porta, esperando o aluno: a curva seguinte só depois de sair.
    if (arrived && next.type !== 'arrive' && (fix?.speed ?? 0) < 1.5) return;
    const names = (s?: Stop) => s?.kids.map(k => k.name).join(' e ') ?? '';
    const phase = next.type === 'arrive' ? (toNext < 45 ? 'aqui' : toNext < 320 ? 'perto' : '') : toNext < 55 ? 'aqui' : toNext < 320 ? 'perto' : '';
    if (!phase) return;
    const key = `${next.leg}:${next.pos}:${phase}`;
    if (said.current === key) return; said.current = key;
    if (next.type === 'arrive') sayStop(phase === 'aqui' ? 'chegou_parada' : 'proxima_parada', phase === 'aqui' ? (target?.kind === 'school' ? 'Você chegou na escola.' : `Você chegou. Parada de ${names(target)}.`) : `Em ${spoken(toNext)}, ${target?.kind === 'school' ? 'chegada na escola' : `parada de ${names(target)}`}.`);
    else fala(phase === 'aqui' ? next.text : `Em ${spoken(toNext)}, ${next.text.charAt(0).toLowerCase()}${next.text.slice(1)}`);
  }, [plan, next, toNext, arrived, fix]); // eslint-disable-line react-hooks/exhaustive-deps
  // O motorista ouve o nome de quem embarcou ou desceu: ele olha para a criança, não para a tela.
  useEffect(() => { if (!dito) return; clearTimeout(sayAfter.current); segura.current = Date.now() + 2600; say(`${dito}.`); }, [dito]); // eslint-disable-line react-hooks/exhaustive-deps
  const cartao = useRef<HTMLDivElement>(null), raiz = useRef<HTMLDivElement>(null);
  // Os botões do mapa ficam sempre logo acima do cartão, do tamanho que ele estiver.
  useEffect(() => { const c = cartao.current; if (!c || !('ResizeObserver' in window)) return; const o = new ResizeObserver(() => raiz.current?.style.setProperty('--rt-h', `${c.offsetHeight}px`)); o.observe(c); return () => o.disconnect(); }, []);
  useEffect(() => () => { if ('speechSynthesis' in window) speechSynthesis.cancel(); }, []);
  const flip = () => setMuted(v => { try { localStorage.setItem('elo.voz', v ? '1' : '0'); } catch { /* modo privado */ } if (!v && 'speechSynthesis' in window) speechSynthesis.cancel(); return !v; });

  const kidOf = (id: number) => kids.find(k => k.id === id);
  // Um gesto resolve a parada inteira. Em casa vêm todos marcados; na saída da escola o motorista toca em quem entrou, para ninguém constar a bordo sem estar.
  const acao = target?.kids[0]?.action ?? 'board', grupo = (target?.kids ?? []).filter(k => k.action === acao), chave = `${target?.key}|${acao}`, conta = target?.kind === 'school' && acao === 'board';
  const [marca, setMarca] = useState<{ chave: string; ids: number[] }>({ chave: '', ids: [] });
  const marcados = grupo.length === 1 ? [grupo[0].id] : grupo.map(k => k.id).filter(id => (marca.chave === chave ? marca.ids.includes(id) : !conta));
  const troca = (id: number) => setMarca({ chave, ids: marcados.includes(id) ? marcados.filter(x => x !== id) : [...marcados, id] });
  const verbo = acao === 'board' ? ['embarcou', 'embarcaram'] : ['desceu', 'desceram'];
  const desliza = async () => {
    const foi = await onManual(marcados, acao); if (!foi.length) return false;
    setMarca({ chave, ids: [] }); setRecente({ ids: foi, nomes: foi.length > 2 ? `${foi.length} crianças` : foi.map(id => kidOf(id)?.name ?? '').join(' e '), fez: acao }); return true;
  };
  // Gesto errado: por 20 s o aviso fica na tela com o Desfazer. Sem mais paradas, ele não some.
  const [recente, setRecente] = useState<{ ids: number[]; nomes: string; fez?: 'board' | 'alight' } | null>(null), [atraso, setAtraso] = useState('');
  useEffect(() => { if (!recente || !target) return; const t = window.setTimeout(() => setRecente(null), 20_000); return () => clearTimeout(t); }, [recente, target]);
  const noShow = () => { if (target) { const quem = target.kids.filter(k => k.action === 'board'); setFirst(undefined); setSkipped(v => [...v, ...quem.map(k => k.id)]); setRecente({ ids: quem.map(k => k.id), nomes: quem.map(k => k.name).join(', ') }); } };
  const direction = way;

  return <div ref={raiz} className="rt" role="dialog" aria-modal="true" aria-label="Rota do trajeto" data-testid="rota">
    <div ref={box} className="rt-map" />
    <div className="rt-top">
      {plan?.route && next ? <div className="rt-turn" data-testid="rota-turn">
        <span className="ic"><Turn step={next} /></span>
        <div className="min-w-0 flex-1"><b>{km(toNext)}</b><p>{next.text}</p></div>
      </div> : <div className="rt-turn"><span className="ic"><Navigation size={30} strokeWidth={2.6} /></span><div className="min-w-0 flex-1"><p>{error || (busy ? 'Calculando a rota…' : !stops.length ? (plan?.done ? 'Tudo pronto. Pode encerrar' : 'Nenhuma parada agora') : !plan?.start ? 'Procurando o GPS…' : 'Rota indisponível agora. Siga a ordem das paradas.')}</p></div></div>}
      {plan?.route && after && next?.type !== 'arrive' && after.leg === next?.leg && after.pos - next.pos < 250 && <div className="rt-then">Depois <Turn step={after} size={17} /></div>}
      {semNet && <div className="rt-net" role="status" data-testid="rota-sem-net"><WifiOff size={17} /><span><b>Sem internet</b> Os pais veem o último lugar. O caminho sobe quando voltar.</span></div>}
      {plan?.demo && <span className="rt-demo">Demonstração</span>}
    </div>
    <BotoesMapa mapa="rota" />
    <div className="rt-side">
      <button onClick={flip} aria-label={muted ? 'Ligar a voz' : 'Desligar a voz'} aria-pressed={!muted} data-testid="rota-voice">{muted ? <VolumeX size={21} /> : <Volume2 size={21} />}</button>
      <button onClick={() => setList(true)} aria-label="Ver paradas" data-testid="rota-list"><List size={21} /></button>
      <BotaoCamadas transito={!!plan?.trafego} />
      {free && <button onClick={() => { setFree(false); live.current.free = false; move(live.current.along, 500); }} aria-label="Centralizar" data-testid="rota-center"><LocateFixed size={21} /></button>}
    </div>
    <div ref={cartao} className="rt-card" data-testid="rota-card">
      {dito && <p className="rt-ok" role="status"><Check size={17} strokeWidth={3} />{dito}</p>}
      {target ? <>
        <div className="flex items-center gap-3">
          <span className={`rt-badge ${target.kind}`}>{target.kind === 'school' ? <GraduationCap size={21} /> : <House size={20} />}</span>
          <div className="min-w-0 flex-1"><p className="truncate text-[18px] font-bold leading-tight">{target.kind === 'school' ? target.label : target.kids.map(k => k.name).join(', ')}</p><p className="truncate text-[14px] text-muted-foreground">{arrived ? 'Você chegou' : plan?.route ? `${km(toStop)} · ${mins(toStop * pace)}` : 'Próxima parada'}{` · ${stops.length === 1 ? 'última parada' : `${stops.length} paradas`}`}</p></div>
          <button onClick={onClose} className="rt-x" aria-label="Voltar para a lista" data-testid="rota-close"><X size={19} /></button>
        </div>
        {target.kind === 'home' && <p className="rt-end" data-testid="rota-endereco"><b>{target.label}</b>{arrived && target.kids.some(k => k.action === 'board') && <small>A família já recebeu o aviso de que você chegou</small>}</p>}
        {target.gate && <div className={`rt-gate ${target.gate.status}`} data-testid="rota-gate"><Building2 size={19} /><span className="min-w-0 flex-1"><b>{target.gate.name}</b><small>{target.gate.status === 'liberado' ? `Entrada liberada${target.gate.byName ? ` por ${target.gate.byName}` : ''}` : target.gate.status === 'negado' ? 'A portaria não liberou. Fale com a família.' : target.gate.status === 'chegando' ? 'A portaria já foi avisada' : 'A portaria é avisada quando você chegar perto'}</small></span>{badge && <a href={`/cracha/${badge}`} target="_blank" rel="noreferrer">Crachá</a>}</div>}
        {target.spot && target.spot !== 'casa' && <p className="rt-spot">{target.spot}</p>}
        {grupo.length > 1 && <div className="rt-quem"><span>{conta ? 'Toque em quem entrou' : `${marcados.length} de ${grupo.length}`}</span>{(conta || marcados.length < grupo.length) && <button type="button" onClick={() => setMarca({ chave, ids: marcados.length === grupo.length ? [] : grupo.map(k => k.id) })} data-testid="rota-todos">{marcados.length === grupo.length ? 'Nenhum' : 'Marcar todos'}</button>}</div>}
        <div className="rt-kids">{grupo.map(k => { const kid = kidOf(k.id), on = marcados.includes(k.id), nome = <span className="min-w-0 flex-1"><b className="block truncate">{k.name}</b>{k.unit && <small className="un">{k.unit}</small>}{kid?.ficha?.allergies && <small>Alergia: {kid.ficha.allergies}</small>}</span>, liga = kid?.ficha?.phone && <a href={telHref(kid.ficha.phone)} aria-label={`Ligar para o responsável de ${k.name}`}><Phone size={17} /></a>;
          if (grupo.length === 1) return target.kind === 'school' || k.unit || kid?.ficha?.allergies || liga ? <div key={k.id} className="rt-kid">{nome}{liga}</div> : null;
          return <div key={k.id} className="rt-kid marca"><button type="button" aria-pressed={on} onClick={() => troca(k.id)} data-testid={`rota-marca-${k.id}`}><i aria-hidden="true">{on && <Check size={16} strokeWidth={3.4} />}</i>{nome}</button>{liga}</div>; })}</div>
        <Desliza key={chave} className="mt-3" disabled={!marcados.length} texto={!marcados.length ? `Toque em quem ${verbo[0]}` : marcados.length > 1 ? `${marcados.length} ${verbo[1]}` : `${kidOf(marcados[0])?.name ?? grupo[0]?.name ?? 'Aluno'} ${verbo[0]}`} onFim={desliza} test="rota-desliza" />
        {acao === 'alight' && !arrived && !!plan?.route && <p className="rt-longe">Você ainda não chegou nesta parada.</p>}
        {acao === 'board' && arrived && <button className="rt-alt mt-2 w-full" onClick={noShow} data-testid="rota-skip">Não apareceu</button>}
      </> : <div className="flex items-center gap-3"><div className="min-w-0 flex-1"><p className="text-[18px] font-bold">{busy && !plan ? 'Montando a rota' : plan?.done ? 'Paradas concluídas' : 'Trajeto sem paradas'}</p><p className="text-[14px] text-muted-foreground">{plan?.done ? `${plan.done} ${plan.done === 1 ? 'criança já fez' : 'crianças já fizeram'} este trajeto.` : plan?.missing.length ? 'Faltam endereços. Veja a lista.' : 'As paradas aparecem quando os pais conectarem as crianças.'}</p></div><button onClick={onClose} className="rt-x" aria-label="Voltar para a lista" data-testid="rota-close"><X size={19} /></button></div>}
      {recente && <div className="rt-volta" role="status" data-testid="rota-desfaz"><span className="min-w-0 flex-1 truncate"><b>{recente.nomes}</b> {recente.fez ? (recente.fez === 'board' ? (recente.ids.length > 1 ? 'embarcaram' : 'embarcou') : recente.ids.length > 1 ? 'desceram' : 'desceu') : `não ${recente.ids.length === 1 ? 'apareceu' : 'apareceram'}`}</span><button onClick={() => { const { fez, ids } = recente; if (fez) { setRecente(null); void (async () => { for (const id of ids) await onDesfaz(id); })(); return; } setSkipped(v => v.filter(id => !recente.ids.includes(id))); setRecente(null); }}>Desfazer</button></div>}
      {!target && !busy && !!plan?.done && onEncerrar && <Desliza className="mt-3" texto="Arraste para encerrar" onFim={onEncerrar} test="rota-encerrar" />}
    </div>
    {list && <><div className="rt-veil" onClick={() => setList(false)} /><div className="rt-list" role="dialog" aria-label="Paradas" data-testid="rota-stops">
      <div className="flex items-center justify-between gap-3"><h2 className="font-display text-[22px] font-bold">Paradas</h2><button onClick={() => setList(false)} className="rt-x" aria-label="Fechar"><X size={19} /></button></div>
      {trajeto ? <p className="rt-tj" data-testid="rota-trajeto">{trajeto.texto}</p> : <div className="rt-way" role="group" aria-label="Sentido">{(['ida', 'volta'] as const).map(w => <button key={w} aria-pressed={direction === w} className={direction === w ? 'on' : ''} onClick={() => { setFirst(undefined); setSkipped([]); onWay(w); }} data-testid={`rota-${w}`}>{w === 'ida' ? 'Ida para a escola' : 'Volta para casa'}</button>)}</div>}
      {plan?.route && <p className="text-[14px] text-muted-foreground">{km(plan.route.distance)} · {mins(plan.route.duration)} de rua</p>}
      <ol>{stops.map((s, i) => <li key={s.key} data-testid={`rota-stop-${i}`}><span className={`rt-badge ${s.kind}`}>{i + 1}</span><div className="min-w-0 flex-1"><b className="block truncate">{s.kind === 'school' ? s.label : s.kids.map(k => k.name).join(', ')}</b><small className="block">{s.kind === 'school' ? `${s.kids.length} ${s.kids[0].action === 'board' ? 'para embarcar' : 'para desembarcar'}` : s.label}{s.seconds ? ` · chega às ${horaEm(s.seconds)}` : ''}</small></div>{i > 0 && s.kind === stops[0].kind && <button onClick={() => { setFirst(s.key); setList(false); }} data-testid={`rota-first-${i}`}>Ir agora</button>}</li>)}</ol>
      {onAtraso && <div className="rt-atraso" data-testid="rota-atraso"><b>{atraso || 'Vai atrasar? Avise todos'}</b>{!atraso && <div>{[10, 20, 30].map(n => <button key={n} onClick={() => { setAtraso('Avisando…'); void onAtraso(n).then(ok => { setAtraso(ok ? `Pais e escola avisados: ${n} min` : 'Não enviou. Tente de novo.'); window.setTimeout(() => setAtraso(''), ok ? 60_000 : 3000); }); }}>{n} min</button>)}</div>}</div>}
      {skipped.length > 0 && <button className="rt-alt w-full" onClick={() => setSkipped([])}>Voltar quem não apareceu ({skipped.length})</button>}
      {!!plan?.absent.length && <p className="rt-note">Não vai hoje: <b>{plan.absent.join(', ')}</b></p>}
      {!!plan?.missing.length && <p className="rt-note"><MapPinOff size={16} className="mt-0.5 shrink-0" /><span>Sem endereço: <b>{[...new Set(plan.missing.map(m => `${m.name} (${m.place})`))].join(', ')}</b>. Os pais marcam no app, em Embarque.</span></p>}
    </div></>}
  </div>;
}
