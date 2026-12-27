import { QueryClient, QueryClientProvider, useQueries, useQueryClient } from '@tanstack/react-query';
import { Children, useEffect, useMemo, useRef, useState } from 'react';
import { Bell, BookOpen, CalendarClock, Camera, Check, CheckCircle2, ChevronRight, CircleAlert, Clock3, Copy, Download, ExternalLink, FileText, Heart, Info, LockKeyhole, LogOut, Mail, MapPin, Pencil, Phone, Plus, Send, Settings2, ShieldCheck, Sparkles, Trash2, Upload, UserRound, UsersRound, X } from 'lucide-react';
import { Link, Redirect, Route, Switch, useLocation, useParams, Router as WouterRouter } from 'wouter';
import {
  getGetAccessQueryKey, getGetChildQueryKey, getGetCurrentUserQueryKey, getGetDashboardQueryKey, getGetShareQueryKey, getListChildrenQueryKey, getListFamilyMembersQueryKey, getListNotificationsQueryKey, getListRoutinesQueryKey, getListShareLogsQueryKey, getListSharesQueryKey,
  useConfirmAccess, useCreateCare, useCreateChild, useCreateChildDocument, useCreateContact, useCreateFamilyMember, useCreateReminder, useCreateRoutine, useCreateShare, useDeleteChild, useDeleteChildDocument, useDeleteFamilyMember, useDeleteRoutine, useGetAccess, useGetChild, useGetCurrentUser, useGetDashboard, useGetShare, useHealthCheck, useListChildren, useListFamilyMembers, useListNotifications, useListRoutines, useListShareLogs, useListShares, useLogin, useLogout, useMarkAllNotificationsRead, useMarkNotificationRead, useRegister, useReportIncident, useRequestOtp, useRevokeShare, useSeedDemo, useUpdateChild, useUpdateChildPhoto, useUpdateFamilyMember, useUpdateProfilePhoto, useUpdateRoutine, useVerifyOtp, listRoutines,
} from '@workspace/api-client-react';
import type { AccessPayload, Child, ChildDetail, ChildDocument, FamilyMember, Share } from '@workspace/api-client-react';
import { esquecerRecentes } from '@/endereco';
import { EsquecidoPage } from '@/esquecido';
import { ViagemPage } from '@/viagem';
import { bahiaToday, esquecerViagens, Face, TrajetoView, type Kid } from '@/trajeto';
import { avisoDaViagem } from '@/mapa3d';
import { vivoFamilia } from '@/vivo';
import { EmbarquePage, PortariaPage } from '@/embarque';
import { PlanoPage } from '@/plano';
import { NovaSenhaPage } from '@/senha';
import { cadastraAparelho, esqueceAparelho, ouveApp } from '@/app-loja';
import { avisosCalados, religaAvisos, soltaAvisos } from '@/avisos';
import { tocar, tocarAvisos, urgente } from '@/som';
import { enviarFoto } from '@/foto';
import { EloSymbol } from '@/components/brand';
import type { SharedDoc } from '@/documentos';
import { lazy, Suspense } from 'react';
import { SchoolExit } from '@/escola';
import { FoundReportPage } from '@/achados';
import { LogBook } from '@/ocorrencias';
import { IncomingCallWatcher, ParentCallPage } from '@/chamada';
import { SO_TRANSPORTE, avisoVisivel, doTransporte } from '@/foco';
import { OnboardingFlow } from '@/onboarding';
import { ErrorBoundary } from '@/components/error-boundary';
import { IconBand, IconBell, IconCasa, IconDoc, IconHeart, IconHistory, IconLink, IconPeople, IconShield, IconTrack, IconUser, ReadIcon, readKind, readSentence } from '@/components/icons';
import { Badge, Button, Card, EmptyState, ErrorState, Field, formatDate, LoadingPage, Logo, PageHeader, SectionTitle, Skeleton, StatCard, TextField } from '@/components/elo-ui';
import { Casca, Carregando, Paginas } from '@/casca';
import { pronto } from '@/abertura';
import { HomePage } from '@/home';
import { ConvitePage } from '@/convite';
import { retomaConvite } from '@/convite-dados';
import { AjudaPage, OpcoesPage } from '@/opcoes';
import { HistoricoPage } from '@/historico';
import { EnderecosPage } from '@/enderecos';
import { ContaPage, ContaParte } from '@/conta';
import { CriancaPage, CriancasPage, DocumentosPage } from '@/crianca';
import { PulseiraPage } from '@/pulseira';
import { CadastroPage, LoginPage } from '@/entrar';
import NotFound from '@/pages/not-found';

const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 15_000 } } });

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

function Notice({ message }: { message: string }) {
  if (!message) return null;
  return <div className="fixed bottom-5 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full bg-sidebar px-4 py-3 text-sm font-semibold text-sidebar-foreground shadow-xl"><CheckCircle2 size={17} className="text-secondary" />{message}</div>;
}

type Aviso = { id: number; title: string; message: string; type?: string; link?: string | null; read?: boolean; createdAt?: string | Date | null };
function useBrowserNotificationFeed(notifications?: Aviso[]) {
  const seenIds = useRef<Set<number> | null>(null);
  const [fresh, setFresh] = useState<Aviso | null>(null), [saindo, setSaindo] = useState(false);
  useEffect(() => { setSaindo(false); if (!fresh) return; const s = window.setTimeout(() => setSaindo(true), 6500), t = window.setTimeout(() => setFresh(null), 6800); return () => { clearTimeout(s); clearTimeout(t); }; }, [fresh]);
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
  return { fresh, saindo, dismiss: () => setFresh(null) };
}
/** Faixa que desce quando um aviso chega com o app aberto, junto com o som. */
function AvisoNaTela({ item, saindo, onClose }: { item: Aviso | null; saindo: boolean; onClose: () => void }) {
  const [, go] = useLocation(), { data: criancas } = useListChildren({ query: { queryKey: getListChildrenQueryKey(), enabled: !!item } });
  if (!item) return null;
  const to = item.link || (/van|embarcou|chegando|próxima parada/i.test(item.title) ? '/trajeto' : '/notificacoes');
  const kid = avisoDaViagem(item.title) ? criancas?.find(c => `${item.title} ${item.message}`.includes(c.preferredName || c.name)) : undefined;
  return <button key={item.id} className={`aviso-tela ${saindo ? 'sai' : ''}`} onClick={() => { onClose(); go(to); }} data-testid="aviso-tela">
    {kid ? <Face kid={kid} size={46} /> : <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[12px] bg-gradient-to-br from-[#0AD3CB] to-[#03A8A2] text-white"><EloSymbol className="h-[13px] w-auto" /></span>}
    <span className="min-w-0 flex-1"><b>{item.title}</b><small>{item.message}</small></span>
  </button>;
}

/** As telas de dentro já nascem na moldura (Moldura, lá embaixo). Fica para quem recebe AppShell por fora. */
function AppShell({ children }: { children: React.ReactNode }) { return <>{children}</>; }

function CirclePage() {
  const { data: members, isLoading, isError, refetch } = useListFamilyMembers({ query: { queryKey: getListFamilyMembersQueryKey() } });
  const create = useCreateFamilyMember();
  const update = useUpdateFamilyMember();
  const remove = useDeleteFamilyMember();
  const { show, notice } = useNotice();
  const [editing, setEditing] = useState<FamilyMember | null>(null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', phone: '', relationship: 'Outro responsável', password: '' });
  const [error, setError] = useState(''), [novoAcesso, setNovoAcesso] = useState('');
  const openCreate = () => { setEditing(null); setForm({ name: '', email: '', phone: '', relationship: 'Outro responsável', password: '' }); setError(''); setOpen(true); };
  const openEdit = (member: FamilyMember) => { setEditing(member); setForm({ name: member.name, email: member.email, phone: member.phone, relationship: member.relationship, password: '' }); setError(''); setOpen(true); };
  const save = () => {
    setError('');
    if (editing) {
      update.mutate({ memberId: editing.id, data: { name: form.name, phone: form.phone, relationship: form.relationship as 'Mãe' } }, { onSuccess: () => { show('Pessoa atualizada.'); setEditing(null); setOpen(false); void refetch(); }, onError: cause => setError(cause instanceof Error ? cause.message.replace(/^HTTP \d+ [^:]+:\s*/, '') : 'Não foi possível atualizar.') });
      return;
    }
    create.mutate({ data: { ...form, relationship: form.relationship as 'Mãe' } }, { onSuccess: () => { setNovoAcesso(`Oi, ${form.name.trim().split(' ')[0]}! Criei o seu acesso ao ELO para acompanhar o transporte.\n\nEntre em ${location.origin}/login\nE-mail: ${form.email.trim()}\nSenha provisória: ${form.password}\n\nDepois de entrar, troque a senha em Conta.`); setEditing(null); setOpen(false); void refetch(); }, onError: cause => setError(cause instanceof Error ? cause.message.replace(/^HTTP \d+ [^:]+:\s*/, '') : 'Não foi possível criar o acesso.') });
  };
  if (isLoading) return <AppShell><LoadingPage /></AppShell>;
  if (isError) return <AppShell><ErrorState onRetry={() => refetch()} /></AppShell>;
  const list = members ?? [];
  return <AppShell><div className="stagger">
    <PageHeader title="Pessoas" description="Pai, mãe e avós: cada um acompanha o transporte no próprio celular." action={<Button onClick={openCreate} data-testid="button-add-circle-member"><Plus size={17} /> Criar acesso</Button>} />
    <div className="mb-6 flex flex-wrap gap-3">{!SO_TRANSPORTE && <Link href="/acessos" className="inline-flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-2.5 text-sm font-semibold hover:bg-muted"><LockKeyhole size={16} /> Links temporários</Link>}<span className="rounded-xl bg-accent/40 px-4 py-2.5 text-sm font-semibold text-accent-foreground">{list.length} {list.length === 1 ? 'pessoa' : 'pessoas'} com conta</span></div>
    {novoAcesso && <Card className="mb-6" data-testid="novo-acesso"><h2 className="font-display text-lg font-bold">Acesso criado</h2><p className="mt-1 text-[15px] text-muted-foreground">Mande para a pessoa o endereço, o e-mail e a senha.</p><div className="mt-4 flex flex-wrap gap-2"><a className="inline-flex min-h-[46px] items-center rounded-full bg-[#117a43] px-5 text-[15.5px] font-semibold text-white" href={`https://wa.me/?text=${encodeURIComponent(novoAcesso)}`} target="_blank" rel="noreferrer">Mandar no WhatsApp</a><Button variant="secondary" onClick={() => { void navigator.clipboard.writeText(novoAcesso).then(() => show('Copiado.')); }}>Copiar</Button><Button variant="ghost" onClick={() => setNovoAcesso('')}>Fechar</Button></div></Card>}
    {list.length ? <div className="grid gap-4 md:grid-cols-2">{list.map(member => <Card key={member.id} className="flex items-start gap-4"><span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-accent text-lg font-bold text-accent-foreground">{member.name.slice(0, 1).toUpperCase()}</span><div className="min-w-0 flex-1"><div className="flex flex-wrap items-start justify-between gap-2"><div><h2 className="font-display text-xl font-bold">{member.name}</h2><p className="mt-1 text-sm text-primary">{member.relationship}</p></div><div className="flex gap-1"><button className="rounded-lg p-2 text-muted-foreground hover:bg-muted hover:text-foreground" onClick={() => openEdit(member)} aria-label={`Editar ${member.name}`}><Pencil size={16} /></button><button className="rounded-lg p-2 text-muted-foreground hover:bg-destructive/10 hover:text-destructive" onClick={() => { if (window.confirm(`Remover ${member.name} do círculo?`)) remove.mutate({ memberId: member.id }, { onSuccess: () => { show('Pessoa removida.'); void refetch(); } }); }} aria-label={`Remover ${member.name}`}><Trash2 size={16} /></button></div></div><p className="mt-3 truncate text-sm text-muted-foreground">{member.email}</p><p className="mt-1 text-sm text-muted-foreground">{member.phone}</p></div></Card>)}</div> : <EmptyState title="Seu círculo começa aqui" text="Crie um acesso para outro responsável acompanhar o cuidado com uma conta própria." action={<Button onClick={openCreate}><Plus size={17} /> Criar acesso</Button>} />}
    <Card className="mt-6 border-primary/15 bg-primary/[.03]"><div className="flex items-start gap-3"><ShieldCheck size={20} className="mt-0.5 shrink-0 text-primary" /><div><h2 className="font-display text-lg font-bold">Uma conta para cada responsável</h2><p className="mt-1 text-sm leading-relaxed text-muted-foreground">A pessoa entra com o próprio e-mail e senha.{!SO_TRANSPORTE && ' Para escola, cuidador ou um acesso pontual, use um link temporário separado.'}</p></div></div></Card>
    <div className="fixed inset-0 z-50 grid place-items-center bg-foreground/30 p-5" hidden={!open} role="dialog" aria-modal="true"><div className="w-full max-w-lg rounded-3xl border border-border bg-background p-6 shadow-2xl"><div className="flex items-start justify-between"><div><p className="font-data text-[10px] uppercase tracking-[.2em] text-primary">{editing ? 'editar pessoa' : 'novo acesso'}</p><h2 className="mt-1 font-display text-2xl font-bold">{editing ? 'Editar pessoa' : 'Criar acesso'}</h2></div><button onClick={() => { setOpen(false); setEditing(null); }} className="rounded-xl p-2 hover:bg-muted"><X size={18} /></button></div><div className="mt-6 space-y-4"><p className="text-sm text-muted-foreground">{editing ? 'Atualize os dados do responsável.' : 'A pessoa poderá entrar no ELO usando estes dados.'}</p><Field label="Nome completo" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /><div className="grid gap-4 sm:grid-cols-2"><Field label="E-mail de acesso" type="email" value={form.email} disabled={!!editing} onChange={e => setForm({ ...form, email: e.target.value })} /><Field label="Celular" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} /></div><label className="block"><span className="mb-1.5 block text-xs font-semibold text-foreground/75">Parentesco</span><select className="w-full rounded-xl border border-input bg-background px-3.5 py-3 text-sm" value={form.relationship} onChange={e => setForm({ ...form, relationship: e.target.value })}>{relationshipOptions.map(option => <option key={option}>{option}</option>)}</select></label>{!editing && <Field label="Senha provisória" type="password" minLength={6} value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} />}</div><p className="mt-3 min-h-5 text-sm text-destructive">{error}</p><div className="mt-3 flex justify-end gap-2"><Button variant="ghost" onClick={() => { setOpen(false); setEditing(null); }}>Cancelar</Button><Button onClick={save} disabled={form.name.length < 2 || form.phone.length < 8 || (!editing && (form.email.length < 5 || form.password.length < 6))}>{(create.isPending || update.isPending) ? 'Salvando...' : editing ? 'Salvar alterações' : 'Criar acesso'}</Button></div></div></div>
    <Notice message={notice} />
  </div></AppShell>;
}

const relationshipOptions = ['Mãe', 'Pai', 'Avó/Avô', 'Tutor(a)', 'Outro responsável'];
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
   {SO_TRANSPORTE && <div className="tema mb-5 max-w-[420px]" role="tablist"><button role="tab" aria-selected={view === 'leituras'} className={view === 'leituras' ? 'on' : ''} onClick={() => setView('leituras')} data-testid="hist-leituras">Embarques</button><button role="tab" aria-selected={view === 'motorista'} className={view === 'motorista' ? 'on' : ''} onClick={() => setView('motorista')} data-testid="hist-motorista">Recados do motorista</button></div>}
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
  if (isError && !data) return <AppShell><ErrorState onRetry={() => refetch()} /></AppShell>;
  const unread = notifications?.filter(item => !item.read).length || 0;
  return <AppShell><div className="stagger"><PageHeader title="Notificações" description="Embarque, desembarque, chegada do transporte e o que o motorista registrou." action={<div className="flex items-center justify-between gap-3"><span className="text-[15px] font-semibold text-muted-foreground" data-testid="text-unread">{unread === 0 ? 'Tudo lido' : unread === 1 ? '1 não lida' : `${unread} não lidas`}</span>{unread > 0 && <Button variant="ghost" onClick={() => markAll.mutate(undefined, { onSuccess: () => qc.invalidateQueries({ queryKey: getListNotificationsQueryKey() }) })} disabled={markAll.isPending} data-testid="button-mark-all-notifications">{markAll.isPending ? 'Atualizando...' : 'Marcar todas como lidas'}</Button>}</div>} />{notifications?.length ? <div className="group-ios">{notifications.map(item => { const alerta = item.type === 'incident' || item.type === 'found' || item.type === 'vanalert' || item.type === 'onboard' || item.type === 'missed'; const link = (item as { link?: string | null }).link; const lida = () => { if (!item.read) mark.mutate({ notificationId: item.id }, { onSuccess: () => qc.invalidateQueries({ queryKey: getListNotificationsQueryKey() }) }); }; return <div key={item.id} className="relative flex items-start gap-3.5 px-4 py-4" onClick={lida} data-testid={`notification-${item.id}`}><span className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${alerta ? 'bg-destructive/10 text-destructive' : 'bg-accent text-accent-foreground'}`}>{alerta ? <CircleAlert size={18} /> : <Bell size={18} />}</span><div className="min-w-0 flex-1"><div className="flex items-start justify-between gap-3"><p className={`text-[16px] leading-snug ${item.read ? 'font-medium' : 'font-bold'}`}>{item.title}</p>{!item.read && <button onClick={e => { e.stopPropagation(); lida(); }} className="-m-2.5 shrink-0 p-2.5" aria-label="Marcar como lida" data-testid={`button-read-notification-${item.id}`}><span className="block h-2.5 w-2.5 rounded-full bg-[var(--rosa)]" /></button>}</div><p className="mt-1 text-[15px] leading-relaxed text-foreground/75">{item.message}</p>{link && <Link href={link} className="mt-2.5 inline-flex min-h-[38px] items-center rounded-full bg-[#0f8f80] px-4 text-[14px] font-semibold text-white" data-testid={`link-notification-${item.id}`}>{link.startsWith('/plano') ? 'Ver o plano' : 'Ver o aviso'}</Link>}<p className="mt-1.5 text-[13px] text-muted-foreground">{formatDate(item.createdAt, true)}</p></div></div>; })}</div> : <EmptyState title="Tudo em silêncio" text="Quando houver algo importante para o seu círculo, aparecerá aqui." />}</div></AppShell>;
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

// Painéis (escola, empresa e administrador) carregam só quando alguém abre.
const PainelPage = lazy(() => import('@/painel'));
// O que os pais quase nunca abrem também espera: o app deles entra mais leve.
const DriverPage = lazy(() => import('@/driver').then(m => ({ default: m.DriverPage })));
const BandTapPage = lazy(() => import('@/driver').then(m => ({ default: m.BandTapPage })));
const MotoristaEntrar = lazy(() => import('@/motorista-entrar').then(m => ({ default: m.MotoristaEntrar })));
const CrachaPage = lazy(() => import('@/equipe').then(m => ({ default: m.CrachaPage })));
const DocCardPage = lazy(() => import('@/docs-card').then(m => ({ default: m.DocCardPage })));
const CasaPage = lazy(() => import('@/casa').then(m => ({ default: m.CasaPage })));
const ExcluirContaPage = lazy(() => import('@/excluir').then(m => ({ default: m.ExcluirContaPage })));
const LegalPage = lazy(() => import('@/legal').then(m => ({ default: m.LegalPage })));
const ChildCardPage = lazy(() => import('@/cartao').then(m => ({ default: m.ChildCardPage })));
const IndiquePage = lazy(() => import('@/indique').then(m => ({ default: m.IndiquePage })));
const PontoPage = lazy(() => import('@/ponto'));
const SonsPage = lazy(() => import('@/sons'));
const AdminPage = lazy(() => import('@/admin'));
const Later = ({ children }: { children: React.ReactNode }) => <Suspense fallback={<div className="min-h-[100dvh] bg-background" />}>{children}</Suspense>;

const TELAS: Record<string, React.ComponentType> = { '/': HomePage, '/menu': OpcoesPage, '/rotina': SO_TRANSPORTE ? HistoricoPage : RoutinePage, '/configuracoes': ContaPage };
const TELAS_CUIDADOR: Record<string, React.ComponentType> = { '/menu': TELAS['/menu'], '/rotina': TELAS['/rotina'], '/configuracoes': ContaPage };
const DE_DENTRO = /^\/($|(trajeto|rastreio|embarque|rotina|ocorrencias|esquecido|menu|criancas|pessoas|plano|indique|notificacoes|configuracoes|perfil|achado|pulseira|enderecos|documentos|ajuda|casa|acessos)(\/|$))/;
const TELA_CHEIA = /^\/(trajeto|rastreio)/;
/** Telas que abrem por cima, com o próprio X: sem a logo e sem a barra de baixo. */
const POR_CIMA = /^\/(rotina\/viagem|esquecido)\//;

/** Uma moldura só para o app dos pais: topo, sininho, abas e avisos continuam de pé quando a tela troca. */
function Moldura() {
  const [location, go] = useLocation(), qc = useQueryClient(), logout = useLogout();
  const { data: user, error: falha } = useGetCurrentUser({ query: { queryKey: getGetCurrentUserQueryKey(), retry: false, staleTime: 60_000, refetchInterval: q => (q.state.status === 'error' ? 4000 : false) } });
  // Só o servidor dizendo "sem sessão" leva ao login. Sinal fraco ou servidor reiniciando: continua aqui e tenta de novo.
  const semSessao = (falha as { status?: number } | null)?.status === 401;
  const { data } = useListNotifications({ query: { queryKey: getListNotificationsQueryKey(), retry: false, refetchInterval: 12_000, enabled: !!user } });
  const avisos = useMemo(() => data?.filter(avisoVisivel) as Aviso[] | undefined, [data]);
  const aviso = useBrowserNotificationFeed(avisos);
  const mark = useMarkNotificationRead(), markAll = useMarkAllNotificationsRead();
  const relista = () => void qc.invalidateQueries({ queryKey: getListNotificationsQueryKey() });
  // O push avisa o app aberto na hora, sem esperar a próxima consulta.
  useEffect(() => { const sw = navigator.serviceWorker; if (!sw) return; const on = (e: MessageEvent) => { if (e.data?.type === 'elo-aviso') relista(); }; sw.addEventListener('message', on); return () => sw.removeEventListener('message', on); }, [qc]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => vivoFamilia.ouve({ muda: relista }), [qc]); // eslint-disable-line react-hooks/exhaustive-deps
  // Sem sessão, as telas internas levam para o login (e voltam para onde a pessoa estava).
  useEffect(() => { if (semSessao) go(`/login?volta=${encodeURIComponent(location + window.location.search)}`, { replace: true }); }, [semSessao]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (user) pronto(); }, [user]);
  // Entrou depois de abrir o convite do motorista (até pelo Google ou pela Apple): volta para o convite, uma vez só.
  useEffect(() => { if (!user) return; const c = retomaConvite(); if (c) go(`/convite/${c}`, { replace: true }); }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // Aberto pelo app da loja: o cartão da viagem passa a chegar neste celular.
  useEffect(() => { if (!user) return; const f = () => void cadastraAparelho(); f(); void religaAvisos().catch(() => undefined); return ouveApp(f); }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!user) return <Carregando aviso={falha && !semSessao ? 'Sem internet. Tentando de novo…' : undefined} />;
  const cuidador = user.role === 'caregiver';
  return <Casca nome={user.name || 'Responsável'} foto={objectUrl((user as { photoUrl?: string | null }).photoUrl)} cuidador={cuidador} avisos={avisos ?? []} semTopo={TELA_CHEIA.test(location)} semMenu={POR_CIMA.test(location)}
    lerTudo={() => markAll.mutate(undefined, { onSuccess: relista })} ler={id => mark.mutate({ notificationId: id }, { onSuccess: relista })} onSair={() => { void esqueceAparelho().then(soltaAvisos).catch(() => undefined).then(() => logout.mutate(undefined, { onSuccess: () => { go('/login'); qc.clear(); esquecerViagens(); esquecerRecentes(); } })); }}>
    <Paginas telas={cuidador ? TELAS_CUIDADOR : TELAS} inteiras={TELA_CHEIA}><Switch>
      <Route path="/">{() => <Redirect to={SO_TRANSPORTE ? '/trajeto' : '/casa'} replace />}</Route>
      <Route path="/trajeto" component={TrajetoView} /><Route path="/rastreio" component={TrajetoView} /><Route path="/ocorrencias">{() => <HistoricoPage recados />}</Route>
      {/* Avisos antigos da semana guardaram este endereço. */}<Route path="/historico">{() => <Redirect to="/rotina" replace />}</Route>
      <Route path="/criancas" component={CriancasPage} /><Route path="/criancas/:id/cartao">{() => <Later><ChildCardPage AppShell={AppShell} /></Later>}</Route><Route path="/criancas/:id" component={CriancaPage} />
      <Route path="/documentos" component={DocumentosPage} /><Route path="/pulseira" component={PulseiraPage} /><Route path="/enderecos" component={EnderecosPage} /><Route path="/ajuda" component={AjudaPage} />
      <Route path="/embarque">{() => <EmbarquePage AppShell={AppShell} />}</Route><Route path="/plano">{() => <PlanoPage AppShell={AppShell} />}</Route><Route path="/indique">{() => <Later><IndiquePage AppShell={AppShell} /></Later>}</Route>
      <Route path="/pessoas" component={CirclePage} /><Route path="/notificacoes" component={NotificationsPage} /><Route path="/rotina/viagem/:id" component={ViagemPage} /><Route path="/esquecido/:id" component={EsquecidoPage} /><Route path="/configuracoes/:parte" component={ContaParte} /><Route path="/perfil">{() => <Redirect to="/configuracoes" replace />}</Route>
      <Route path="/achado/:id">{() => <FoundReportPage AppShell={AppShell} />}</Route><Route path="/casa">{() => SO_TRANSPORTE ? <Redirect to="/" replace /> : <Later><CasaPage AppShell={AppShell} /></Later>}</Route><Route path="/acessos">{() => SO_TRANSPORTE ? <Redirect to="/" replace /> : <PeoplePage />}</Route>
      <Route component={NotFound} />
    </Switch></Paginas><AvisoNaTela item={aviso.fresh} saindo={aviso.saindo} onClose={aviso.dismiss} /><IncomingCallWatcher />
  </Casca>;
}

/** Páginas que abrem sem a moldura: a tela de abertura sai assim que elas aparecem. */
function PorFora({ children }: { children: React.ReactNode }) { const [path] = useLocation(); useEffect(() => { if (!/^\/(login|cadastro|onboarding|termos|privacidade)/.test(path)) pronto(); }, [path]); return <>{children}</>; }
function Router() {
  const [location, irPara] = useLocation();
  // Tocou na notificação com o app aberto: troca de tela sem recarregar, para não parar o GPS nem perder o que está aberto.
  useEffect(() => { const sw = navigator.serviceWorker; if (!sw) return; const on = (e: MessageEvent) => { if (e.data?.type !== 'elo-abre') return; e.ports[0]?.postMessage(true); const url = String(e.data.url); if (url !== window.location.pathname + window.location.search) irPara(url); }; sw.addEventListener('message', on); return () => sw.removeEventListener('message', on); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (DE_DENTRO.test(location)) return <ErrorBoundary resetKey={location}><Moldura /></ErrorBoundary>;
  return <ErrorBoundary resetKey={location}><PorFora><Switch>
    <Route path="/cracha/:badge">{() => <Later><CrachaPage /></Later>}</Route><Route path="/convite/:code" component={ConvitePage} /><Route path="/painel/:tab?">{() => <Later><PainelPage /></Later>}</Route><Route path="/admin/:tab?">{() => <Later><AdminPage /></Later>}</Route><Route path="/login" component={LoginPage} /><Route path="/cadastro" component={CadastroPage} /><Route path="/onboarding" component={OnboardingPage} />
    <Route path="/demonstracao">{() => <Redirect to="/login" replace />}</Route><Route path="/portaria/:code" component={PortariaPage} /><Route path="/ponto/:code">{() => <Later><PontoPage /></Later>}</Route><Route path="/excluir-conta">{() => <Later><ExcluirContaPage /></Later>}</Route><Route path="/sons">{() => <Later><SonsPage /></Later>}</Route><Route path="/nova-senha" component={NovaSenhaPage} /><Route path="/motorista">{() => <Later><MotoristaEntrar /></Later>}</Route><Route path="/motorista/:code/:aba?">{() => <Later><DriverPage /></Later>}</Route><Route path="/p/:code">{() => <Later><BandTapPage /></Later>}</Route><Route path="/chamada/:id" component={ParentCallPage} /><Route path="/d/:code">{() => <Later><DocCardPage /></Later>}</Route><Route path="/access/:token" component={AccessPage} />
    <Route path="/termos"><Later><LegalPage /></Later></Route><Route path="/privacidade"><Later><LegalPage privacidade /></Later></Route><Route component={NotFound} />
  </Switch></PorFora></ErrorBoundary>;
}

function App() { return <QueryClientProvider client={queryClient}><WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, '')}><Router /></WouterRouter></QueryClientProvider>; }
export default App;