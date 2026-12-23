import { QueryClient, QueryClientProvider, useQueries, useQueryClient } from '@tanstack/react-query';
import { Children, useEffect, useMemo, useRef, useState } from 'react';
import { Bell, BookOpen, CalendarClock, Camera, Check, CheckCircle2, ChevronRight, CircleAlert, Clock3, Copy, Download, ExternalLink, FileText, Heart, Info, LockKeyhole, LogOut, Mail, MapPin, Pencil, Phone, Plus, Send, Settings2, ShieldCheck, Sparkles, Trash2, Upload, UserRound, UsersRound, X } from 'lucide-react';
import { Link, Redirect, Route, Switch, useLocation, useParams, Router as WouterRouter } from 'wouter';
import {
  getGetAccessQueryKey, getGetChildQueryKey, getGetCurrentUserQueryKey, getGetDashboardQueryKey, getGetShareQueryKey, getListChildrenQueryKey, getListFamilyMembersQueryKey, getListNotificationsQueryKey, getListRoutinesQueryKey, getListShareLogsQueryKey, getListSharesQueryKey,
  useConfirmAccess, useCreateCare, useCreateChild, useCreateChildDocument, useCreateContact, useCreateFamilyMember, useCreateReminder, useCreateRoutine, useCreateShare, useDeleteChild, useDeleteChildDocument, useDeleteFamilyMember, useDeleteRoutine, useGetAccess, useGetChild, useGetCurrentUser, useGetDashboard, useGetShare, useHealthCheck, useListChildren, useListFamilyMembers, useListNotifications, useListRoutines, useListShareLogs, useListShares, useLogin, useLogout, useMarkAllNotificationsRead, useMarkNotificationRead, useRegister, useReportIncident, useRequestOtp, useRevokeShare, useSeedDemo, useUpdateChild, useUpdateChildPhoto, useUpdateFamilyMember, useUpdateProfilePhoto, useUpdateRoutine, useVerifyOtp, listRoutines,
} from '@workspace/api-client-react';
import type { AccessPayload, Child, ChildDetail, ChildDocument, FamilyMember, Share } from '@workspace/api-client-react';
import { bahiaToday, Face, LiveMap, TrajetoView, kidName, kmText, routeLabel, tripStatus, useChildVan, useNow, type Kid } from '@/trajeto';
import { BandTapPage, DriverPage } from '@/driver';
import { CrachaPage } from '@/equipe';
import { EmbarquePage, PortariaPage } from '@/embarque';
import { PlanoPage } from '@/plano';
import { Forgot, NovaSenhaPage } from '@/senha';
import { ThemeSwitch } from '@/tema';
import { rotaNoMapa, useRota } from '@/rota-pai';
import { avisosCalados, ligarAvisos } from '@/avisos';
import { tocar, tocarAvisos, urgente } from '@/som';
import { ExcluirContaPage } from '@/excluir';
import { enviarFoto } from '@/foto';
import { BoasVindas, jaViu } from '@/inicio';
import { EloSymbol } from '@/components/brand';
import { FamilyMap, FamilyRows, useFamilyLive } from '@/familia-mapa';
import { DocCardPage } from '@/docs-card';
import { ChildDocs, type Doc, type SharedDoc } from '@/documentos';
import { AccountPage, BandCard } from '@/conta';
import { ParentFicha } from '@/ficha';
import { lazy, Suspense } from 'react';
import { SchoolExit } from '@/escola';
import { ChildCardPage } from '@/cartao';
import { CasaPage } from '@/casa';
import { IndiquePage } from '@/indique';
import { FoundReportPage } from '@/achados';
import { LogBook } from '@/ocorrencias';
import { IncomingCallWatcher, ParentCallPage } from '@/chamada';
import { SO_TRANSPORTE, avisoVisivel, doTransporte } from '@/foco';
import { FaltaCard, absentNow, useFaltas } from '@/faltas';
import { BookOpenText, HandCoins } from 'lucide-react';
import { OnboardingFlow } from '@/onboarding';
import { ErrorBoundary } from '@/components/error-boundary';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import { IconBand, IconBell, IconCasa, IconDoc, IconHeart, IconHistory, IconLink, IconPeople, IconShield, IconTrack, IconUser, ReadIcon, readKind, readSentence } from '@/components/icons';
import { Badge, Button, Card, EmptyState, ErrorState, Field, formatDate, LoadingPage, Logo, PageHeader, SectionTitle, Shell, Skeleton, StatCard, TextField } from '@/components/elo-ui';
import NotFound from '@/pages/not-found';
import loginHero from '@/assets/login-hero.png';

const queryClient = new QueryClient();

function useNotice() {
  const [notice, setNotice] = useState('');
  const show = (message: string) => { setNotice(message); if (!/^(não|use |a imagem|informe)/i.test(message)) tocar('sucesso'); window.setTimeout(() => setNotice(''), 2800); };
  return { notice, show };
}

function objectUrl(path?: string | null) {
  if (!path) return '';
  return path.startsWith('/objects/') ? `/api/storage${path}` : path;
}

async function uploadObject(file: File): Promise<string> {
  if (file.type.startsWith('image/')) return enviarFoto(file);
  const metadata = { name: file.name, size: file.size, contentType: file.type || 'application/octet-stream' };
  const prepared = await fetch('/api/storage/uploads/request-url', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(metadata) });
  if (!prepared.ok) throw new Error('Não foi possível preparar o upload');
  const { uploadURL, objectPath } = await prepared.json() as { uploadURL: string; objectPath: string };
  const uploaded = await fetch(uploadURL, { method: 'PUT', headers: { 'Content-Type': metadata.contentType }, body: file });
  if (!uploaded.ok) throw new Error('Não foi possível enviar o arquivo');
  return objectPath;
}

function formatBytes(size: number) {
  if (size < 1024 * 1024) return `${Math.max(1, Math.round(size / 1024))} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function PhotoPicker({ label, photoUrl, fallback, onUploaded, show }: { label: string; photoUrl?: string | null; fallback: string; onUploaded: (path: string) => Promise<void> | void; show: (message: string) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState(false);
  const select = async (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) { show('Use uma foto'); return; }
    setPending(true);
    try { await onUploaded(await uploadObject(file)); show('Foto atualizada'); } catch { show('Não foi possível enviar a foto'); } finally { setPending(false); if (inputRef.current) inputRef.current.value = ''; }
  };
  return <div className="flex items-center gap-4"><div className="relative shrink-0"><span className="grid h-16 w-16 place-items-center overflow-hidden rounded-[22px] bg-accent text-2xl font-bold text-accent-foreground">{photoUrl ? <img src={objectUrl(photoUrl)} alt={label} className="h-full w-full object-cover" /> : fallback}</span><button type="button" onClick={() => inputRef.current?.click()} disabled={pending} className="absolute -bottom-2 -right-2 grid h-8 w-8 place-items-center rounded-full border-2 border-card bg-primary text-primary-foreground shadow-md" aria-label={`Alterar ${label.toLowerCase()}`} data-testid={`button-upload-${label.toLowerCase().replaceAll(' ', '-')}`}><Upload size={14} /></button><input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={event => select(event.target.files?.[0])} /></div><div><p className="text-sm font-semibold">{pending ? 'Enviando foto...' : 'Foto de perfil'}</p><p className="mt-1 text-xs text-muted-foreground">JPG, PNG ou WebP · até 5 MB</p></div></div>;
}

function Notice({ message }: { message: string }) {
  if (!message) return null;
  return <div className="fixed bottom-5 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full bg-sidebar px-4 py-3 text-sm font-semibold text-sidebar-foreground shadow-xl"><CheckCircle2 size={17} className="text-secondary" />{message}</div>;
}

type Aviso = { id: number; title: string; message: string; type?: string; link?: string | null; read?: boolean };
function useBrowserNotificationFeed(notifications?: Aviso[]) {
  const seenIds = useRef<Set<number> | null>(null);
  const [fresh, setFresh] = useState<Aviso | null>(null);
  useEffect(() => { if (!fresh) return; const t = window.setTimeout(() => setFresh(null), 6500); return () => clearTimeout(t); }, [fresh]);
  useEffect(() => {
    if (!notifications) return;
    const currentIds = new Set(notifications.map(item => item.id));
    if (!seenIds.current) {
      seenIds.current = currentIds;
      return;
    }
    const newItems = notifications.filter(item => !seenIds.current?.has(item.id));
    seenIds.current = currentIds;
    if (!newItems.length) return;
    if (document.visibilityState === 'visible') { const show = newItems.filter(item => (!avisosCalados() || urgente(item)) && !/^(Foto|Perfil atualizado|Criança adicionada|Senha|Documento|Pulseira vinculada)/.test(item.title)); if (show.length) { tocarAvisos(show); setFresh(show[0]); } return; }
    // App fora da tela: quem avisa é a notificação do celular.
  }, [notifications]);
  return { fresh, dismiss: () => setFresh(null) };
}
/** Faixa que desce quando um aviso chega com o app aberto, junto com o som. */
function AvisoNaTela({ item, onClose }: { item: Aviso | null; onClose: () => void }) {
  const [, go] = useLocation();
  if (!item) return null;
  const to = item.link || (/van|embarcou/i.test(item.title) ? '/trajeto' : '/notificacoes');
  return <button key={item.id} className="aviso-tela" onClick={() => { onClose(); go(to); }} data-testid="aviso-tela"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-[12px] bg-gradient-to-br from-[#0AD3CB] to-[#03A8A2] text-white"><EloSymbol className="h-[13px] w-auto" /></span><span className="min-w-0 flex-1"><b>{item.title}</b><small>{item.message}</small></span></button>;
}

function AppShell({ children, bare = false, hideHeader = false }: { children: React.ReactNode; bare?: boolean; hideHeader?: boolean }) {
  const { data: user, isError: signedOut } = useGetCurrentUser({ query: { queryKey: getGetCurrentUserQueryKey(), retry: false } });
  const { data: notifications } = useListNotifications({ query: { queryKey: getListNotificationsQueryKey(), retry: false, refetchInterval: 12_000, enabled: !!user } });
  const qcShell = useQueryClient();
  const aviso = useBrowserNotificationFeed(notifications?.filter(avisoVisivel) as Aviso[] | undefined);
  // O push avisa o app aberto na hora, sem esperar a próxima consulta.
  useEffect(() => { const sw = navigator.serviceWorker; if (!sw) return; const on = (e: MessageEvent) => { if (e.data?.type === 'elo-aviso') qcShell.invalidateQueries({ queryKey: getListNotificationsQueryKey() }); }; sw.addEventListener('message', on); return () => sw.removeEventListener('message', on); }, [qcShell]);
  const logout = useLogout();
  const [location, setLocation] = useLocation();
  // Sem sessão, as telas internas levam para o login (e voltam para onde a pessoa estava).
  useEffect(() => { if (signedOut) setLocation(`/login?volta=${encodeURIComponent(location)}`); }, [signedOut]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!user) return <div className="grid min-h-[100dvh] place-items-center bg-background" data-testid="shell-loading"><span className="h-8 w-8 animate-spin rounded-full border-[3px] border-foreground/15 border-t-[#0f9a88]" /></div>;
  const unread = notifications?.filter(item => !item.read && avisoVisivel(item)).length ?? 0;
  const handleLogout = () => logout.mutate(undefined, { onSuccess: () => setLocation('/login') });
  return <Shell userName={user.name || 'Responsável'} photo={objectUrl((user as { photoUrl?: string | null }).photoUrl)} unread={unread} onLogout={handleLogout} bare={bare} hideHeader={hideHeader} caregiver={user.role === 'caregiver'}>{children}<AvisoNaTela item={aviso.fresh} onClose={aviso.dismiss} /><IncomingCallWatcher /></Shell>;
}

const TRIP_IMG: Record<string, string> = { board: '/home/card-transporte.webp', alight: '/home/card-transporte.webp', school: '/home/card-escola.webp', trip: '/home/card-passeio.webp', other: '/home/card-escola.webp' };

function PromoAvisos() {
  // Quem aceitou este convite antes só deu a permissão; aqui o aparelho passa a receber de verdade.
  useEffect(() => { try { if (localStorage.getItem('elo.promo.avisos') !== '1') return; if ('Notification' in window && Notification.permission === 'granted') ligarAvisos().then(() => localStorage.setItem('elo.promo.avisos', '2')).catch(() => {}); } catch { /* modo privado */ } }, []);
  const [show, setShow] = useState(() => typeof Notification !== 'undefined' && Notification.permission === 'default' && !localStorage.getItem('elo.promo.avisos'));
  if (!show) return null;
  const close = () => { localStorage.setItem('elo.promo.avisos', '1'); setShow(false); };
  return <div className="promo-pill fixed bottom-[calc(max(14px,env(safe-area-inset-bottom))+84px)] left-1/2 z-30 flex w-[calc(100%-2.5rem)] max-w-[420px] -translate-x-1/2 items-center gap-3 rounded-full py-2 pl-2 pr-2" data-testid="promo-avisos">
    <span className="tile tile-teal !h-9 !w-9 shrink-0 !rounded-full"><IconBell size={17} /></span>
    <button className="min-w-0 flex-1 text-left" onClick={() => { ligarAvisos().then(() => { close(); localStorage.setItem('elo.promo.avisos', '2'); }, close); }} data-testid="button-promo-avisos"><strong className="block truncate text-[14.5px] font-semibold">Ative as notificações</strong><small className="block truncate text-[12.5px] text-muted-foreground">Saiba na hora que seu filho embarcou</small></button>
    <button onClick={close} aria-label="Dispensar" className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-muted-foreground transition hover:bg-foreground/[.06]"><X size={16} /></button>
  </div>;
}

function HomePage() {
  const { data: me } = useGetCurrentUser({ query: { queryKey: getGetCurrentUserQueryKey(), retry: false } });
  const [, go] = useLocation();
  useEffect(() => { if (me?.role === 'caregiver') go(SO_TRANSPORTE ? '/trajeto' : '/casa'); }, [me?.role]); // eslint-disable-line react-hooks/exhaustive-deps
  const { data, isLoading, isError, refetch } = useGetDashboard({ query: { queryKey: getGetDashboardQueryKey(), retry: false } });
  const { data: notifications } = useListNotifications({ query: { queryKey: getListNotificationsQueryKey(), retry: false } });
  const kids = (data?.children ?? []) as Kid[];
  const [selected, setSelected] = useState<number | null>(() => { const v = Number(typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('elo.kid') : 0); return v || null; });
  const activeId = (selected && kids.some(k => k.id === selected) ? selected : null) ?? kids[0]?.id ?? null;
  const { van, events, places, route: direta } = useChildVan(activeId);
  const rota = useRota(activeId, !!van);
  const route = useMemo(() => rotaNoMapa(rota) ?? direta, [rota, direta]);
  const family = useFamilyLive(kids, kids.length > 1);
  const now = useNow();
  const faltas = useFaltas(activeId);
  const routineResults = useQueries({ queries: kids.map(child => ({ queryKey: getListRoutinesQueryKey(child.id), queryFn: () => listRoutines(child.id), refetchInterval: 15_000 })) });
  useEffect(() => { if (activeId) sessionStorage.setItem('elo.kid', String(activeId)); }, [activeId]);
  if (isLoading) return <AppShell hideHeader><LoadingPage /></AppShell>;
  if (isError || !data) return <AppShell hideHeader><ErrorState onRetry={() => refetch()} /></AppShell>;
  const today = bahiaToday();
  const unread = notifications?.filter(item => !item.read && avisoVisivel(item)).length ?? 0;
  const kid = kids.find(k => k.id === activeId);
  const name = kidName(kid);
  const trip = tripStatus(van, events, kid, now);
  const absent = !trip.onboard && absentNow(faltas.todayItem);
  const status = absent ? { ...trip, headline: `${name} não vai hoje${faltas.todayItem?.period === 'volta' ? ' na volta' : faltas.todayItem?.period === 'ida' ? ' na ida' : ''}` } : trip;
  const feed = routineResults.flatMap((result, i) => (result.data ?? []).filter(item => item.category === 'transport' && doTransporte(item) && item.date?.slice(0, 10) === today).map(item => ({ ...item, kid: kids[i] }))).sort((x, y) => y.time.localeCompare(x.time));
  const lastFor = (id: number) => feed.find(item => item.kid?.id === id);
  const firstName = data.user?.name?.split(' ')[0] || '';
  const placeRows = ([['school', 'Escola', places.school], ['home', 'Casa', places.home]] as const).filter(([, , place]) => place);
  const forYou = [
    { href: '/trajeto', img: '/home/van.webp', label: 'Ao vivo', badge: status.live ? 'Ao vivo' : '' },
    { href: '/rotina', img: '/home/relogio.webp', label: 'Histórico', badge: '' },
    { href: '/criancas', img: '/home/pulseira.webp', label: 'Pulseira', badge: '' },
    SO_TRANSPORTE ? { href: '/embarque', img: '/home/mochila.webp', label: 'Embarque', badge: '' } : { href: '/trajeto', img: '/home/mochila.webp', label: 'Escola', badge: '' },
  ];
  return <AppShell hideHeader><div className="space-y-7 pb-16">
    <div className="flex items-center justify-between gap-3 lg:hidden">
      <div className="flex items-center gap-2"><Logo alfa /></div>
      <Link href="/notificacoes" className="relative flex shrink-0 items-center gap-1.5 rounded-full bg-foreground/[.06] px-3.5 py-2 text-[14px] font-semibold" data-testid="link-home-avisos"><IconBell size={17} />Avisos{unread > 0 && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[#ff3b30]" />}</Link>
    </div>
    <Link href="/trajeto" className="-mt-3 flex min-w-0 items-center gap-2 lg:mt-0" data-testid="link-home-status">
      <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${status.live ? 'bg-[#16c2ac] shadow-[0_0_0_4px_rgba(22,194,172,.2)]' : 'bg-foreground/25'}`} />
      <span className="truncate text-[15px] font-semibold lg:text-[30px] lg:font-bold lg:tracking-[-.03em]">{kids.length ? (status.live ? status.headline : `Olá${firstName ? `, ${firstName}` : ''}`) : `Olá${firstName ? `, ${firstName}` : ''}`}</span>
      <ChevronRight size={16} className="shrink-0 text-foreground/40" />
    </Link>

    {kids.length === 0 ? <Card><p className="font-display text-[24px] font-bold tracking-[-.02em]">Comece pelo seu filho</p><p className="mt-1 text-[16px] text-muted-foreground">Crie o perfil da criança e acompanhe ao vivo o transporte escolar: embarque, trajeto e desembarque.</p><Link href="/criancas" className="mt-5 inline-flex rounded-2xl bg-foreground px-5 py-3.5 text-[16px] font-semibold text-background" data-testid="link-create-first-child">Adicionar criança</Link></Card> : <div className="grid gap-7 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start lg:gap-8"><div className="space-y-7 lg:order-2">
      <div className="kid-tabs -mx-5 -mt-2 flex gap-1 overflow-x-auto border-b border-foreground/10 px-3">{kids.map(child => { const on = child.id === activeId; return <button key={child.id} onClick={() => setSelected(child.id)} className={`kid-tab flex shrink-0 items-center gap-2 px-3 pb-3 pt-1 text-[15px] font-semibold ${on ? 'kid-tab-on text-foreground' : 'text-muted-foreground'}`} data-testid={`button-home-child-${child.id}`}><Face kid={child} size={30} />{kidName(child)}</button>; })}</div>

      <div className="space-y-3">
        <Link href="/trajeto" onClick={() => sessionStorage.setItem('elo.trajeto', String(activeId))} className="where flex items-center gap-3 rounded-full py-2 pl-5 pr-2" data-testid="link-where">
          <MapPin size={21} strokeWidth={2.4} className="shrink-0" />
          <span className="min-w-0 flex-1 truncate font-display text-[19px] font-bold tracking-[-.01em]">Onde está {name}?</span>
          <span className="where-btn flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-[14px] font-semibold">{status.live ? <><span className="h-2 w-2 rounded-full bg-[#16c2ac]" />Ao vivo</> : <><Clock3 size={15} />Ver mapa</>}</span>
        </Link>
        {placeRows.length > 0 && <div className="divide-y divide-foreground/10">{placeRows.map(([key, title, place]) => { const dest = !absent && route && route.to === key; return <Link key={key} href="/trajeto" className="flex items-center gap-3.5 py-3" data-testid={`row-place-${key}`}><span className="place-tile"><span>{key === 'home' ? <IconHomeSmall /> : <IconSchoolSmall />}</span></span><span className="min-w-0 flex-1"><strong className="block text-[16px] font-semibold">{title}</strong><small className="block truncate text-[13.5px] text-muted-foreground">{place?.label}</small></span>{dest && route ? <span className="shrink-0 text-[13.5px] font-semibold text-muted-foreground">{route.kind === 'live' ? `faltam ${kmText(route.distance)}` : kmText(route.distance)}</span> : <ChevronRight size={18} className="text-foreground/30" />}</Link>; })}</div>}
      </div>

      {van && activeId && <FaltaCard childId={activeId} name={name} faltas={faltas} />}

      <section>
        <h2 className="mb-3 font-display text-[22px] font-bold tracking-[-.01em]">Para você</h2>
        <div className="grid grid-cols-4 gap-3">{forYou.map(item => <Link key={item.label} href={item.href} className="relative text-center" data-testid={`foryou-${item.label.toLowerCase()}`}>{item.badge && <span className="foryou-badge">{item.badge}</span>}<span className="foryou"><img src={item.img} alt="" loading="lazy" /></span><span className="mt-1.5 block text-[13.5px] font-semibold">{item.label}</span></Link>)}</div>
      </section>

      </div><div className="min-w-0 space-y-7">
      <section>
        <h2 className="mb-3 font-display text-[22px] font-bold tracking-[-.01em]">Ao vivo agora</h2>
        {kids.length > 1 ? <div className="live-card h-[min(62vh,440px)] lg:h-[480px]" data-testid="card-live-family"><FamilyMap list={family ?? []} interactive={false} pad={{ top: 80, bottom: 60 + Math.min(kids.length, 3) * 72, left: 50, right: 50 }} /><button className="absolute inset-0 z-[4]" aria-label="Abrir todos no mapa" onClick={() => { sessionStorage.setItem('elo.trajeto', 'todos'); go('/trajeto'); }} /><div className="live-panel absolute inset-x-3 bottom-3 z-10 max-h-[60%] overflow-y-auto rounded-[20px] px-4 py-1 shadow-[0_10px_30px_-10px_rgba(0,0,0,.35)]">{family ? <FamilyRows list={family} onKid={id => { sessionStorage.setItem('elo.trajeto', String(id)); sessionStorage.setItem('elo.kid', String(id)); go('/trajeto'); }} /> : <div className="skeleton my-3 h-24 rounded-xl" />}</div></div> :
        <Link href="/trajeto" className="live-card block h-[min(46vh,340px)] lg:h-[460px]" data-testid="card-live-trip">
          {van || places.home || places.school ? <LiveMap van={van ?? null} kid={kid} places={places} route={route} inset={110} interactive={false} /> : <div className="map-bg absolute inset-0" />}
          <div className="live-panel absolute inset-x-3 bottom-3 z-10 rounded-[20px] p-3.5 shadow-[0_10px_30px_-10px_rgba(0,0,0,.35)]">
            <div className="flex items-center gap-3">
              <Face kid={kid} size={44} />
              <div className="min-w-0 flex-1"><p className="truncate text-[17px] font-bold leading-tight">{van === null && !status.last ? `Conectar ${name} ao transporte` : status.headline}</p><p className="mt-0.5 truncate text-[13.5px] text-muted-foreground">{van ? (status.live && !absent && routeLabel(route, name) ? routeLabel(route, name) : `Transporte${status.live ? ` · ${status.kmh} km/h` : ''}`) : van === null ? (status.last?.description || 'Use o código enviado pela empresa de transporte') : 'Carregando…'}</p></div>
              <ChevronRight size={18} className="shrink-0 text-foreground/40" />
            </div>
          </div>
        </Link>}
      </section>

      <section>
        <h2 className="mb-3 font-display text-[22px] font-bold tracking-[-.01em]">Hoje com seus filhos</h2>
        <div className="trip-cards -mx-5 flex gap-3 overflow-x-auto scroll-px-5 px-5 pb-1 lg:mx-0 lg:scroll-px-0 lg:px-0">{kids.map(child => { const last = lastFor(child.id); const k = readKind(last?.title); return <Link key={child.id} href="/trajeto" onClick={() => { sessionStorage.setItem('elo.kid', String(child.id)); sessionStorage.setItem('elo.trajeto', String(child.id)); }} className="w-[78%] max-w-[320px] shrink-0" data-testid={`trip-card-${child.id}`}><div className="trip-img"><img src={objectUrl(child.photoUrl) || TRIP_IMG[k]} alt="" loading="lazy" /><span className="trip-chip"><Face kid={child} size={22} />{last ? last.time : 'Sem leitura'}</span></div><p className="mt-2 truncate text-[16px] font-semibold">{last ? readSentence(kidName(child), last.title) : `${kidName(child)} ainda sem leitura hoje`}</p><p className="truncate text-[13.5px] text-muted-foreground">{last?.description || 'A pulseira avisa assim que for lida'}</p></Link>; })}</div>
      </section>

      <section>
        <SectionTitle title="Atividade de hoje" action={<Link href="/rotina" className="text-[15px] font-semibold text-[#0f8f80]" data-testid="link-see-history">Histórico</Link>} />
        <div className="group-ios">{feed.length ? feed.slice(0, 6).map(item => <div key={`${item.kid?.id}-${item.id}`} className="flex items-center gap-3.5 px-4 py-3.5" data-testid={`row-today-${item.id}`}><span className="relative shrink-0"><Face kid={item.kid} size={42} /><span className="absolute -bottom-1 -right-1 rounded-full ring-[2.5px] ring-card"><ReadIcon title={item.title} size={20} /></span></span><div className="min-w-0 flex-1"><p className="truncate text-[16px] font-semibold">{readSentence(kidName(item.kid), item.title)}</p><p className="truncate text-[13px] text-muted-foreground">{item.description}</p></div><span className="text-[16px] font-semibold tabular-nums text-foreground/75">{item.time}</span></div>) : <p className="px-4 py-5 text-[15px] text-muted-foreground">Nenhuma leitura hoje. Quando a pulseira for lida no embarque e no desembarque, aparece aqui na hora.</p>}</div>
      </section>
    </div></div>}
    <PromoAvisos />
  </div></AppShell>;
}

function IconHomeSmall() { return <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 3.2 2.6 11a1 1 0 0 0 1.3 1.5l.6-.5V20a1 1 0 0 0 1 1h4.3v-5.6h4.4V21h4.3a1 1 0 0 0 1-1v-8l.6.5a1 1 0 0 0 1.3-1.5Z" /></svg>; }
function IconSchoolSmall() { return <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 3 1.5 8.5 12 14l8.5-4.45V16h2V8.5Zm-6.5 9.3V16c0 1.9 2.9 3.6 6.5 3.6s6.5-1.7 6.5-3.6v-3.7L12 15.7Z" /></svg>; }

function ChildMini({ child }: { child: Child }) {
  return <Link href={`/criancas/${child.id}`} className="group flex items-center gap-3 rounded-xl p-3 transition hover:bg-muted" data-testid={`card-child-mini-${child.id}`}><span className="grid h-11 w-11 place-items-center rounded-2xl text-lg font-bold" style={{ background: child.accent || 'hsl(var(--accent))', color: 'hsl(var(--accent-foreground))' }}>{(child.preferredName || child.name).slice(0, 1)}</span><span className="min-w-0 flex-1"><strong className="block truncate text-sm">{child.preferredName || child.name}</strong><small className="mt-0.5 block truncate text-xs text-muted-foreground">{child.nextEvent || 'Tudo em dia'}</small></span><ChevronRight size={17} className="text-muted-foreground transition group-hover:translate-x-1" /></Link>;
}

function QuickActions({ open, onToggle, onNavigate }: { open: boolean; onToggle: () => void; onNavigate: (path: string) => void }) {
  const actions = [
    { label: 'Nova tarefa', href: '/casa', Icon: CheckCircle2 },
    { label: 'Rotina da casa', href: '/casa', Icon: CalendarClock },
    { label: 'Gerar link', href: '/acessos', Icon: Send },
    { label: 'Adicionar criança', href: '/criancas', Icon: UserRound },
    { label: 'Ver notificações', href: '/notificacoes', Icon: Bell },
  ];
  return <div className="fixed bottom-24 right-5 z-30 flex flex-col items-end gap-3 sm:bottom-8 sm:right-8">{open && <div className="w-64 rounded-2xl border border-border bg-card p-2 shadow-2xl"><p className="px-3 pb-2 pt-1 font-data text-[10px] font-bold tracking-[.18em] text-muted-foreground">AÇÕES RÁPIDAS</p>{actions.map(({ label, href, Icon }) => <button key={label} onClick={() => onNavigate(href)} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition hover:bg-muted" data-testid={`quick-action-${label.toLowerCase().replaceAll(' ', '-')}`}><span className="grid h-8 w-8 place-items-center rounded-xl bg-secondary text-secondary-foreground"><Icon size={16} /></span><span className="flex-1">{label}</span><ChevronRight size={15} className="text-muted-foreground" /></button>)}</div>}<button onClick={onToggle} aria-label={open ? 'Fechar ações rápidas' : 'Abrir ações rápidas'} className="grid h-14 w-14 place-items-center rounded-[21px] bg-primary text-primary-foreground shadow-xl transition hover:scale-105" data-testid="button-quick-actions"><span className="relative block h-6 w-9"><span className="absolute left-0 top-1 h-5 w-5 rounded-full border-2 border-current" /><span className="absolute right-0 top-1 h-5 w-5 rounded-full border-2 border-current" /></span>{open ? <X size={18} /> : <Plus className="absolute" size={16} />}</button></div>;
}

const relationshipOptions = ['Mãe', 'Pai', 'Avó/Avô', 'Tutor(a)', 'Outro responsável'];

function CirclePage() {
  const { data: members, isLoading, isError, refetch } = useListFamilyMembers({ query: { queryKey: getListFamilyMembersQueryKey() } });
  const create = useCreateFamilyMember();
  const update = useUpdateFamilyMember();
  const remove = useDeleteFamilyMember();
  const { show, notice } = useNotice();
  const [editing, setEditing] = useState<FamilyMember | null>(null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', phone: '', relationship: 'Outro responsável', password: '' });
  const [error, setError] = useState('');
  const openCreate = () => { setEditing(null); setForm({ name: '', email: '', phone: '', relationship: 'Outro responsável', password: '' }); setError(''); setOpen(true); };
  const openEdit = (member: FamilyMember) => { setEditing(member); setForm({ name: member.name, email: member.email, phone: member.phone, relationship: member.relationship, password: '' }); setError(''); setOpen(true); };
  const save = () => {
    setError('');
    if (editing) {
      update.mutate({ memberId: editing.id, data: { name: form.name, phone: form.phone, relationship: form.relationship as 'Mãe' } }, { onSuccess: () => { show('Pessoa atualizada.'); setEditing(null); setOpen(false); void refetch(); }, onError: cause => setError(cause instanceof Error ? cause.message.replace(/^HTTP \d+ [^:]+:\s*/, '') : 'Não foi possível atualizar.') });
      return;
    }
    create.mutate({ data: { ...form, relationship: form.relationship as 'Mãe' } }, { onSuccess: () => { show('Acesso criado. A pessoa já pode entrar com e-mail e senha.'); setEditing(null); setOpen(false); void refetch(); }, onError: cause => setError(cause instanceof Error ? cause.message.replace(/^HTTP \d+ [^:]+:\s*/, '') : 'Não foi possível criar o acesso.') });
  };
  if (isLoading) return <AppShell><LoadingPage /></AppShell>;
  if (isError) return <AppShell><ErrorState onRetry={() => refetch()} /></AppShell>;
  const list = members ?? [];
  return <AppShell><div className="stagger">
    <PageHeader eyebrow="quem acompanha" title="Pessoas" description="Pai, mãe e avós: cada um acompanha a van no próprio celular." action={<Button onClick={openCreate} data-testid="button-add-circle-member"><Plus size={17} /> Criar acesso</Button>} />
    <div className="mb-6 flex flex-wrap gap-3">{!SO_TRANSPORTE && <Link href="/acessos" className="inline-flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-2.5 text-sm font-semibold hover:bg-muted"><LockKeyhole size={16} /> Links temporários</Link>}<span className="rounded-xl bg-accent/40 px-4 py-2.5 text-sm font-semibold text-accent-foreground">{list.length} {list.length === 1 ? 'pessoa' : 'pessoas'} com conta</span></div>
    {list.length ? <div className="grid gap-4 md:grid-cols-2">{list.map(member => <Card key={member.id} className="flex items-start gap-4"><span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-accent text-lg font-bold text-accent-foreground">{member.name.slice(0, 1).toUpperCase()}</span><div className="min-w-0 flex-1"><div className="flex flex-wrap items-start justify-between gap-2"><div><h2 className="font-display text-xl font-bold">{member.name}</h2><p className="mt-1 text-sm text-primary">{member.relationship}</p></div><div className="flex gap-1"><button className="rounded-lg p-2 text-muted-foreground hover:bg-muted hover:text-foreground" onClick={() => openEdit(member)} aria-label={`Editar ${member.name}`}><Pencil size={16} /></button><button className="rounded-lg p-2 text-muted-foreground hover:bg-destructive/10 hover:text-destructive" onClick={() => { if (window.confirm(`Remover ${member.name} do círculo?`)) remove.mutate({ memberId: member.id }, { onSuccess: () => { show('Pessoa removida.'); void refetch(); } }); }} aria-label={`Remover ${member.name}`}><Trash2 size={16} /></button></div></div><p className="mt-3 truncate text-sm text-muted-foreground">{member.email}</p><p className="mt-1 text-sm text-muted-foreground">{member.phone}</p></div></Card>)}</div> : <EmptyState title="Seu círculo começa aqui" text="Crie um acesso para outro responsável acompanhar o cuidado com uma conta própria." action={<Button onClick={openCreate}><Plus size={17} /> Criar acesso</Button>} />}
    <Card className="mt-6 border-primary/15 bg-primary/[.03]"><div className="flex items-start gap-3"><ShieldCheck size={20} className="mt-0.5 shrink-0 text-primary" /><div><h2 className="font-display text-lg font-bold">Uma conta para cada responsável</h2><p className="mt-1 text-sm leading-relaxed text-muted-foreground">A pessoa entra com o próprio e-mail e senha.{!SO_TRANSPORTE && ' Para escola, cuidador ou um acesso pontual, use um link temporário separado.'}</p></div></div></Card>
    <div className="fixed inset-0 z-50 grid place-items-center bg-foreground/30 p-5" hidden={!open} role="dialog" aria-modal="true"><div className="w-full max-w-lg rounded-3xl border border-border bg-background p-6 shadow-2xl"><div className="flex items-start justify-between"><div><p className="font-data text-[10px] uppercase tracking-[.2em] text-primary">{editing ? 'editar pessoa' : 'novo acesso'}</p><h2 className="mt-1 font-display text-2xl font-bold">{editing ? 'Editar pessoa' : 'Criar acesso'}</h2></div><button onClick={() => { setOpen(false); setEditing(null); }} className="rounded-xl p-2 hover:bg-muted"><X size={18} /></button></div><div className="mt-6 space-y-4"><p className="text-sm text-muted-foreground">{editing ? 'Atualize os dados do responsável.' : 'A pessoa poderá entrar no ELO usando estes dados.'}</p><Field label="Nome completo" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /><div className="grid gap-4 sm:grid-cols-2"><Field label="E-mail de acesso" type="email" value={form.email} disabled={!!editing} onChange={e => setForm({ ...form, email: e.target.value })} /><Field label="Celular" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} /></div><label className="block"><span className="mb-1.5 block text-xs font-semibold text-foreground/75">Parentesco</span><select className="w-full rounded-xl border border-input bg-background px-3.5 py-3 text-sm" value={form.relationship} onChange={e => setForm({ ...form, relationship: e.target.value })}>{relationshipOptions.map(option => <option key={option}>{option}</option>)}</select></label>{!editing && <Field label="Senha provisória" type="password" minLength={6} value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} />}</div><p className="mt-3 min-h-5 text-sm text-destructive">{error}</p><div className="mt-3 flex justify-end gap-2"><Button variant="ghost" onClick={() => { setOpen(false); setEditing(null); }}>Cancelar</Button><Button onClick={save} disabled={form.name.length < 2 || form.phone.length < 8 || (!editing && (form.email.length < 5 || form.password.length < 6))}>{(create.isPending || update.isPending) ? 'Salvando...' : editing ? 'Salvar alterações' : 'Criar acesso'}</Button></div></div></div>
    <Notice message={notice} />
  </div></AppShell>;
}

function MenuPage() {
  const [, setLocation] = useLocation();
  const { data: me } = useGetCurrentUser({ query: { queryKey: getGetCurrentUserQueryKey(), retry: false } });
  const caregiver = me?.role === 'caregiver';
  const all = [
    { href: '/casa', icon: IconCasa, title: 'Casa', text: 'Rotina, agenda e tarefas de quem cuida', tile: 'tile-amber' },
    { href: '/criancas', icon: IconHeart, title: 'Crianças', text: 'Perfil e dados de cada criança', tile: 'tile-coral' },
    { href: '/embarque', icon: MapPin, title: 'Embarque', text: 'Casa, condomínio ou ponto de encontro', tile: 'tile-amber' },
    { href: '/plano', icon: Check, title: 'Plano', text: 'Situação, renovação e pagamentos', tile: 'tile-teal' },
    { href: '/pessoas', icon: IconPeople, title: 'Pessoas', text: 'Quem mais acompanha o transporte', tile: 'tile-blue' },
    { href: '/indique', icon: HandCoins, title: 'Indique e ganhe', text: 'Desconto no seu plano a cada família', tile: 'tile-teal' },
    { href: '/configuracoes', icon: IconUser, title: 'Conta', text: 'Foto, dados, avisos, senha e excluir conta', tile: 'tile-ink' },
    { href: '/notificacoes', icon: IconBell, title: 'Notificações', text: 'Avisos de cada leitura da pulseira', tile: 'tile-red' },
    { href: '/acessos', icon: IconLink, title: 'Links temporários', text: 'Acessos com prazo e permissões', tile: 'tile-teal' },
    { href: '/termos', icon: IconDoc, title: 'Termos de uso', text: 'Como o ELO funciona', tile: 'tile-gray' },
    { href: '/privacidade', icon: IconShield, title: 'Privacidade', text: 'Proteção dos seus dados', tile: 'tile-gray' },
  ];
  const hidden = [...(caregiver ? ['/pessoas', '/acessos', '/indique', '/embarque', '/plano'] : []), ...(SO_TRANSPORTE ? ['/casa', '/acessos'] : [])];
  const pick = (...paths: string[]) => all.filter(item => paths.includes(item.href) && !hidden.includes(item.href));
  const groups = [pick('/casa', '/criancas', '/embarque', '/pessoas'), pick('/plano', '/indique'), pick('/configuracoes', '/notificacoes', '/acessos'), pick('/termos', '/privacidade')].filter(group => group.length);
  return <AppShell><div className="stagger"><div className="mb-6 flex max-w-2xl items-center justify-between lg:max-w-none"><h1 className="text-[34px] font-bold leading-[1.08] tracking-[-.03em] md:text-[44px]">Menu</h1><ThemeSwitch /></div><div className="grid max-w-2xl gap-6 lg:max-w-none lg:grid-cols-2 lg:items-start">{groups.map((group, gi) => <div key={gi} className="group-ios">{group.map(item => { const Icon = item.icon; return <button key={item.href} onClick={() => setLocation(item.href)} className="flex w-full items-center gap-3.5 px-4 py-3 text-left transition active:bg-foreground/[.04]" data-testid={`menu-${item.title.toLowerCase().replaceAll(' ', '-')}`}><span className={`tile ${item.tile}`}><Icon size={19} strokeWidth={2} /></span><span className="min-w-0 flex-1"><strong className="block text-[16px] font-semibold">{item.title}</strong><small className="block truncate text-[13px] text-muted-foreground">{item.text}</small></span><ChevronRight size={18} className="text-foreground/30" /></button>; })}</div>)}</div></div></AppShell>;
}

function ChildrenPage() {
  const { data: children, isLoading, isError, refetch } = useListChildren({ query: { queryKey: getListChildrenQueryKey() } });
  const create = useCreateChild();
  const qc = useQueryClient();
  const { show, notice } = useNotice();
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState({ name: '', preferredName: '', birthDate: '', allergies: '', notes: '' });
  const [newPhoto, setNewPhoto] = useState('');
  const save = () => {
    if (!form.name.trim()) { show('Informe o nome completo'); return; }
    if (!form.birthDate) { show('Informe a data de nascimento'); return; }
    create.mutate({ data: { ...form, photoUrl: newPhoto || undefined } }, { onSuccess: () => { qc.invalidateQueries({ queryKey: getListChildrenQueryKey() }); qc.invalidateQueries({ queryKey: getGetDashboardQueryKey() }); setForm({ name: '', preferredName: '', birthDate: '', allergies: '', notes: '' }); setNewPhoto(''); setFormOpen(false); show('Perfil criado com cuidado'); } });
  };
  if (isLoading) return <AppShell><LoadingPage /></AppShell>;
  if (isError) return <AppShell><ErrorState onRetry={() => refetch()} /></AppShell>;
  return <AppShell><div className="stagger"><PageHeader title="Crianças" description="Quem usa a pulseira no transporte." action={<Button className="self-start !rounded-full" onClick={() => setFormOpen(value => !value)} data-testid="button-open-child-form"><Plus size={17} /> Nova criança</Button>} />
     {formOpen && <Card className="mb-6 border-secondary/60 bg-secondary/10"><div className="mb-5 flex items-center justify-between"><div><h2 className="font-display text-xl font-bold">Nova criança</h2><p className="mt-1 text-sm text-muted-foreground">Nome, foto e nascimento. A pulseira vem em seguida.</p></div><button onClick={() => setFormOpen(false)} className="rounded-lg p-2 hover:bg-secondary/40" data-testid="button-close-child-form"><X size={18} /></button></div><div className="mb-5"><PhotoPicker label="foto da criança" photoUrl={newPhoto} fallback="🧒" onUploaded={setNewPhoto} show={show} /></div><div className="grid gap-4 md:grid-cols-3"><Field label="Nome completo" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Como está na certidão" data-testid="input-child-name" /><Field label="Como prefere chamar" value={form.preferredName} onChange={e => setForm({ ...form, preferredName: e.target.value })} placeholder="Opcional" data-testid="input-child-preferred-name" /><Field label="Data de nascimento" type="date" value={form.birthDate} onChange={e => setForm({ ...form, birthDate: e.target.value })} data-testid="input-child-birth-date" /></div>{!SO_TRANSPORTE && <div className="mt-4 grid gap-4 md:grid-cols-2"><TextField label="Alergias" value={form.allergies} onChange={e => setForm({ ...form, allergies: e.target.value })} placeholder="Ex.: amendoim, dipirona, nenhuma" data-testid="input-child-allergies" /><TextField label="Uma nota importante" value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} placeholder="Algo que ajude quem cuida..." data-testid="input-child-notes" /></div>}<div className="mt-5 flex justify-end"><Button onClick={save} disabled={!form.name.trim() || create.isPending} data-testid="button-save-child">{create.isPending ? 'Salvando...' : 'Salvar perfil'}</Button></div></Card>}
     {children?.length ? <div className="grid gap-3 md:grid-cols-2">{children.map(child => <Link key={child.id} href={`/criancas/${child.id}`} className="lift flex items-center gap-4 rounded-[24px] bg-card p-3.5 pr-4 shadow-[0_1px_2px_rgba(11,31,30,.04),0_12px_32px_-22px_rgba(11,31,30,.35)]" data-testid={`link-child-${child.id}`}><Face kid={child as Kid} size={68} /><span className="min-w-0 flex-1"><b className="block truncate text-[20px] font-bold tracking-[-.025em]">{child.preferredName || child.name}</b>{subNome(child) && <small className="mt-0.5 block truncate text-[14.5px] text-muted-foreground">{subNome(child)}</small>}</span><ChevronRight size={20} className="shrink-0 text-foreground/35" /></Link>)}</div> : <EmptyState title="Ainda não há crianças aqui" text="Crie o perfil do seu filho, vincule a pulseira e acompanhe a van ao vivo." action={<Button onClick={() => setFormOpen(true)} data-testid="button-empty-add-child"><Plus size={17} /> Criar primeiro perfil</Button>} />}
  </div><Notice message={notice} /></AppShell>;
}

/** Foto grande do perfil: toque para colocar ou trocar. */
function FotoCrianca({ child, onDone, show }: { child: { id: number; name: string; preferredName?: string | null; photoUrl?: string | null }; onDone: () => void; show: (m: string) => void }) {
  const [busy, setBusy] = useState(false);
  const pick = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    try { const objectPath = await uploadObject(file); const r = await fetch(`/api/children/${child.id}/photo`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ objectPath }) }); if (!r.ok) throw new Error(); onDone(); show('Foto salva'); } catch { show('Não foi possível enviar a foto'); } finally { setBusy(false); }
  };
  return <label className="relative block shrink-0 cursor-pointer"><span className="grid h-[92px] w-[92px] place-items-center overflow-hidden rounded-full bg-accent text-[34px] font-bold text-accent-foreground">{child.photoUrl ? <img src={objectUrl(child.photoUrl)} alt={`Foto de ${child.preferredName || child.name}`} className={`h-full w-full object-cover ${busy ? 'opacity-40' : ''}`} /> : (child.preferredName || child.name).slice(0, 1)}</span><span className="absolute -bottom-0.5 -right-0.5 grid h-9 w-9 place-items-center rounded-full border-[3px] border-background bg-[#0f8f80] text-white"><Camera size={16} /></span><input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={busy} aria-label="Colocar foto da criança" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; void pick(f); }} data-testid="input-child-photo" /></label>;
}

function ChildPage() {
  const { id } = useParams<{ id: string }>();
  const childId = Number(id);
  const { data: child, isLoading, isError, refetch } = useGetChild(childId, { query: { enabled: !!childId, queryKey: getGetChildQueryKey(childId) } });
  const update = useUpdateChild();
  const del = useDeleteChild();
  const [, go] = useLocation();
  const createContact = useCreateContact();
  const createCare = useCreateCare();
  const qc = useQueryClient();
  const { show, notice } = useNotice();
  const [editing, setEditing] = useState(false);
  const [contactOpen, setContactOpen] = useState(false);
  const [careOpen, setCareOpen] = useState(false);
  const [profile, setProfile] = useState({ name: '', preferredName: '', birthDate: '', notes: '' });
  const [contact, setContact] = useState({ name: '', relationship: '', phone: '', notes: '' });
  const [care, setCare] = useState({ title: '', description: '', category: 'atenção', time: '' });
  const startEdit = () => { if (!child) return; setProfile({ name: child.name, preferredName: child.preferredName || '', birthDate: child.birthDate || '', notes: child.notes || '' }); setEditing(true); };
  if (isLoading) return <AppShell><LoadingPage /></AppShell>;
  if (isError || !child) return <AppShell><ErrorState onRetry={() => refetch()} /></AppShell>;
  const saveProfile = () => update.mutate({ childId, data: profile }, { onSuccess: () => { qc.invalidateQueries({ queryKey: getGetChildQueryKey(childId) }); qc.invalidateQueries({ queryKey: getListChildrenQueryKey() }); setEditing(false); show('Perfil atualizado'); } });
  return <AppShell><div className="stagger"><Link href="/criancas" className="mb-6 inline-flex items-center gap-1.5 text-sm font-semibold text-muted-foreground hover:text-primary" data-testid="link-back-children">← Crianças</Link><div className="mb-8 flex flex-col justify-between gap-5 md:flex-row md:items-end"><div className="flex items-center gap-4"><FotoCrianca child={child} show={show} onDone={() => { qc.invalidateQueries({ queryKey: getGetChildQueryKey(childId) }); qc.invalidateQueries({ queryKey: getListChildrenQueryKey() }); qc.invalidateQueries({ queryKey: getGetDashboardQueryKey() }); }} /><div className="min-w-0"><h1 className="text-[34px] font-bold leading-[1.05] tracking-[-.04em]">{child.preferredName || child.name}</h1>{subNome(child) && <p className="mt-1.5 text-[15px] text-muted-foreground">{subNome(child)}</p>}</div></div><div className="flex gap-2"><Button variant="ghost" onClick={startEdit} data-testid="button-edit-child"><Pencil size={16} /> Editar perfil</Button><Link href="/pessoas" className="inline-flex items-center gap-2 rounded-xl bg-secondary px-4 py-2.5 text-sm font-semibold text-secondary-foreground" data-testid="link-share-child"><Send size={16} /> Compartilhar</Link></div></div>
    <div className="grid gap-6 lg:grid-cols-[1.05fr_1fr]"><Card><SectionTitle title="Sobre" />{editing ? <div className="space-y-4"><Field label="Nome completo" value={profile.name} onChange={e => setProfile({ ...profile, name: e.target.value })} data-testid="input-edit-child-name" /><Field label="Nome preferido" value={profile.preferredName} onChange={e => setProfile({ ...profile, preferredName: e.target.value })} data-testid="input-edit-child-preferred" /><Field label="Nascimento" type="date" value={profile.birthDate} onChange={e => setProfile({ ...profile, birthDate: e.target.value })} data-testid="input-edit-child-date" />{!SO_TRANSPORTE && <TextField label="Notas" value={profile.notes} onChange={e => setProfile({ ...profile, notes: e.target.value })} data-testid="input-edit-child-notes" />}<div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setEditing(false)} data-testid="button-cancel-edit">Cancelar</Button><Button onClick={saveProfile} disabled={update.isPending} data-testid="button-save-edit">{update.isPending ? 'Salvando...' : 'Salvar alterações'}</Button></div></div> : <div className="space-y-5"><InfoLine icon={CalendarClock} label="Nascimento" value={formatDate(child.birthDate)} />{!SO_TRANSPORTE && <InfoLine icon={Heart} label="Nota de cuidado" value={child.notes || 'Nenhuma nota adicionada'} />}</div>}</Card>{!SO_TRANSPORTE && <Card><SectionTitle title="Pessoas autorizadas" action={<Link href="/pessoas" className="text-xs font-semibold text-primary" data-testid="link-authorized-people">Gerenciar</Link>} />{child.authorizedPeople?.length ? <div className="space-y-3">{child.authorizedPeople.map((person, i) => <div key={`${person.name}-${i}`} className="flex items-center gap-3 rounded-xl bg-muted/60 p-3"><span className="grid h-9 w-9 place-items-center rounded-full bg-accent text-sm font-bold text-accent-foreground">{person.name.slice(0, 1)}</span><div className="min-w-0 flex-1"><p className="text-sm font-semibold">{person.name}</p><p className="text-xs text-muted-foreground">{person.role}</p></div><Badge tone={person.status === 'active' ? 'good' : 'neutral'}>{person.status}</Badge></div>)}</div> : <p className="rounded-xl bg-muted/60 p-4 text-sm leading-relaxed text-muted-foreground">Nenhuma pessoa tem acesso agora. Compartilhe somente quando for necessário.</p>}</Card>}</div>
    {!SO_TRANSPORTE && <div className="mt-6 grid gap-6 lg:grid-cols-2"><Card><SectionTitle title="Contatos importantes" action={<Button variant="ghost" className="px-2" onClick={() => setContactOpen(value => !value)} data-testid="button-add-contact"><Plus size={16} /> Adicionar</Button>} />{contactOpen && <div className="mb-5 space-y-3 rounded-xl border border-border bg-muted/40 p-4"><Field label="Nome" value={contact.name} onChange={e => setContact({ ...contact, name: e.target.value })} data-testid="input-contact-name" /><div className="grid gap-3 sm:grid-cols-2"><Field label="Relação" value={contact.relationship} onChange={e => setContact({ ...contact, relationship: e.target.value })} data-testid="input-contact-relationship" /><Field label="Telefone" value={contact.phone} onChange={e => setContact({ ...contact, phone: e.target.value })} data-testid="input-contact-phone" /></div><TextField label="Observação" value={contact.notes} onChange={e => setContact({ ...contact, notes: e.target.value })} data-testid="input-contact-notes" /><Button onClick={() => createContact.mutate({ childId, data: contact }, { onSuccess: () => { qc.invalidateQueries({ queryKey: getGetChildQueryKey(childId) }); setContactOpen(false); setContact({ name: '', relationship: '', phone: '', notes: '' }); show('Contato adicionado'); } })} disabled={!contact.name || !contact.relationship || !contact.phone} data-testid="button-save-contact">Salvar contato</Button></div>}{child.contacts?.length ? <div className="space-y-2">{child.contacts.map(item => <div key={item.id} className="flex items-center gap-3 rounded-xl border border-border/70 p-3"><span className="grid h-9 w-9 place-items-center rounded-full bg-primary/10 text-primary"><Phone size={15} /></span><div className="min-w-0 flex-1"><p className="text-sm font-semibold">{item.name}</p><p className="text-xs text-muted-foreground">{item.relationship} · {item.phone}</p></div><ChevronRight size={16} className="text-muted-foreground" /></div>)}</div> : !contactOpen && <p className="text-sm text-muted-foreground">Adicione quem deve ser encontrado rapidamente.</p>}</Card>
      <Card><SectionTitle title="Cuidados" action={<Button variant="ghost" className="px-2" onClick={() => setCareOpen(value => !value)} data-testid="button-add-care"><Plus size={16} /> Adicionar</Button>} />{careOpen && <div className="mb-5 space-y-3 rounded-xl border border-border bg-muted/40 p-4"><Field label="Título" value={care.title} onChange={e => setCare({ ...care, title: e.target.value })} data-testid="input-care-title" /><TextField label="Descrição" value={care.description} onChange={e => setCare({ ...care, description: e.target.value })} data-testid="input-care-description" /><div className="grid gap-3 sm:grid-cols-2"><Field label="Categoria" value={care.category} onChange={e => setCare({ ...care, category: e.target.value })} data-testid="input-care-category" /><Field label="Horário" type="time" value={care.time} onChange={e => setCare({ ...care, time: e.target.value })} data-testid="input-care-time" /></div><Button onClick={() => createCare.mutate({ childId, data: care }, { onSuccess: () => { qc.invalidateQueries({ queryKey: getGetChildQueryKey(childId) }); setCareOpen(false); setCare({ title: '', description: '', category: 'atenção', time: '' }); show('Cuidado adicionado'); } })} disabled={!care.title || !care.description} data-testid="button-save-care">Salvar cuidado</Button></div>}{child.care?.length ? <div className="space-y-2">{child.care.map(item => <div key={item.id} className="rounded-xl border border-border/70 p-3"><div className="flex items-start gap-3"><span className="mt-0.5 text-primary"><Heart size={16} /></span><div className="min-w-0 flex-1"><div className="flex justify-between gap-2"><p className="text-sm font-semibold">{item.title}</p>{item.time && <span className="font-data text-[10px] text-muted-foreground">{item.time}</span>}</div><p className="mt-1 text-xs leading-relaxed text-muted-foreground">{item.description}</p></div></div></div>)}</div> : !careOpen && <p className="text-sm text-muted-foreground">Registre detalhes que fazem o dia fluir melhor.</p>}</Card></div>}
    <BandCard childId={childId} name={child.preferredName || child.name} />
    <ParentFicha childId={childId} name={child.preferredName || child.name} />
    <ChildDocs childId={childId} documents={((child as unknown as { documents?: Doc[] }).documents ?? [])} onChanged={() => qc.invalidateQueries({ queryKey: getGetChildQueryKey(childId) })} />
    <button className="mt-6 flex items-center gap-2 px-1 py-2 text-[15px] font-semibold text-destructive" onClick={() => { if (window.confirm(`Remover o perfil de ${child.preferredName || child.name}? O histórico e os documentos saem junto.`)) del.mutate({ childId }, { onSuccess: () => { qc.invalidateQueries({ queryKey: getListChildrenQueryKey() }); qc.invalidateQueries({ queryKey: getGetDashboardQueryKey() }); go('/criancas'); } }); }} data-testid="button-delete-child"><Trash2 size={17} /> Remover perfil</button>
  </div><Notice message={notice} /></AppShell>;
}

/** Segunda linha do nome: o nome completo, se for diferente do apelido; senão, a idade. */
function subNome(c: { name: string; preferredName?: string | null; birthDate?: string | null }) {
  if (c.preferredName && c.preferredName.trim().toLowerCase() !== c.name.trim().toLowerCase()) return c.name;
  if (!c.birthDate) return '';
  const [y, m, d] = c.birthDate.slice(0, 10).split('-').map(Number), n = new Date();
  const age = n.getFullYear() - y - (n.getMonth() + 1 < m || (n.getMonth() + 1 === m && n.getDate() < d) ? 1 : 0);
  return age >= 1 && age < 30 ? `${age} ${age === 1 ? 'ano' : 'anos'}` : '';
}

function InfoLine({ icon: Icon, label, value }: { icon: React.ElementType; label: string; value: string }) { return <div className="flex items-center gap-3"><span className="grid h-9 w-9 place-items-center rounded-xl bg-muted text-primary"><Icon size={16} /></span><div><p className="font-data text-[10px] uppercase tracking-wider text-muted-foreground">{label}</p><p className="mt-0.5 text-sm font-semibold">{value}</p></div></div>; }

function RoutinePage() {
  const { data: children } = useListChildren({ query: { queryKey: getListChildrenQueryKey() } });
  const { data: members } = useListFamilyMembers({ query: { queryKey: getListFamilyMembersQueryKey() } });
  const [selectedId, setSelectedId] = useState(0);
  const [view, setView] = useState<'leituras' | 'motorista'>(() => (window.location.pathname.endsWith('/ocorrencias') ? 'motorista' : 'leituras'));
  const activeId = selectedId || children?.[0]?.id || 0;
  const { data: allRoutines, isLoading, isError, refetch } = useListRoutines(activeId, { query: { enabled: !!activeId, queryKey: getListRoutinesQueryKey(activeId) } });
  const routines = allRoutines?.filter(doTransporte);
  const create = useCreateRoutine();
  const createReminder = useCreateReminder();
  const update = useUpdateRoutine();
  const del = useDeleteRoutine();
  const qc = useQueryClient();
  const { show, notice } = useNotice();
  const [open, setOpen] = useState(false);
  const [reminderOpen, setReminderOpen] = useState(false);
  const [form, setForm] = useState({ title: '', description: '', date: new Date().toISOString().slice(0, 10), time: '08:00', category: 'rotina', place: '', responsibleUserId: '' });
  const [reminder, setReminder] = useState({ title: '', description: '', scheduledAt: '' });
  const refresh = () => qc.invalidateQueries({ queryKey: getListRoutinesQueryKey(activeId) });
  return <AppShell><div className="stagger"><PageHeader title="Histórico" description="Cada embarque e desembarque, e o que o motorista registrou." action={SO_TRANSPORTE ? undefined : <div className="flex gap-2"><Button variant="ghost" className="!rounded-full bg-foreground/[.06]" onClick={() => setReminderOpen(v => !v)} data-testid="button-open-reminder"><Bell size={16} /> Aviso</Button><Button className="!rounded-full" onClick={() => setOpen(v => !v)} disabled={!activeId} data-testid="button-open-routine"><Plus size={17} /> Registro</Button></div>} />
   {SO_TRANSPORTE && <div className="tema mb-5 max-w-[420px]" role="tablist"><button role="tab" aria-selected={view === 'leituras'} className={view === 'leituras' ? 'on' : ''} onClick={() => setView('leituras')} data-testid="hist-leituras">Embarques</button><button role="tab" aria-selected={view === 'motorista'} className={view === 'motorista' ? 'on' : ''} onClick={() => setView('motorista')} data-testid="hist-motorista">Recados da van</button></div>}
   {view === 'motorista' && <LogBook />}
   {view === 'leituras' && children?.length ? <div className="mb-6 flex w-fit max-w-full gap-1 overflow-x-auto rounded-full bg-foreground/[.06] p-1 [scrollbar-width:none]">{children.map(child => <button key={child.id} onClick={() => setSelectedId(child.id)} className={`flex shrink-0 items-center gap-2 rounded-full py-1 pl-1 pr-3.5 text-[15px] font-semibold transition ${activeId === child.id ? 'bg-card text-foreground shadow-[0_2px_8px_rgba(11,31,30,.12)]' : 'text-foreground/60'}`} data-testid={`button-routine-child-${child.id}`}><Face kid={child as Kid} size={28} />{child.preferredName || child.name}</button>)}</div> : view === 'leituras' ? <EmptyState title="Cadastre seu filho" text="Adicione seu filho para ver os embarques e desembarques." action={<Link href="/criancas" className="text-sm font-semibold text-primary" data-testid="link-routine-children">Ir para crianças</Link>} /> : null}
   {open && activeId > 0 && <Card className="mb-5 border-secondary/70 bg-secondary/10"><SectionTitle title="Novo item na rotina" action={<button onClick={() => setOpen(false)} data-testid="button-close-routine"><X size={17} /></button>} /><div className="grid gap-4 md:grid-cols-3"><Field label="Título" value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} data-testid="input-routine-title" /><Field label="Data" type="date" value={form.date} onChange={e => setForm({ ...form, date: e.target.value })} data-testid="input-routine-date" /><Field label="Horário" type="time" value={form.time} onChange={e => setForm({ ...form, time: e.target.value })} data-testid="input-routine-time" /><Field label="Categoria" value={form.category} onChange={e => setForm({ ...form, category: e.target.value })} data-testid="input-routine-category" /><Field label="Lugar" value={form.place} onChange={e => setForm({ ...form, place: e.target.value })} data-testid="input-routine-place" /><label className="block"><span className="mb-1.5 block text-xs font-semibold text-foreground/75">Responsável</span><select className="w-full rounded-xl border border-input bg-background px-3.5 py-3 text-sm" value={form.responsibleUserId} onChange={e => setForm({ ...form, responsibleUserId: e.target.value })}><option value="">Qualquer responsável</option>{members?.map(member => <option key={member.id} value={member.id}>{member.name}</option>)}</select></label></div><div className="mt-4"><TextField label="Detalhes" value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} data-testid="input-routine-description" /></div><div className="mt-4 flex justify-end"><Button onClick={() => create.mutate({ childId: activeId, data: { ...form, responsibleUserId: form.responsibleUserId ? Number(form.responsibleUserId) : undefined } }, { onSuccess: () => { refresh(); setOpen(false); show('Item adicionado à rotina'); } })} disabled={!form.title || create.isPending} data-testid="button-save-routine">Salvar item</Button></div></Card>}
    {reminderOpen && activeId > 0 && <Card className="mb-5 border-primary/20 bg-primary/5"><SectionTitle title="Um lembrete para não carregar sozinho" action={<button onClick={() => setReminderOpen(false)} data-testid="button-close-reminder"><X size={17} /></button>} /><div className="grid gap-4 md:grid-cols-3"><Field label="Lembrete" value={reminder.title} onChange={e => setReminder({ ...reminder, title: e.target.value })} data-testid="input-reminder-title" /><Field label="Quando" type="datetime-local" value={reminder.scheduledAt} onChange={e => setReminder({ ...reminder, scheduledAt: e.target.value })} data-testid="input-reminder-date" /><Field label="Detalhes" value={reminder.description} onChange={e => setReminder({ ...reminder, description: e.target.value })} data-testid="input-reminder-description" /></div><div className="mt-4 flex justify-end"><Button variant="secondary" onClick={() => createReminder.mutate({ childId: activeId, data: reminder }, { onSuccess: () => { refresh(); setReminderOpen(false); show('Lembrete criado'); } })} disabled={!reminder.title || !reminder.scheduledAt} data-testid="button-save-reminder">Criar lembrete</Button></div></Card>}
   {view === 'leituras' && activeId > 0 && (isLoading ? <LoadingPage /> : isError ? <ErrorState onRetry={() => refetch()} /> : routines?.length ? <div className="space-y-6">{Object.entries(routines.reduce<Record<string, typeof routines>>((acc, item) => { (acc[item.date.slice(0, 10)] ||= []).push(item); return acc; }, {})).sort(([a], [b]) => b.localeCompare(a)).map(([day, items]) => <section key={day}><h2 className="mb-2 px-1 text-[13px] font-semibold uppercase tracking-[.04em] text-muted-foreground">{day === new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bahia' }).format(new Date()) ? 'Hoje' : new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${day}T12:00:00Z`))}</h2><div className="group-ios">{[...items].sort((a, b) => b.time.localeCompare(a.time)).map(item => { const transport = item.category === 'transport'; const board = item.title.startsWith('Embarcou'); return <div key={item.id} className="group flex items-center gap-3.5 px-4 py-3.5" data-testid={`row-routine-${item.id}`}>{transport ? <ReadIcon title={item.title} size={40} /> : <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-foreground/[.06] text-foreground/60"><Clock3 size={18} /></span>}<div className="min-w-0 flex-1"><p className={`text-[16px] font-semibold ${item.status === 'done' && !transport ? 'text-muted-foreground line-through' : ''}`}>{item.title}</p><p className="truncate text-[13px] text-muted-foreground">{item.description || item.place || 'Sem detalhes'}{item.responsibleName ? ` · ${item.responsibleName}` : ''}</p></div><span className="text-[16px] font-semibold tabular-nums text-foreground/75">{item.time}</span><div className="hidden shrink-0 gap-0.5 opacity-0 transition group-hover:opacity-100 md:flex">{!transport && <button onClick={() => update.mutate({ routineId: item.id, data: { status: item.status === 'done' ? 'pending' : 'done' } }, { onSuccess: refresh })} className="rounded-full p-2 hover:bg-foreground/[.06]" aria-label="Marcar como feito" data-testid={`button-toggle-routine-${item.id}`}><Check size={15} /></button>}<button onClick={() => { if (window.confirm('Remover este registro?')) del.mutate({ routineId: item.id }, { onSuccess: () => { refresh(); show('Registro removido'); } }); }} className="rounded-full p-2 hover:bg-destructive/10 hover:text-destructive" aria-label="Remover" data-testid={`button-delete-routine-${item.id}`}><Trash2 size={15} /></button></div></div>; })}</div></section>)}</div> : <EmptyState title="Nenhum registro ainda" text="Quando a pulseira for lida no embarque e no desembarque, aparece aqui com dia e horário." action={SO_TRANSPORTE ? undefined : <Button onClick={() => setOpen(true)} data-testid="button-empty-add-routine"><Plus size={17} /> Adicionar item</Button>} />)}
  </div><Notice message={notice} /></AppShell>;
}

function FamilyAgendaCard({ children }: { children: Child[] }) {
  const results = useQueries({
    queries: children.map(child => ({
      queryKey: getListRoutinesQueryKey(child.id),
      queryFn: () => listRoutines(child.id),
      enabled: child.id > 0,
    })),
  });
  const items = useMemo(() => results.flatMap((result, index) => {
    const child = children[index];
    return (result.data ?? []).map(item => ({ ...item, childName: child?.preferredName || child?.name || 'Criança' }));
  }).sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`)), [children, results]);
  if (!children.length) return null;
  return <Card className="mb-6"><SectionTitle title="Agenda da família" action={<span className="font-data text-[10px] uppercase tracking-wider text-muted-foreground">{items.length} itens</span>} />{items.length ? <div className="grid gap-2 md:grid-cols-2">{items.map(item => <div key={`${item.childId}-${item.id}`} className="flex min-w-0 items-center gap-3 rounded-xl border border-border/70 p-3"><span className="w-12 shrink-0 text-right font-data text-xs text-primary">{item.time}</span><span className="h-2.5 w-2.5 shrink-0 rounded-full bg-secondary-foreground" /><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{item.title}</p><p className="truncate text-xs text-muted-foreground">{item.childName}{item.responsibleName ? ` · ${item.responsibleName}` : ''} · {formatDate(item.date)}</p></div></div>)}</div> : <p className="text-sm text-muted-foreground">A agenda da família está livre.</p>}</Card>;
}

function PeoplePage() {
  const { data: shares, isLoading, isError, refetch } = useListShares({ query: { queryKey: getListSharesQueryKey() } });
  const { data: children } = useListChildren({ query: { queryKey: getListChildrenQueryKey() } });
  const create = useCreateShare();
  const revoke = useRevokeShare();
  const qc = useQueryClient();
  const { show, notice } = useNotice();
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<Share | null>(null);
  const [createdLink, setCreatedLink] = useState('');
  const [form, setForm] = useState({ childId: 0, recipientName: '', recipientPhone: '', recipientType: 'familiar', purpose: '', permissions: ['contacts', 'care'], validUntil: '' });
  const active = shares?.filter(item => item.status === 'active') || [];
  const expiring = shares?.filter(item => item.status === 'expiring') || [];
  const expired = shares?.filter(item => item.status !== 'active' && item.status !== 'expiring') || [];
  if (isLoading) return <AppShell><LoadingPage /></AppShell>;
  if (isError) return <AppShell><ErrorState onRetry={() => refetch()} /></AppShell>;
  return <AppShell><div className="stagger"><PageHeader eyebrow="limites claros" title="Pessoas e acessos" description="Compartilhe somente o necessário, com prazo para terminar." action={<Button onClick={() => setOpen(v => !v)} data-testid="button-open-share"><Plus size={17} /> Novo acesso</Button>} />
    <div className="mb-6 grid gap-4 sm:grid-cols-3"><StatCard label="acessos ativos" value={active.length} note="agora" icon={ShieldCheck} tone="green" /><StatCard label="terminando em breve" value={expiring.length} note="atenção" icon={Clock3} tone="yellow" /><StatCard label="encerrados" value={expired.length} note="histórico" icon={LockKeyhole} tone="blue" /></div>
    {open && <Card className="mb-6 border-primary/25 bg-accent/35"><div className="mb-5 flex items-center justify-between"><div><h2 className="font-display text-xl font-bold">Criar acesso temporário</h2><p className="mt-1 text-sm text-muted-foreground">A pessoa receberá um link e confirmará o telefone para entrar.</p></div><button onClick={() => setOpen(false)} data-testid="button-close-share"><X size={18} /></button></div><div className="grid gap-4 md:grid-cols-2"><label className="block"><span className="mb-1.5 block text-xs font-semibold">Para qual criança</span><select className="w-full rounded-xl border border-input bg-background px-3.5 py-3 text-sm" value={form.childId} onChange={e => setForm({ ...form, childId: Number(e.target.value) })} data-testid="select-share-child"><option value={0}>Selecione</option>{children?.map(child => <option key={child.id} value={child.id}>{child.preferredName || child.name}</option>)}</select></label><Field label="Nome da pessoa" value={form.recipientName} onChange={e => setForm({ ...form, recipientName: e.target.value })} placeholder="Ex.: Ana Souza" data-testid="input-share-name" /><Field label="Telefone" value={form.recipientPhone} onChange={e => setForm({ ...form, recipientPhone: e.target.value })} placeholder="+55 ..." data-testid="input-share-phone" /><Field label="Relação" value={form.recipientType} onChange={e => setForm({ ...form, recipientType: e.target.value })} data-testid="input-share-type" /><Field label="Por que está compartilhando?" value={form.purpose} onChange={e => setForm({ ...form, purpose: e.target.value })} placeholder="Ex.: buscar na escola" data-testid="input-share-purpose" /><Field label="Acesso termina em" type="datetime-local" value={form.validUntil} onChange={e => setForm({ ...form, validUntil: e.target.value })} data-testid="input-share-expiry" /></div><label className="mt-5 flex items-center gap-3 rounded-xl bg-background/70 p-3 text-sm font-semibold"><input type="checkbox" className="h-5 w-5 accent-[#0b1f1e]" checked={form.permissions.includes('documents')} onChange={e => setForm({ ...form, permissions: e.target.checked ? [...form.permissions, 'documents'] : form.permissions.filter(p => p !== 'documents') })} data-testid="check-share-documents" />Incluir documentos marcados para a escola</label><label className="mt-2 flex items-center gap-3 rounded-xl bg-background/70 p-3 text-sm font-semibold"><input type="checkbox" className="h-5 w-5 accent-[#0b1f1e]" checked={form.permissions.includes('exit')} onChange={e => setForm({ ...form, permissions: e.target.checked ? [...form.permissions, 'exit'] : form.permissions.filter(p => p !== 'exit') })} data-testid="check-share-exit" />Escola registra a saída pela pulseira (NFC)</label><p className="mb-4 mt-3 text-xs text-muted-foreground">Também incluídos: contatos importantes e cuidados.</p><div className="flex justify-end"><Button onClick={() => create.mutate({ data: { ...form, validUntil: form.validUntil || null } }, { onSuccess: result => { qc.invalidateQueries({ queryKey: getListSharesQueryKey() }); setCreatedLink(result.link || ''); setOpen(false); show(result.link ? 'Acesso criado e link pronto' : 'Acesso criado'); } })} disabled={!form.childId || !form.recipientName || !form.recipientPhone || !form.purpose || create.isPending} data-testid="button-save-share">{create.isPending ? 'Criando...' : 'Criar acesso'}</Button></div></Card>}
    {createdLink && <Card className="mb-6 border-primary/30 bg-accent/55"><div className="flex flex-col gap-4 sm:flex-row sm:items-center"><span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-primary text-primary-foreground"><Send size={18} /></span><div className="min-w-0 flex-1"><p className="font-display text-lg font-bold">Acesso pronto para enviar</p><p className="mt-1 truncate text-xs text-muted-foreground">{createdLink}</p></div><div className="flex gap-2"><Button variant="secondary" onClick={() => navigator.clipboard.writeText(new URL(createdLink, window.location.origin).toString()).then(() => show('Link copiado'))} data-testid="button-copy-share-link"><Copy size={16} /> Copiar link</Button><a href={createdLink} target="_blank" rel="noreferrer" className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground" data-testid="link-open-share"><ExternalLink size={16} /> Abrir</a></div></div></Card>}
    <div className="space-y-7"><ShareGroup title="Ativos agora" items={active} onSelect={setSelected} onRevoke={share => { if (window.confirm(`Revogar o acesso de ${share.recipientName}?`)) revoke.mutate({ shareId: share.id }, { onSuccess: () => { qc.invalidateQueries({ queryKey: getListSharesQueryKey() }); show('Acesso revogado'); } }); }} /><ShareGroup title="Terminando em breve" items={expiring} onSelect={setSelected} onRevoke={share => revoke.mutate({ shareId: share.id }, { onSuccess: () => { qc.invalidateQueries({ queryKey: getListSharesQueryKey() }); show('Acesso revogado'); } })} /><ShareGroup title="Histórico" items={expired} onSelect={setSelected} /></div>
    {selected && <ShareDetail share={selected} onClose={() => setSelected(null)} />}
  </div><Notice message={notice} /></AppShell>;
}

function ShareGroup({ title, items, onSelect, onRevoke }: { title: string; items: Share[]; onSelect: (share: Share) => void; onRevoke?: (share: Share) => void }) {
  return <section><div className="mb-3 flex items-center gap-3"><h2 className="font-display text-xl font-bold">{title}</h2><span className="grid h-6 min-w-6 place-items-center rounded-full bg-muted px-2 font-data text-[10px] text-muted-foreground">{items.length}</span></div>{items.length ? <div className="grid gap-3 lg:grid-cols-2">{items.map(share => <button key={share.id} onClick={() => onSelect(share)} className="lift flex w-full items-center gap-4 rounded-2xl border border-card-border bg-card p-4 text-left soft-shadow" data-testid={`card-share-${share.id}`}><span className={`grid h-11 w-11 shrink-0 place-items-center rounded-2xl ${share.status === 'active' ? 'bg-accent text-accent-foreground' : 'bg-muted text-muted-foreground'}`}><UserRound size={18} /></span><span className="min-w-0 flex-1"><strong className="block truncate text-sm">{share.recipientName}</strong><span className="mt-1 block truncate text-xs text-muted-foreground">{share.childName} · {share.recipientType}</span><span className="mt-2 block text-xs text-muted-foreground">{share.validUntil ? `Até ${formatDate(share.validUntil, true)}` : 'Sem prazo definido'}</span></span><span className="flex flex-col items-end gap-2"><Badge tone={share.status === 'active' ? 'good' : share.status === 'expiring' ? 'warn' : 'neutral'}>{share.status}</Badge>{onRevoke && <span role="button" tabIndex={0} onClick={e => { e.stopPropagation(); onRevoke(share); }} className="text-[11px] font-semibold text-destructive hover:underline" data-testid={`button-revoke-share-${share.id}`}>Revogar</span>}</span></button>)}</div> : <div className="rounded-2xl border border-dashed border-border px-5 py-6 text-sm text-muted-foreground">Nenhum acesso nesta categoria.</div>}</section>;
}

function ShareDetail({ share, onClose }: { share: Share; onClose: () => void }) {
  const { data: detail } = useGetShare(share.id, { query: { queryKey: getGetShareQueryKey(share.id) } });
  const { data: logs } = useListShareLogs(share.id, { query: { queryKey: getListShareLogsQueryKey(share.id) } });
  return <div className="fixed inset-0 z-50 flex items-end justify-center bg-sidebar/30 p-0 sm:items-center sm:p-5"><div className="max-h-[90dvh] w-full max-w-xl overflow-y-auto rounded-t-[26px] border border-border bg-card p-6 shadow-2xl sm:rounded-[26px]" role="dialog" aria-modal="true"><div className="mb-5 flex items-start justify-between"><div><p className="font-data text-[10px] uppercase tracking-[.18em] text-primary">detalhes do acesso</p><h2 className="mt-1 font-display text-2xl font-bold">{detail?.recipientName || share.recipientName}</h2><p className="mt-1 text-sm text-muted-foreground">{detail?.childName || share.childName} · {share.purpose}</p></div><button onClick={onClose} className="rounded-lg p-2 hover:bg-muted" data-testid="button-close-share-detail"><X size={18} /></button></div><div className="grid gap-2 rounded-2xl bg-muted/60 p-4 text-sm"><InfoLine icon={Phone} label="Telefone" value={share.recipientPhone} /><InfoLine icon={Clock3} label="Último acesso" value={formatDate(share.lastAccess, true)} /><InfoLine icon={LockKeyhole} label="Permissões" value={share.permissions.join(', ')} /></div><div className="mt-6"><h3 className="mb-3 font-display text-lg font-bold">Histórico</h3>{logs?.length ? logs.map(log => <div key={log.id} className="flex gap-3 border-l border-border py-2 pl-4 text-sm"><span className="text-muted-foreground">{formatDate(log.createdAt, true)}</span><span>{log.description}</span></div>) : <p className="text-sm text-muted-foreground">Nenhum acesso registrado.</p>}</div></div></div>;
}

function NotificationsPage() {
  const { data, isLoading, isError, refetch } = useListNotifications({ query: { queryKey: getListNotificationsQueryKey() } });
  const notifications = data?.filter(avisoVisivel);
  const mark = useMarkNotificationRead();
  const markAll = useMarkAllNotificationsRead();
  const qc = useQueryClient();
  if (isLoading) return <AppShell><LoadingPage /></AppShell>;
  if (isError) return <AppShell><ErrorState onRetry={() => refetch()} /></AppShell>;
  const unread = notifications?.filter(item => !item.read).length || 0;
  return <AppShell><div className="stagger"><PageHeader title="Notificações" description="Embarque, desembarque, chegada da van e o que o motorista registrou." action={<div className="flex items-center justify-between gap-3"><span className="text-[15px] font-semibold text-muted-foreground" data-testid="text-unread">{unread === 0 ? 'Tudo lido' : unread === 1 ? '1 não lida' : `${unread} não lidas`}</span>{unread > 0 && <Button variant="ghost" onClick={() => markAll.mutate(undefined, { onSuccess: () => qc.invalidateQueries({ queryKey: getListNotificationsQueryKey() }) })} disabled={markAll.isPending} data-testid="button-mark-all-notifications">{markAll.isPending ? 'Atualizando...' : 'Marcar todas como lidas'}</Button>}</div>} />{notifications?.length ? <div className="group-ios">{notifications.map(item => { const alerta = item.type === 'incident' || item.type === 'found' || item.type === 'vanalert' || item.type === 'onboard' || item.type === 'missed'; const link = (item as { link?: string | null }).link; const lida = () => { if (!item.read) mark.mutate({ notificationId: item.id }, { onSuccess: () => qc.invalidateQueries({ queryKey: getListNotificationsQueryKey() }) }); }; return <div key={item.id} className="relative flex items-start gap-3.5 px-4 py-4" onClick={lida} data-testid={`notification-${item.id}`}><span className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${alerta ? 'bg-destructive/10 text-destructive' : 'bg-accent text-accent-foreground'}`}>{alerta ? <CircleAlert size={18} /> : <Bell size={18} />}</span><div className="min-w-0 flex-1"><div className="flex items-start justify-between gap-3"><p className={`text-[16px] leading-snug ${item.read ? 'font-medium' : 'font-bold'}`}>{item.title}</p>{!item.read && <button onClick={e => { e.stopPropagation(); lida(); }} className="-m-2.5 shrink-0 p-2.5" aria-label="Marcar como lida" data-testid={`button-read-notification-${item.id}`}><span className="block h-2.5 w-2.5 rounded-full bg-[#ff3b30]" /></button>}</div><p className="mt-1 text-[15px] leading-relaxed text-foreground/75">{item.message}</p>{link && <Link href={link} className="mt-2.5 inline-flex min-h-[38px] items-center rounded-full bg-[#0f8f80] px-4 text-[14px] font-semibold text-white" data-testid={`link-notification-${item.id}`}>{link.startsWith('/plano') ? 'Ver o plano' : 'Ver o aviso'}</Link>}<p className="mt-1.5 text-[13px] text-muted-foreground">{formatDate(item.createdAt, true)}</p></div></div>; })}</div> : <EmptyState title="Tudo em silêncio" text="Quando houver algo importante para o seu círculo, aparecerá aqui." />}</div></AppShell>;
}

function AuthLayout({ children, title, text }: { children: React.ReactNode; eyebrow?: string; title: string; text: string }) {
  return <div className="noise grid min-h-[100dvh] bg-background lg:grid-cols-[.9fr_1.1fr]"><div className="relative hidden overflow-hidden bg-sidebar p-10 text-sidebar-foreground lg:flex lg:flex-col lg:justify-between"><img src={loginHero} alt="" className="absolute inset-0 h-full w-full object-cover" /><span aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(200deg,rgba(6,34,38,.5)_0%,rgba(6,34,38,.2)_35%,rgba(6,34,38,.88)_88%)]" /><div className="relative z-10 flex items-center gap-2.5"><Logo light animateMark alfa /></div><div className="relative z-10 max-w-md"><p className="mb-4 text-[16px] font-semibold text-white">Transporte escolar com segurança</p><h1 className="brand-font text-6xl font-bold leading-[.95] text-white tracking-[-.06em]">Saiba onde<br />seu filho<br />está.</h1><p className="mt-6 max-w-xs text-[17px] leading-relaxed text-white">A pulseira registra o embarque e o desembarque. Você acompanha a van ao vivo.</p></div><p className="relative z-10 text-[14px] text-white">ELO Criança</p></div><div className="flex items-center justify-center p-6 md:p-12"><div className="w-full max-w-[420px]"><div className="mb-10 flex items-center gap-2.5 lg:hidden"><Logo animateMark alfa /></div><h2 className="brand-font text-4xl font-bold tracking-[-.045em]">{title}</h2><p className="mt-3 max-w-sm text-[16px] leading-relaxed text-muted-foreground">{text}</p>{children}<div className="mt-8 flex justify-center"><ThemeSwitch /></div></div></div></div>;
}

function LoginMotionScreen() {
  return <div className="noise grid min-h-[100dvh] place-items-center bg-background px-6" data-testid="login-loading"><div className="text-center"><EloSymbol className="login-motion-mark mx-auto h-[86px] w-auto text-[#04C6BF]" /><h1 className="mt-7 font-display text-3xl font-bold tracking-[-.04em]">Entrando no ELO</h1><p className="mt-2 text-sm text-muted-foreground">Abrindo o seu painel…</p></div></div>;
}

function LoginPage() {
  const login = useLogin();
  const [, setLocation] = useLocation();
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [accessOpen, setAccessOpen] = useState(false);
  const [forgot, setForgot] = useState(false);
  const [intro, setIntro] = useState(() => !jaViu() && ['', '?volta=%2F'].includes(window.location.search) && window.matchMedia('(max-width: 1023px)').matches);
  const [accessLink, setAccessLink] = useState('');
  const [accessError, setAccessError] = useState('');
  const openExternalAccess = () => {
    try {
      const parsed = new URL(accessLink.trim(), window.location.origin);
      if (!parsed.pathname.includes('/access/')) throw new Error('invalid');
      setLocation(`${parsed.pathname}${parsed.search}${parsed.hash}`);
    } catch {
      setAccessError('Cole um link de acesso válido enviado por quem cuida da criança.');
    }
  };
  if (login.isPending) return <LoginMotionScreen />;
  // Primeira vez no celular: apresenta o app antes de pedir e-mail e senha.
  if (intro) return <BoasVindas principal={{ texto: 'Criar minha conta', fazer: () => setLocation('/cadastro') }} secundario={{ texto: 'Já tenho conta', fazer: () => setIntro(false) }} />;
  return <AuthLayout eyebrow="bem-vindo de volta" title={forgot ? 'Senha nova.' : 'Entre no seu espaço.'} text={forgot ? 'Diga o e-mail da conta para criar outra senha.' : 'Acompanhe a van do seu filho ao vivo.'}>{forgot ? <div className="mt-8"><Forgot kind="familia" email={form.email} onBack={() => setForgot(false)} /></div> : <><form className="mt-8 space-y-4" onSubmit={e => { e.preventDefault(); setError(''); login.mutate({ data: form }, { onSuccess: () => { tocar('abertura'); const back = new URLSearchParams(window.location.search).get('volta'); setLocation(back && back.startsWith('/') && !back.startsWith('//') ? back : '/'); }, onError: () => setError('E-mail ou senha não conferem.') }); }}><Field label="E-mail" type="email" autoComplete="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} placeholder="voce@exemplo.com" required data-testid="input-login-email" /><Field label="Senha" type="password" autoComplete="current-password" value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} placeholder="Sua senha" required data-testid="input-login-password" />{error && <p className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive" data-testid="status-login-error">{error}</p>}<Button className="mt-2 w-full py-3.5" disabled={login.isPending} type="submit" data-testid="button-login">{login.isPending ? 'Entrando...' : 'Entrar no ELO'}</Button><button type="button" className="w-full py-1 text-[15px] font-semibold underline" onClick={() => setForgot(true)} data-testid="button-forgot">Esqueci minha senha</button></form>{!SO_TRANSPORTE && <><div className="my-7 flex items-center gap-3 text-[10px] font-semibold uppercase tracking-[.16em] text-muted-foreground/70"><span className="h-px flex-1 bg-border" /><span>ou</span><span className="h-px flex-1 bg-border" /></div><div className="rounded-2xl border border-primary/20 bg-accent/35 p-4"><div className="flex items-start gap-3"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><ExternalLink size={17} /></span><div className="min-w-0"><h3 className="text-sm font-bold">Você recebeu um link?</h3><p className="mt-1 text-xs leading-relaxed text-muted-foreground">Quem cuida da criança pode compartilhar só o essencial com você. Não é preciso criar uma conta.</p></div></div>{!accessOpen ? <Button variant="secondary" className="mt-4 w-full" onClick={() => { setAccessOpen(true); setAccessError(''); }} data-testid="button-open-external-access">Tenho um link de acesso</Button> : <div className="mt-4 space-y-3"><Field label="Cole o link recebido" type="url" value={accessLink} onChange={e => { setAccessLink(e.target.value); setAccessError(''); }} placeholder="https://.../access/..." autoComplete="url" data-testid="input-external-access-link" />{accessError && <p className="rounded-xl bg-destructive/10 p-3 text-xs text-destructive" data-testid="status-external-access-error">{accessError}</p>}<div className="flex gap-2"><Button variant="ghost" className="flex-1" onClick={() => setAccessOpen(false)} data-testid="button-cancel-external-access">Cancelar</Button><Button className="flex-1" onClick={openExternalAccess} disabled={!accessLink.trim()} data-testid="button-open-external-access-link">Abrir acesso</Button></div></div>}</div></>}<p className="mt-7 text-center text-sm text-muted-foreground">Ainda não tem conta? <Link href="/cadastro" className="font-semibold text-primary hover:underline" data-testid="link-register">Criar conta</Link></p><p className="mt-10 text-center text-xs leading-relaxed text-muted-foreground">Ao entrar, você confirma que leu nossos <Link href="/termos" className="underline" data-testid="link-login-terms">termos provisórios</Link>.</p></>}</AuthLayout>;
}

const familyRelationships = ['Mãe', 'Pai', 'Avó/Avô', 'Tutor(a)', 'Outro responsável'] as const;

function RegisterPage() {
  const register = useRegister();
  const [, setLocation] = useLocation();
  const [form, setForm] = useState({ name: '', email: '', phone: '', relationship: 'Mãe' as 'Mãe' | 'Pai' | 'Avó/Avô' | 'Tutor(a)' | 'Outro responsável', password: '', termsAccepted: false });
  const [error, setError] = useState('');
  return <AuthLayout eyebrow="crie sua conta" title="Acompanhe o transporte." text="Leva um minuto. Depois é só cadastrar seu filho e vincular a pulseira."><form className="mt-8 space-y-4" onSubmit={e => { e.preventDefault(); if (!form.termsAccepted) { setError('Aceite os termos provisórios para continuar.'); return; } register.mutate({ data: form }, { onSuccess: () => setLocation('/onboarding'), onError: () => setError('Não foi possível criar sua conta agora.') }); }}><Field label="Seu nome" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Como podemos chamar você?" required data-testid="input-register-name" /><Field label="E-mail" type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} placeholder="voce@exemplo.com" required data-testid="input-register-email" /><div className="grid gap-4 sm:grid-cols-2"><Field label="Celular" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} placeholder="+55 ..." required data-testid="input-register-phone" /><Field label="Senha" type="password" value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} placeholder="6 caracteres ou mais" required data-testid="input-register-password" /></div><label className="block text-xs font-semibold">Seu vínculo com a criança<div className="mt-2 flex flex-wrap gap-2">{familyRelationships.map(item => <button type="button" key={item} onClick={() => setForm({ ...form, relationship: item })} className={`rounded-full border px-3 py-2 text-xs font-semibold ${form.relationship === item ? 'border-primary bg-primary text-primary-foreground' : 'border-input bg-background text-foreground'}`} data-testid={`button-relationship-${item.toLowerCase().replaceAll(/[^a-z0-9]+/g, '-')}`}>{item}</button>)}</div></label><label className="flex items-start gap-2.5 pt-2 text-xs leading-relaxed text-muted-foreground"><input type="checkbox" checked={form.termsAccepted} onChange={e => setForm({ ...form, termsAccepted: e.target.checked })} className="mt-0.5 accent-primary" data-testid="input-register-terms" />Li e aceito os <Link href="/termos" className="font-semibold text-primary underline" data-testid="link-register-terms">termos provisórios</Link>.</label>{error && <p className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive" data-testid="status-register-error">{error}</p>}<Button className="w-full py-3.5" disabled={register.isPending} type="submit" data-testid="button-register">{register.isPending ? 'Criando espaço...' : 'Criar meu espaço'}</Button></form><p className="mt-7 text-center text-sm text-muted-foreground">Já tem uma conta? <Link href="/login" className="font-semibold text-primary hover:underline" data-testid="link-login">Entrar</Link></p></AuthLayout>;
}

function OnboardingPage() { return <OnboardingFlow />; }

function AccessPage() {
  const { token = '' } = useParams<{ token: string }>();
  const { data: state, isLoading, isError } = useGetAccess(token, { query: { enabled: !!token, queryKey: getGetAccessQueryKey(token), retry: false } });
  const request = useRequestOtp();
  const verify = useVerifyOtp();
  const confirm = useConfirmAccess();
  const incident = useReportIncident();
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [payload, setPayload] = useState<AccessPayload | null>(null);
  const [incidentOpen, setIncidentOpen] = useState(false);
  const [incidentText, setIncidentText] = useState('');
  const [message, setMessage] = useState('');
  if (isLoading) return <AccessFrame><div className="space-y-4"><Skeleton className="mx-auto h-14 w-14 rounded-[20px]" /><Skeleton className="mx-auto h-8 w-64" /><Skeleton className="h-32 w-full" /></div></AccessFrame>;
  if (isError || !state) return <AccessFrame><div className="text-center"><span className="mx-auto grid h-14 w-14 place-items-center rounded-[20px] bg-secondary text-secondary-foreground"><CircleAlert size={24} /></span><h1 className="mt-5 font-display text-3xl font-bold">Este acesso não está disponível</h1><p className="mt-3 text-sm leading-relaxed text-muted-foreground">O link pode ter expirado, sido revogado ou não existe. Peça um novo acesso a quem compartilhou.</p></div></AccessFrame>;
  if (state.status === 'expired' || state.status === 'revoked') return <AccessFrame><AccessStateMessage status={state.status} childName={state.childName} /></AccessFrame>;
  if (!payload) return <AccessFrame><div className="text-center"><span className="mx-auto grid h-14 w-14 place-items-center rounded-[20px] bg-accent text-accent-foreground"><ShieldCheck size={25} /></span><p className="mt-6 font-data text-[10px] uppercase tracking-[.2em] text-primary">acesso protegido</p><h1 className="mt-2 font-display text-3xl font-bold tracking-[-.04em]">Olá, {state.recipientName}.</h1><p className="mx-auto mt-3 max-w-sm text-sm leading-relaxed text-muted-foreground"><strong className="text-foreground">{state.sharedBy}</strong> compartilhou informações essenciais sobre <strong className="text-foreground">{state.childName}</strong> para {state.purpose.toLowerCase()}.</p>{state.phoneRequired && <div className="mt-7 text-left"><Field label="Confirme seu celular" value={phone} onChange={e => setPhone(e.target.value)} placeholder="+55 ..." data-testid="input-access-phone" />{otpSent && <Field label="Código de 6 dígitos" value={code} onChange={e => setCode(e.target.value)} maxLength={6} inputMode="numeric" className="mt-4" data-testid="input-access-code" />}<Button className="mt-4 w-full py-3.5" onClick={() => otpSent ? verify.mutate({ token, data: { phone, code } }, { onSuccess: result => { setMessage(''); setPayload(result); } }) : request.mutate({ token, data: { phone } }, { onSuccess: response => { setOtpSent(true); setMessage(response.developmentCode ? `Código de desenvolvimento: ${response.developmentCode}` : 'Código enviado para o celular.'); } })} disabled={!phone || (otpSent && code.length < 6) || request.isPending || verify.isPending} data-testid="button-access-otp">{otpSent ? (verify.isPending ? 'Verificando...' : 'Confirmar código') : (request.isPending ? 'Enviando...' : 'Receber código')}</Button>{message && <p className="mt-3 rounded-xl bg-accent p-3 text-xs text-accent-foreground" data-testid="status-access-otp">{message}</p>}</div>}</div></AccessFrame>;
  return <AccessFrame><div><div className="mb-7 flex items-center justify-between"><div><p className="font-data text-[10px] uppercase tracking-[.2em] text-primary">acesso autorizado</p><h1 className="mt-1 font-display text-3xl font-bold">{payload.childName}</h1><p className="mt-1 text-sm text-muted-foreground">Compartilhado por {payload.sharedBy}</p></div><Badge tone="good"><ShieldCheck size={12} className="mr-1" /> protegido</Badge></div><div className="space-y-5">{(payload as unknown as { canExit?: boolean }).canExit && <SchoolExit token={token} childName={payload.childName} people={payload.authorizedPeople.map(p => ({ name: p.name, role: p.role }))} />}{payload.permissions.includes('contacts') && <AccessSection title="Contatos importantes" icon={Phone}>{payload.contacts.map(item => <div key={item.id} className="rounded-xl border border-border/70 p-3"><p className="text-sm font-semibold">{item.name}</p><p className="mt-1 text-xs text-muted-foreground">{item.relationship} · {item.phone}</p>{item.notes && <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{item.notes}</p>}</div>)}</AccessSection>}{payload.permissions.includes('care') && <AccessSection title="Cuidados" icon={Heart}>{payload.care.map(item => <div key={item.id} className="rounded-xl border border-border/70 p-3"><p className="text-sm font-semibold">{item.title}</p><p className="mt-1 text-xs leading-relaxed text-muted-foreground">{item.description}</p></div>)}</AccessSection>}{payload.permissions.includes('routine') && <AccessSection title="Rotina" icon={CalendarClock}>{payload.routines.map(item => <div key={item.id} className="flex items-center gap-3 rounded-xl border border-border/70 p-3"><span className="font-data text-xs text-primary">{item.time}</span><p className="text-sm font-semibold">{item.title}</p></div>)}</AccessSection>}{payload.permissions.includes('documents') && <AccessSection title="Documentos" icon={FileText}>{((payload as unknown as { documents?: SharedDoc[] }).documents ?? []).length ? ((payload as unknown as { documents?: SharedDoc[] }).documents ?? []).map(item => <a key={item.id} href={`/api/access/${token}/documents/${item.id}`} target="_blank" rel="noreferrer" className="flex items-center gap-3 rounded-xl border border-border/70 p-3" data-testid={`access-doc-${item.id}`}><FileText size={16} className="text-primary" /><p className="flex-1 text-sm font-semibold">{item.name}</p><span className="text-xs text-muted-foreground">Abrir</span></a>) : <p className="text-sm text-muted-foreground">Nenhum documento liberado ainda.</p>}</AccessSection>}</div><div className="mt-7 rounded-2xl bg-muted p-4"><p className="text-sm font-semibold">Terminou de ler?</p><p className="mt-1 text-xs leading-relaxed text-muted-foreground">Avise quem compartilhou para que saiba que você encontrou o essencial.</p><Button className="mt-4 w-full" onClick={() => confirm.mutate({ token, data: {} }, { onSuccess: () => setMessage('Leitura confirmada. Obrigado por estar por perto.') })} disabled={confirm.isPending || !!message} data-testid="button-confirm-access">{message ? <><Check size={16} /> {message}</> : 'Confirmar leitura'}</Button></div><div className="mt-4 text-center"><button onClick={() => setIncidentOpen(v => !v)} className="text-xs font-semibold text-destructive hover:underline" data-testid="button-open-incident">Precisa comunicar uma ocorrência?</button>{incidentOpen && <div className="mt-3 text-left"><TextField label="Conte o que aconteceu" value={incidentText} onChange={e => setIncidentText(e.target.value)} placeholder="Uma mensagem curta para o responsável" data-testid="input-incident-message" /><Button variant="danger" className="mt-3 w-full" onClick={() => incident.mutate({ token, data: { message: incidentText } }, { onSuccess: () => { setIncidentOpen(false); setIncidentText(''); setMessage('Ocorrência enviada com segurança.'); } })} disabled={!incidentText || incident.isPending} data-testid="button-send-incident"><Send size={15} /> Enviar ocorrência</Button></div>}</div></div></AccessFrame>;
}
function AccessFrame({ children }: { children: React.ReactNode }) { return <div className="noise min-h-[100dvh] bg-background px-5 py-8 md:grid md:place-items-center"><div className="mx-auto w-full max-w-[520px]"><div className="mb-8 flex justify-center"><Logo /></div><div className="rounded-[26px] border border-card-border bg-card p-6 soft-shadow md:p-8">{children}</div><p className="mt-6 text-center font-data text-[10px] uppercase tracking-[.15em] text-muted-foreground">elo criança · círculo privado de cuidado</p></div></div>; }
function AccessStateMessage({ status, childName }: { status: string; childName: string }) { const expired = status === 'expired'; return <div className="text-center"><span className={`mx-auto grid h-14 w-14 place-items-center rounded-[20px] ${expired ? 'bg-secondary text-secondary-foreground' : 'bg-destructive/10 text-destructive'}`}>{expired ? <Clock3 size={24} /> : <LockKeyhole size={24} />}</span><h1 className="mt-5 font-display text-3xl font-bold">{expired ? 'Este acesso terminou' : 'Este acesso foi revogado'}</h1><p className="mt-3 text-sm leading-relaxed text-muted-foreground">{expired ? `O acesso às informações de ${childName} chegou ao fim do prazo.` : `O acesso às informações de ${childName} foi encerrado por quem compartilhou.`} Se precisar, peça uma nova autorização.</p></div>; }
function AccessSection({ title, icon: Icon, children }: { title: string; icon: React.ElementType; children: React.ReactNode }) { return <section><h2 className="mb-3 flex items-center gap-2 font-display text-xl font-bold"><span className="text-primary"><Icon size={17} /></span>{title}</h2><div className="space-y-2">{Children.count(children) > 0 ? children : <p className="text-sm text-muted-foreground">Nenhuma informação compartilhada nesta categoria.</p>}</div></section>; }

function LegalPage({ privacy = false }: { privacy?: boolean }) {
  return <div className="noise min-h-[100dvh] bg-background"><header className="mx-auto flex max-w-5xl items-center justify-between px-5 py-6 md:px-8"><Logo /><Link href="/login" className="text-sm font-semibold text-primary" data-testid="link-legal-login">Voltar para entrar</Link></header><article className="mx-auto max-w-3xl px-5 pb-20 pt-10 md:px-8"><Badge tone="warn">Rascunho provisório · revisão jurídica pendente</Badge><h1 className="mt-5 font-display text-5xl font-bold tracking-[-.05em]">{privacy ? 'Política de privacidade' : 'Termos de uso'}</h1><p className="mt-4 text-sm text-muted-foreground">Última atualização: 14 de março de 2025</p><div className="prose prose-stone mt-10 max-w-none prose-headings:font-display prose-headings:tracking-[-.03em] prose-p:text-muted-foreground prose-li:text-muted-foreground"><h2>Antes de começar</h2><p>Este texto é um rascunho informativo e ainda precisa ser revisado por assessoria jurídica antes de entrar em vigor. O ELO Criança foi pensado para organizar o cuidado familiar, não para substituir orientações profissionais.</p><h2>{privacy ? '1. O que guardamos' : '1. Um espaço de cuidado'}</h2><p>{privacy ? 'Guardamos os dados que você escolhe registrar para que o espaço funcione: dados da conta, perfis de crianças, rotina, contatos e registros de compartilhamento.' : 'Ao usar o ELO Criança, você se compromete a fornecer informações verdadeiras e a cuidar do acesso à sua conta. Você decide quais dados entram e quais pessoas recebem cada permissão.'}</p><h2>{privacy ? '2. Compartilhamento com prazo' : '2. Compartilhamentos'}</h2><p>Um acesso compartilhado é limitado ao escopo escolhido e pode expirar ou ser revogado. A pessoa convidada confirma o telefone antes de visualizar informações protegidas.</p><h2>3. Segurança e responsabilidade</h2><p>Tratamos informações de cuidado com atenção e registramos acessos relevantes. Ainda assim, nenhuma tecnologia substitui seu julgamento: revise permissões, prazos e informações sempre que necessário.</p><h2>4. Fale conosco</h2><p>Para dúvidas sobre este rascunho ou sobre seus dados, fale com a pessoa responsável pelo espaço. Os canais definitivos serão adicionados após a revisão jurídica.</p></div><p className="mt-10 text-[15px]">Quer sair? <Link href="/excluir-conta" className="font-semibold underline">Excluir minha conta e meus dados</Link>.</p></article></div>;
}

// Painéis (escola, empresa e administrador) carregam só quando alguém abre.
const PainelPage = lazy(() => import('@/painel'));
const SonsPage = lazy(() => import('@/sons'));
const AdminPage = lazy(() => import('@/admin'));
const Later = ({ children }: { children: React.ReactNode }) => <Suspense fallback={<div className="min-h-[100dvh] bg-background" />}>{children}</Suspense>;

function TrajetoPage() { return <AppShell bare><TrajetoView /></AppShell>; }
function Router() {
  const [location] = useLocation();
  return <ErrorBoundary resetKey={location}><Switch>
    <Route path="/" component={HomePage} /><Route path="/cracha/:badge" component={CrachaPage} /><Route path="/painel/:tab?">{() => <Later><PainelPage /></Later>}</Route><Route path="/admin/:tab?">{() => <Later><AdminPage /></Later>}</Route><Route path="/login" component={LoginPage} /><Route path="/cadastro" component={RegisterPage} /><Route path="/onboarding" component={OnboardingPage} /><Route path="/criancas" component={ChildrenPage} /><Route path="/criancas/:id/cartao">{() => <ChildCardPage AppShell={AppShell} />}</Route><Route path="/criancas/:id" component={ChildPage} /><Route path="/rotina" component={RoutinePage} /><Route path="/casa">{() => SO_TRANSPORTE ? <Redirect to="/" replace /> : <CasaPage AppShell={AppShell} />}</Route><Route path="/indique">{() => <IndiquePage AppShell={AppShell} />}</Route><Route path="/trajeto" component={TrajetoPage} /><Route path="/rastreio" component={TrajetoPage} /><Route path="/demonstracao">{() => <Redirect to="/login" replace />}</Route><Route path="/embarque">{() => <EmbarquePage AppShell={AppShell} />}</Route><Route path="/portaria/:code" component={PortariaPage} /><Route path="/plano">{() => <PlanoPage AppShell={AppShell} />}</Route><Route path="/excluir-conta" component={ExcluirContaPage} /><Route path="/sons">{() => <Later><SonsPage /></Later>}</Route><Route path="/nova-senha" component={NovaSenhaPage} /><Route path="/motorista/:code/:aba?" component={DriverPage} /><Route path="/p/:code" component={BandTapPage} /><Route path="/chamada/:id" component={ParentCallPage} /><Route path="/achado/:id">{() => <FoundReportPage AppShell={AppShell} />}</Route><Route path="/ocorrencias" component={RoutinePage} /><Route path="/d/:code" component={DocCardPage} /><Route path="/pessoas" component={CirclePage} /><Route path="/acessos">{() => SO_TRANSPORTE ? <Redirect to="/" replace /> : <PeoplePage />}</Route><Route path="/menu" component={MenuPage} /><Route path="/notificacoes" component={NotificationsPage} /><Route path="/perfil">{() => <Redirect to="/configuracoes" replace />}</Route><Route path="/configuracoes">{() => <AccountPage AppShell={AppShell} />}</Route><Route path="/access/:token" component={AccessPage} /><Route path="/termos"><LegalPage /></Route><Route path="/privacidade"><LegalPage privacy /></Route><Route component={NotFound} />
  </Switch></ErrorBoundary>;
}

function App() { return <QueryClientProvider client={queryClient}><TooltipProvider><WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, '')}><Router /></WouterRouter><Toaster /></TooltipProvider></QueryClientProvider>; }
export default App;