import { BotoesMapa, ligaGiro } from '@/giro';
import { ligaRelevo } from '@/relevo';
import { desliza, lugarNoMapa, paraVan, rumoFinal, van3d } from '@/mapa3d';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Map as MlMap, Marker } from 'maplibre-gl';
import { useDark } from '@/tema';
import { useAtiva } from '@/ativa';
import { api, bahiaToday, kidName, noPortao, photoSrc, tripStatus, useNow, type Kid, type Places, type Routine, type Van } from '@/trajeto';
import { doTransporte } from '@/foco';
import { vivoFamilia } from '@/vivo';

export type KidLive = { kid: Kid; van: Van | null; places: Places; events: Routine[]; portao?: Routine | null };

/** Todas as crianças ao mesmo tempo, atualizadas a cada 5 s. */
export function useFamilyLive(kids: Kid[] | undefined, on = true) {
  const [list, setList] = useState<KidLive[] | null>(null), ativa = useAtiva();
  const ids = kids?.map(k => k.id).join(',') ?? '';
  const ref = useRef(kids); ref.current = kids;
  const load = useCallback(async () => {
    const now = ref.current; if (!now?.length || !on) return;
    const today = bahiaToday();
    try {
      setList(await Promise.all(now.map(async kid => {
        const [v, r] = await Promise.all([api<{ van: Van | null; places?: Places }>(`/children/${kid.id}/van`), api<Routine[]>(`/children/${kid.id}/routines`)]);
        return { kid, van: v.van, places: v.places ?? { home: null, school: null }, portao: noPortao(r, today), events: r.filter(i => i.date?.slice(0, 10) === today && i.category === 'transport' && doTransporte(i)).sort((a, b) => b.time.localeCompare(a.time)) };
      })));
    } catch { /* mantém o último estado */ }
  }, [ids, on]);
  useEffect(() => { if (!ativa) return; load(); const t = setInterval(() => { if (!document.hidden) load(); }, 5000); const solta = vivoFamilia.ouve({ muda: load, van: p => setList(l => l && l.map(x => x.van?.code === p.code ? { ...x, van: { ...x.van, lat: p.lat, lng: p.lng, heading: p.heading, speed: p.speed, locationAt: p.locationAt } } : x)) }); return () => { clearInterval(t); solta(); }; }, [load, ativa]);
  return list;
}

const esc = (s: string) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const face = (kid: Kid) => { const src = photoSrc(kid.photoUrl); return `<span class="face-avatar" style="width:42px;height:42px;font-size:17px">${src ? `<img src="${esc(src)}" alt="" onerror="this.replaceWith('${esc(kidName(kid).slice(0, 1).toUpperCase()).replace(/['\\&]/g, '')}')">` : esc(kidName(kid).slice(0, 1).toUpperCase())}</span>`; };

export function FamilyMap(props: { list: KidLive[]; soVan?: boolean; interactive?: boolean; botoes?: boolean; pad?: { top: number; bottom: number; left: number; right: number }; onKid?: (id: number) => void }) { const dark = useDark(); return <Inner key={dark ? 'e' : 'c'} dark={dark} {...props} />; }
function Inner({ list, soVan = false, interactive = true, botoes = false, pad, onKid, dark }: { list: KidLive[]; soVan?: boolean; interactive?: boolean; botoes?: boolean; pad?: { top: number; bottom: number; left: number; right: number }; onKid?: (id: number) => void; dark: boolean }) {
  const box = useRef<HTMLDivElement>(null), map = useRef<MlMap | null>(null), lib = useRef<typeof import('maplibre-gl') | null>(null);
  const marks = useRef(new Map<string, { m: Marker; el: HTMLElement }>()); const fitted = useRef('');
  const live = useRef({ list, pad, onKid, soVan }); live.current = { list, pad, onKid, soVan };
  const draw = () => {
    const ml = lib.current, m = map.current; if (!ml || !m) return;
    const want = new Map<string, { at: [number, number]; html: string; cls: string; kid: number; label: string; gira?: number }>();
    // Sem nenhum transporte na rua, o mapa fica limpo: nada de alfinetes soltos.
    const rodando = (v: Van | null) => !!v?.locationAt && Date.now() - new Date(v.locationAt).getTime() < 60_000, limpo = live.current.soVan && !live.current.list.some(x => rodando(x.van));
    for (const { kid, van, places } of limpo ? [] : live.current.list) {
      if (van?.lat != null && van.lng != null) {
        const id = `v${van.code}`; const on = !!van.locationAt && Date.now() - new Date(van.locationAt).getTime() < 60_000;
        const same = live.current.list.filter(x => x.van?.code === van.code);
        if (!want.has(id)) want.set(id, { at: [van.lng, van.lat], cls: `fam-van ${on ? 'live' : ''}`, kid: kid.id, label: `Transporte de ${same.map(x => kidName(x.kid)).join(' e ')}`, html: `<span class="fs">${same.map(x => face(x.kid)).join('')}</span><b>${esc(same.map(x => kidName(x.kid)).join(' e '))}</b>${van3d(van.tipo, van.cor)}`, gira: van.heading ?? rumoFinal((van.trail ?? []).map(([a, b]) => [b, a] as [number, number])) ?? 90 });
      }
      for (const kind of ['home', 'school'] as const) { const p = places[kind]; if (p) want.set(`${kind}${p.lat.toFixed(4)},${p.lng.toFixed(4)}`, { at: [p.lng, p.lat], cls: '', kid: kid.id, label: p.label, html: lugarNoMapa(kind) }); }
    }
    for (const [id, x] of marks.current) if (!want.has(id)) { paraVan(x.m); x.m.remove(); marks.current.delete(id); }
    for (const [id, w] of want) {
      let x = marks.current.get(id);
      if (!x) { const el = document.createElement(w.cls ? 'button' : 'div'); el.addEventListener('click', () => live.current.onKid?.(w.kid)); x = { el, m: new ml.Marker(w.cls ? { element: el, anchor: 'bottom' } : { element: el, offset: [0, -40] }).setLngLat(w.at).addTo(m) }; marks.current.set(id, x); if (w.cls) el.style.zIndex = '3'; }
      if (w.gira === undefined) x.m.setLngLat(w.at); w.cls.split(' ').filter(Boolean).forEach(c => x!.el.classList.add(c)); if (!w.cls.includes('live')) x.el.classList.remove('live');
      x.el.setAttribute('aria-label', w.label); if (x.el.dataset.h !== w.html) { x.el.innerHTML = w.html; x.el.dataset.h = w.html; }
      if (w.gira !== undefined) { if (x.el.dataset.p !== String(w.at)) { x.el.dataset.p = String(w.at); desliza(x.m, w.at, w.gira); } }
    }
    const key = [...want.keys()].join('|');
    if (want.size && key !== fitted.current) { fitted.current = key; const b = new ml.LngLatBounds(); for (const w of want.values()) b.extend(w.at); m.fitBounds(b, { padding: live.current.pad ?? 80, maxZoom: 15, duration: 0 }); }
  };
  useEffect(() => {
    let dead = false;
    (async () => {
      const [ml, worker] = await Promise.all([import('maplibre-gl'), import('maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'), import('maplibre-gl/dist/maplibre-gl.css')]);
      if (dead || !box.current) return;
      ml.setWorkerUrl(worker.default); lib.current = ml;
      const m = new ml.Map({ container: box.current, style: `https://tiles.openfreemap.org/styles/${dark ? 'dark' : 'positron'}`, center: [-38.5014, -12.9714], zoom: 12, attributionControl: false, dragRotate: false, pitchWithRotate: false, interactive });
      m.addControl(new ml.AttributionControl({ compact: true }), 'bottom-right');
      m.once('load', () => m.getContainer().querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'));
      map.current = m; draw();
      if (interactive) {
        m.once('load', () => ligaRelevo(m, { escuro: dark, graus: 46 }));
        ligaGiro(m, 'familia', { fundo: () => live.current.pad?.bottom ?? 0, vans: () => [...marks.current.values()].filter(x => x.el.classList.contains('fam-van')).map(x => x.m) });
      }
    })().catch(() => undefined);
    return () => { dead = true; for (const x of marks.current.values()) paraVan(x.m); marks.current.clear(); map.current?.remove(); map.current = null; };
  }, []);
  useEffect(draw, [list, pad?.bottom, pad?.left]);
  return <div className="map-bg absolute inset-0" data-testid="map-family"><div ref={box} className="h-full w-full" />{botoes && <BotoesMapa mapa="familia" className="familia" />}</div>;
}

export function FamilyRows({ list, onKid }: { list: KidLive[]; onKid: (id: number) => void }) {
  const now = useNow(5000);
  return <div>{list.map(({ kid, van, events }) => { const t = tripStatus(van, events, kid, now); return <button key={kid.id} className="fam-row" onClick={() => onKid(kid.id)} data-testid={`fam-row-${kid.id}`}><span dangerouslySetInnerHTML={{ __html: face(kid) }} /><span className="min-w-0 flex-1"><b className="block truncate text-[16px] leading-tight">{kidName(kid)}</b><small className="block truncate text-[14px] text-muted-foreground">{van === null && !t.last ? 'Conecte pelo código do transporte' : t.onboard ? `A bordo com ${van?.driverName ?? 'o motorista'}` : t.last ? `${t.last.title} às ${t.last.time}` : t.headline.replace(/^O transporte/, 'Transporte')}</small></span><span className={`shrink-0 rounded-full px-2.5 py-1.5 text-[12.5px] font-semibold ${t.live ? 'bg-[#12a392] text-white' : 'bg-foreground/[.06] text-muted-foreground'}`}>{t.live ? 'Na rua' : 'Parado'}</span></button>; })}</div>;
}
