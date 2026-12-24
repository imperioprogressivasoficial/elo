import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useLocation } from 'wouter';
import { BellRing, Check, ChevronDown, ChevronRight, MapPin, Plus, X } from 'lucide-react';
import { getGetCurrentUserQueryKey, getGetDashboardQueryKey, useGetCurrentUser, useGetDashboard } from '@workspace/api-client-react';
import { Card, ErrorState, LoadingPage } from '@/components/elo-ui';
import { ReadIcon, readSentence } from '@/components/icons';
import { FaltaCard, useFaltas } from '@/faltas';
import { FamilyMap, useFamilyLive } from '@/familia-mapa';
import { api, Face, kidName, kmText, LiveMap, routeLabel, tripStatus, useChildVan, useNow, type Kid, type Places, type Routine } from '@/trajeto';
import { rotaNoMapa, useRota } from '@/rota-pai';
import { ligarAvisos } from '@/avisos';
import { onde, vanNaRua, type Onde } from '@/onde';
import { Elos, type Lado } from '@/elos';
import type { Marcas } from '@/viagem';
import { ObjLink } from '@/objetos';
import { tocar } from '@/som';

/** Convite único para ligar as notificações. Some ao ligar ou ao dispensar. */
function ConviteAvisos() {
  // Quem aceitou este convite antes só deu a permissão; aqui o aparelho passa a receber de verdade.
  useEffect(() => { try { if (localStorage.getItem('elo.promo.avisos') !== '1') return; if ('Notification' in window && Notification.permission === 'granted') ligarAvisos().then(() => localStorage.setItem('elo.promo.avisos', '2')).catch(() => {}); } catch { /* modo privado */ } }, []);
  const [show, setShow] = useState(() => typeof Notification !== 'undefined' && Notification.permission === 'default' && !localStorage.getItem('elo.promo.avisos'));
  if (!show) return null;
  const close = () => { localStorage.setItem('elo.promo.avisos', '1'); setShow(false); };
  return <div className="flex items-center gap-3 rounded-[20px] bg-[#dff6f2] py-2.5 pl-4 pr-2 text-[#0b3a35] dark:bg-[#0f302c] dark:text-[#d5f7f1]" data-testid="promo-avisos">
    <BellRing size={22} strokeWidth={1.8} className="shrink-0" />
    <button className="min-w-0 flex-1 py-1 text-left" onClick={() => { ligarAvisos().then(() => { close(); localStorage.setItem('elo.promo.avisos', '2'); }, close); }} data-testid="button-promo-avisos"><b className="block text-[15px]">Ligar as notificações</b><small className="block text-[13.5px] opacity-85">Saiba na hora do embarque</small></button>
    <button onClick={close} aria-label="Dispensar" className="grid h-10 w-10 shrink-0 place-items-center rounded-full"><X size={18} /></button>
  </div>;
}

/** O alto da tela: de quem é e onde está. Toque para trocar de filho. */
function Quem({ kids, ativo, lista, onPick }: { kids: Kid[]; ativo: Kid; lista: Map<number, Onde>; onPick: (id: number) => void }) {
  const [aberto, setAberto] = useState(false), box = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!aberto) return; const f = (e: Event) => { if (!(e instanceof KeyboardEvent) ? !box.current?.contains(e.target as Node) : e.key === 'Escape') setAberto(false); }; document.addEventListener('pointerdown', f); document.addEventListener('keydown', f); return () => { document.removeEventListener('pointerdown', f); document.removeEventListener('keydown', f); }; }, [aberto]);
  const agora = lista.get(ativo.id);
  return <div className="quem" ref={box}>
    <button className="quem-b" onClick={() => setAberto(v => !v)} aria-expanded={aberto} data-testid="button-quem"><Face kid={ativo} size={36} /><span className="min-w-0 truncate"><b>{kidName(ativo)}</b>{agora && <span className="text-foreground/75"> · {agora.texto}</span>}</span><ChevronDown size={18} className="seta shrink-0" /></button>
    {aberto && <div className="quem-l" data-testid="lista-quem">{kids.map(k => { const o = lista.get(k.id); return <button key={k.id} onClick={() => { tocar('toque'); onPick(k.id); setAberto(false); }} data-testid={`button-home-child-${k.id}`}><Face kid={k} size={44} /><span className="min-w-0 flex-1"><b className="block truncate text-[16.5px]">{kidName(k)}</b>{o && <small className="flex items-center gap-2 text-[14px] text-muted-foreground"><span className={`ponto ${o.tom}`} />{o.texto}</small>}</span>{k.id === ativo.id && <Check size={20} className="text-[#0f9a88]" />}</button>; })}<Link href="/criancas?nova=1" className="text-[15.5px] font-semibold"><span className="grid h-11 w-11 place-items-center rounded-full bg-foreground/[.07]"><Plus size={20} /></span>Adicionar criança</Link></div>}
  </div>;
}

/** Só monta o mapa quando ele está perto de aparecer: a tela abre leve. */
function AoChegarPerto({ children }: { children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null), [on, setOn] = useState(false);
  useEffect(() => { const el = box.current; if (!el || on) return; const io = new IntersectionObserver(e => { if (e.some(x => x.isIntersecting)) setOn(true); }, { rootMargin: '260px' }); io.observe(el); return () => io.disconnect(); }, [on]);
  return <div ref={box} className="absolute inset-0">{on ? children : <div className="map-bg absolute inset-0" />}</div>;
}

export function HomePage() {
  const { data: me } = useGetCurrentUser({ query: { queryKey: getGetCurrentUserQueryKey(), retry: false } });
  const { data, isLoading, isError, refetch } = useGetDashboard({ query: { queryKey: getGetDashboardQueryKey(), retry: false } });
  const [, go] = useLocation();
  const kids = (data?.children ?? []) as Kid[];
  const [selected, setSelected] = useState<number | null>(() => Number(sessionStorage.getItem('elo.kid')) || null);
  const activeId = (selected && kids.some(k => k.id === selected) ? selected : null) ?? kids[0]?.id ?? null;
  const { van, events, places, route: direta } = useChildVan(activeId);
  const rota = useRota(activeId, !!van);
  const route = useMemo(() => rotaNoMapa(rota) ?? direta, [rota, direta]);
  const family = useFamilyLive(kids, kids.length > 1);
  const now = useNow(5000);
  const faltas = useFaltas(activeId);
  useEffect(() => { if (activeId) sessionStorage.setItem('elo.kid', String(activeId)); }, [activeId]);
  if (isLoading) return <LoadingPage />;
  if (isError || !data) return <ErrorState onRetry={() => refetch()} />;
  const kid = kids.find(k => k.id === activeId);
  if (!kid) return <div className="space-y-6"><h1 className="text-[27px] font-bold tracking-[-.035em]">Olá{me?.name ? `, ${me.name.split(' ')[0]}` : ''}</h1><Card><p className="text-[21px] font-bold tracking-[-.025em]">Comece pelo seu filho</p><p className="mt-1.5 text-[16px] leading-relaxed text-muted-foreground">Crie o perfil da criança para acompanhar o embarque, o trajeto e a chegada.</p><Link href="/criancas?nova=1" className="mt-5 inline-flex rounded-full bg-foreground px-6 py-3.5 text-[16px] font-semibold text-background" data-testid="link-create-first-child">Adicionar criança</Link></Card></div>;

  const name = kidName(kid), trip = tripStatus(van, events, kid, now);
  const lista = new Map<number, Onde>((family ?? []).map(f => [f.kid.id, onde(f.events)]));
  if (van !== undefined || events.length) lista.set(kid.id, onde(events, faltas.todayItem));
  const naRua = kids.length > 1 ? (family ?? []).some(f => vanNaRua(f.van, now)) : vanNaRua(van, now);
  const hoje = (kids.length > 1 ? (family ?? []).flatMap(f => f.events.map(e => ({ ...e, kid: f.kid }))) : events.map(e => ({ ...e, kid }))).sort((a, b) => b.time.localeCompare(a.time));
  const abrirMapa = (id: number | 'todos') => { sessionStorage.setItem('elo.trajeto', String(id)); go('/trajeto'); };
  const falta = lista.get(kid.id)?.tom === 'falta';
  const casa = places.home ?? family?.find(f => f.places.home)?.places.home ?? null;
  return <div className="grid gap-6 lg:grid-cols-[400px_minmax(0,1fr)] lg:items-start lg:gap-9">
    <div className="space-y-5">
      <Quem kids={kids} ativo={kid} lista={lista} onPick={setSelected} />
      <Agora kid={kid} events={events} onde={lista.get(kid.id)} places={places} faltam={!falta && route?.kind === 'live' ? { para: route.to === 'home' ? 'casa' : 'escola', texto: kmText(route.distance) } : null} onMapa={() => abrirMapa(kid.id)} />
      {van && <FaltaCard childId={kid.id} name={name} faltas={faltas} />}
      <ConviteAvisos />
      <section><h2 className="mb-3 text-[19px] font-bold tracking-[-.025em]">Atalhos</h2>
        <div className="objs"><ObjLink nome="mapa" href="/trajeto" label="Mapa" test="foryou-mapa" /><ObjLink nome="historico" href="/rotina" label="Histórico" test="foryou-historico" /><ObjLink nome="documentos" href={`/criancas/${kid.id}?aba=documentos`} label="Documentos" test="foryou-documentos" /><ObjLink nome="pulseira" href="/pulseira" label="Pulseira" test="foryou-pulseira" /></div>
      </section>
    </div>
    <div className="min-w-0 space-y-7">
      <button className="live-card block h-[min(44vh,320px)] w-full text-left lg:h-[440px]" onClick={() => abrirMapa(kids.length > 1 ? 'todos' : kid.id)} aria-label="Abrir o mapa" data-testid="card-mapa">
        <AoChegarPerto>{kids.length > 1 && naRua ? <FamilyMap list={family ?? []} soVan interactive={false} pad={{ top: 70, bottom: 100, left: 50, right: 50 }} /> : <LiveMap van={naRua ? van ?? null : null} kid={kid} places={naRua ? places : undefined} route={naRua ? route : null} inset={90} interactive={false} centro={casa ? [casa.lng, casa.lat] : undefined} />}</AoChegarPerto>
        <span className="live-panel absolute inset-x-3 bottom-3 z-10 flex items-center gap-3 rounded-[20px] px-4 py-3 shadow-[0_10px_30px_-10px_rgba(0,0,0,.35)]"><span className={`ponto ${naRua ? 'van' : ''}`} /><span className="min-w-0 flex-1"><b className="block truncate text-[16px]">{van === null && !trip.last ? `Conectar ${name} ao transporte` : naRua ? (falta ? 'Transporte na rua' : trip.live ? trip.headline : 'Transporte na rua') : 'Nenhum transporte na rua'}</b><small className="block truncate text-[14px] text-foreground/70">{van === null ? 'Use o código que o motorista passou' : naRua ? (trip.live && !falta && routeLabel(route, name)) || 'Toque para acompanhar' : 'Quando a van sair, aparece aqui'}</small></span><ChevronRight size={19} className="shrink-0 text-foreground/40" /></span>
      </button>
      <section>
        <div className="mb-2 flex items-center justify-between"><h2 className="text-[19px] font-bold tracking-[-.025em]">Atividades de hoje</h2><Link href="/rotina" className="py-1 text-[15px] font-semibold text-[#0a7568] dark:text-[#6fe0d1]" data-testid="link-see-history">Ver histórico</Link></div>
        {hoje.length ? <div className="divide-y divide-foreground/10">{hoje.slice(0, 6).map(e => <div key={e.id} className="flex items-center gap-3.5 py-3" data-testid={`row-today-${e.id}`}><ReadIcon title={e.title} size={38} /><p className="min-w-0 flex-1 truncate text-[16px] font-semibold">{readSentence(kidName(e.kid), e.title)}</p><span className="text-[15.5px] font-semibold tabular-nums text-foreground/75">{e.time}</span></div>)}</div> : <p className="py-2 text-[15.5px] leading-relaxed text-muted-foreground">Nada por enquanto. O embarque e a chegada aparecem aqui na hora.</p>}
      </section>
    </div>
  </div>;
}

/** Onde a criança está agora, nos anéis do ELO: só com o que a pulseira e a van contaram hoje. */
function Agora({ kid, events, onde: o, places, faltam, onMapa }: { kid: Kid; events: Routine[]; onde?: Onde; places: Places; faltam: { para: string; texto: string } | null; onMapa: () => void }) {
  const { data: marcas } = useQuery({ queryKey: ['viagens'], queryFn: () => api<Marcas>('/viagens') });
  const ultimo = events[0], subida = events.find(e => e.title.startsWith('Embarcou')), sentido = subida && marcas?.sentidos[subida.id], nome = kidName(kid);
  const lado: Lado | null = !o || o.tom === 'nada' || o.tom === 'falta' ? null : o.tom === 'van' ? 'van' : o.texto === 'em casa' ? 'casa' : o.texto === 'na escola' ? 'escola' : sentido === 'ida' ? 'escola' : sentido === 'volta' ? 'casa' : null;
  const titulo = !o || o.tom === 'nada' ? `${nome} ainda não usou a van hoje` : o.tom === 'falta' ? `${nome} não vai hoje` : o.tom === 'van' ? `${nome} está na van` : lado === 'casa' && o.texto === 'em casa' ? `${nome} está em casa` : lado === 'escola' && o.texto === 'na escola' ? `${nome} está na escola` : `${nome} desceu da van`;
  const lugar = (k: 'home' | 'school', t: string) => { const p = places[k]; return <Link href={p ? '/trajeto' : '/enderecos'} onClick={() => sessionStorage.setItem('elo.trajeto', String(kid.id))} data-testid={`row-place-${k}`}><b>{t}</b><small className="line-clamp-2">{p?.label ?? ''}</small>{!p ? <em>Adicionar</em> : faltam?.para === (k === 'home' ? 'casa' : 'escola') && <em>Faltam {faltam.texto}</em>}</Link>; };
  return <section className="elo-c" data-testid="agora"><h1 className="text-[23px] font-bold leading-tight tracking-[-.04em]">{titulo}</h1>
    <p className="mb-5 mt-0.5 text-[15.5px] text-foreground/75">{!ultimo || o?.tom === 'falta' ? 'O rosto anda pelos anéis quando a pulseira é lida.' : o?.tom === 'van' ? `Subiu às ${ultimo.time}` : `Última leitura às ${ultimo.time}`}</p>
    <Elos kid={kid} onde={lado} feito={lado === 'van' ? (sentido === 'volta' ? 'escola' : 'casa') : lado ? 'tudo' : ''} casa={lugar('home', 'Casa')} escola={lugar('school', 'Escola')} />
    <button className="verde mt-5" onClick={onMapa} data-testid="link-where"><MapPin size={19} />Ver {nome} no mapa</button></section>;
}
