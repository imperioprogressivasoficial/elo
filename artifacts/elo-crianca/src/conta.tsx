import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { Bus, CalendarClock, Check, ChevronDown, ChevronRight, CircleAlert, FileText, House, LogOut, ScanLine, ScrollText, ShieldCheck, Trash2, UserRound, UsersRound } from 'lucide-react';
import { getGetCurrentUserQueryKey, getListChildrenQueryKey, useGetCurrentUser, useListChildren } from '@workspace/api-client-react';
import { useAtiva } from '@/ativa';
import { desligarAvisos, estadoAvisos, ligarAvisos, type EstadoAvisos } from '@/avisos';
import { Banners } from '@/banners';
import { Button, Field, PageHeader } from '@/components/elo-ui';
import { FotoGrande } from '@/crianca';
import { SO_TRANSPORTE } from '@/foco';
import { Obj, type Objeto } from '@/objetos';
import { api, kidName, type Kid, type Places, type Van } from '@/trajeto';

type Prefs = { van: boolean; band: boolean; missed: boolean; access: boolean; routine: boolean; push: boolean };
type User = { id: number; name: string; email: string; phone: string; role?: string; relationship?: string | null; photoUrl?: string | null; hasPassword?: boolean };
export const VINCULOS = ['Mãe', 'Pai', 'Avó/Avô', 'Tutor(a)', 'Outro responsável'] as const;

const TOPICS: { key: keyof Prefs; icon: React.ElementType; title: string; text: string }[] = [
  { key: 'van', icon: Bus, title: 'A van saiu e está chegando', text: 'Quando o trajeto começa e uns 5 minutos antes de chegar.' },
  { key: 'band', icon: ScanLine, title: 'Embarque e desembarque', text: 'Cada leitura da pulseira, com o horário.' },
  { key: 'missed', icon: CircleAlert, title: 'Não embarcou', text: 'A van passou pelo ponto e a pulseira não foi lida.' },
  { key: 'access', icon: FileText, title: 'Acessos e documentos', text: 'Quando alguém abre o que você liberou.' },
  { key: 'routine', icon: CalendarClock, title: 'Lembretes e rotina', text: 'Os lembretes que você criou.' },
];

function Switch({ on, onChange, testId, label }: { on: boolean; onChange: (v: boolean) => void; testId: string; label: string }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} data-testid={testId}
    className={`relative h-[31px] w-[51px] shrink-0 rounded-full transition-colors ${on ? 'bg-[#34c759]' : 'bg-foreground/15'}`}>
    <span className={`absolute left-0 top-[2px] h-[27px] w-[27px] rounded-full bg-white shadow-[0_3px_8px_rgba(0,0,0,.15)] transition-transform ${on ? 'translate-x-[22px]' : 'translate-x-[2px]'}`} />
  </button>;
}

/** Liga e desliga as notificações deste celular. O som acompanha: sem notificação, sem som. */
export function AvisosRow({ onState }: { onState?: (s: EstadoAvisos) => void }) {
  const [state, setState] = useState<EstadoAvisos | null>(null), [busy, setBusy] = useState(false), [erro, setErro] = useState('');
  const put = (s: EstadoAvisos) => { setState(s); onState?.(s); };
  useEffect(() => { estadoAvisos().then(put).catch(() => put('off')); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const change = async (on: boolean) => { setBusy(true); setErro(''); try { put(await (on ? ligarAvisos() : desligarAvisos())); } catch (e) { setErro((e as Error).message); } finally { setBusy(false); } };
  const text = busy ? 'Só um instante…' : state === 'on' ? 'Você recebe mesmo com o app fechado.' : state === 'off' ? 'Desligadas. Só avisamos se a criança ficar na van ou for encontrada, com o app aberto.'
    : state === 'blocked' ? 'Bloqueadas no celular. Libere as notificações do ELO nos ajustes do aparelho.' : state === 'ios-install' ? 'No iPhone, toque em Compartilhar, depois em "Adicionar à Tela de Início", e abra o ELO pelo ícone.'
      : state === 'unsupported' ? 'Este navegador não recebe notificações. Abra o ELO no celular.' : '';
  return <div className="flex items-center gap-3.5 px-4 py-3.5" data-testid="row-avisos" data-state={state ?? ''}>
    <div className="min-w-0 flex-1"><p className="text-[17px] font-semibold">Notificações</p><p className="mt-0.5 min-h-[19px] text-[14px] leading-snug text-muted-foreground">{text}</p>{erro && <p className="mt-1 text-[14px] font-semibold text-destructive" role="alert">{erro}</p>}</div>
    {(state === 'on' || state === 'off') && <div className={busy ? 'pointer-events-none opacity-60' : ''}><Switch on={state === 'on'} onChange={change} label="Notificações" testId="switch-avisos" /></div>}
  </div>;
}

const sair = async (qc: ReturnType<typeof useQueryClient>, go: (p: string) => void) => { await api('/auth/logout', { method: 'POST', body: '{}' }).catch(() => undefined); go('/login'); qc.clear(); };

/** O que falta para o embarque avisar de verdade. Some quando está tudo feito. */
function TudoPronto() {
  const ativa = useAtiva(), { data } = useListChildren({ query: { queryKey: getListChildrenQueryKey() } });
  const [itens, setItens] = useState<{ t: string; ok: boolean; href: string }[] | null>(null), [aberto, setAberto] = useState(false);
  useEffect(() => {
    if (!data || !ativa) return; let off = false; const kids = data as Kid[];
    (async () => {
      const [vans, bands, av] = await Promise.all([Promise.all(kids.map(k => api<{ van: Van | null; places?: Places }>(`/children/${k.id}/van`))), Promise.all(kids.map(k => api<{ active: boolean }>(`/children/${k.id}/band`))), estadoAvisos().catch(() => 'off' as EstadoAvisos)]);
      const todos = (f: (i: number) => boolean) => kids.length > 0 && kids.every((_, i) => f(i)), falta = (f: (i: number) => boolean) => kids[Math.max(0, kids.findIndex((_, i) => !f(i)))];
      const foto = (i: number) => !!kids[i].photoUrl, end = (i: number) => !!vans[i].places?.home && !!vans[i].places?.school, van = (i: number) => !!vans[i].van, pul = (i: number) => bands[i].active;
      if (!off) setItens([
        { t: 'Foto da criança', ok: todos(foto), href: kids.length ? `/criancas/${falta(foto).id}` : '/criancas?nova=1' }, { t: 'Casa e escola', ok: todos(end), href: '/enderecos' }, { t: 'Transporte conectado', ok: todos(van), href: '/trajeto' },
        { t: 'Pulseira ativada', ok: todos(pul), href: '/pulseira' }, { t: 'Notificações ligadas', ok: av === 'on', href: '/configuracoes/notificacoes' }]);
    })().catch(() => undefined);
    return () => { off = true; };
  }, [data, ativa]);
  const feitos = itens?.filter(i => i.ok).length ?? 0;
  if (!itens || feitos === itens.length) return null;
  return <section className="rounded-[24px] bg-card p-4 shadow-[inset_0_0_0_1px_hsl(var(--foreground)/.1)]" data-testid="tudo-pronto"><button className="flex w-full items-center gap-4 text-left" onClick={() => setAberto(a => !a)} aria-expanded={aberto}><span className="anel" style={{ ['--p' as string]: (feitos / itens.length) * 100 }}><span>{feitos}/{itens.length}</span></span><span className="min-w-0 flex-1"><b className="block text-[17.5px] tracking-[-.02em]">Deixe tudo pronto</b><small className="block text-[14.5px] text-foreground/70">Falta: {itens.find(i => !i.ok)!.t.toLowerCase()}</small></span><ChevronDown size={21} className={`shrink-0 text-foreground/45 transition-transform ${aberto ? 'rotate-180' : ''}`} /></button>
    {aberto && <div className="mt-3">{itens.map(i => <Link key={i.t} href={i.href} className={`tem ${i.ok ? 'ok' : ''}`}><i>{i.ok && <Check size={15} strokeWidth={3} />}</i>{i.t}<ChevronRight size={19} className="ir" /></Link>)}</div>}</section>;
}
const Bloco = ({ nome, href, label }: { nome: Objeto; href: string; label: string }) => <Link href={href} className="bloco" data-testid={`conta-${nome}`}><Obj nome={nome} />{label}</Link>;
const Linha = ({ icon: Icon, href, t, s }: { icon: React.ElementType; href: string; t: string; s?: string }) => <Link href={href} className="lin" data-testid={`conta-linha-${href.split('/').pop()}`}><Icon /><span>{t}{s && <small>{s}</small>}</span><ChevronRight size={20} className="ir" /></Link>;

export function ContaPage() {
  const qc = useQueryClient(), [, go] = useLocation();
  const { data } = useGetCurrentUser({ query: { queryKey: getGetCurrentUserQueryKey(), retry: false } }), me = data as User | undefined, cuidador = me?.role === 'caregiver';
  if (!me) return null;
  return <div className="max-w-4xl" data-testid="conta">
    <div className="flex items-center justify-between gap-5"><div className="min-w-0"><h1 className="break-words text-[34px] font-bold leading-[1.04] tracking-[-.045em]">{me.name}</h1><p className="mt-2 truncate text-[15.5px] text-foreground/70">{me.email}</p></div><FotoGrande src={me.photoUrl} nome={me.name} tamanho={98} rotulo="Trocar sua foto" test="input-account-photo" enviar={async objectPath => { await api('/auth/profile/photo', { method: 'POST', body: JSON.stringify({ objectPath }) }); await qc.invalidateQueries({ queryKey: getGetCurrentUserQueryKey() }); }} /></div>
    <div className="mt-7 grid grid-cols-2 gap-3 md:grid-cols-4"><Bloco nome="ajuda" href="/ajuda" label="Ajuda" />{!cuidador && <Bloco nome="plano" href="/plano" label="Plano" />}<Bloco nome="avisos" href="/configuracoes/notificacoes" label="Notificações" /><Bloco nome="seguranca" href="/configuracoes/seguranca" label="Segurança" /></div>
    {!cuidador && <div className="mt-4 space-y-4"><TudoPronto /><Banners quais={['indique', 'pessoas']} /></div>}
    <div className="mt-6"><Linha icon={UserRound} href="/configuracoes/dados" t="Seus dados" s="Nome, celular, e-mail e vínculo" />{!cuidador && <><Linha icon={UsersRound} href="/pessoas" t="Pessoas" s="Quem mais acompanha" /><Linha icon={House} href="/enderecos" t="Endereços" s="Casa e escola" /></>}<Linha icon={ScrollText} href="/termos" t="Termos de uso" /><Linha icon={ShieldCheck} href="/privacidade" t="Privacidade" />
      <button className="lin" onClick={() => void sair(qc, go)} data-testid="button-account-logout"><LogOut />Sair da conta</button></div>
  </div>;
}

/** Cada assunto da conta em uma tela só. */
export function ContaParte() {
  const { parte } = useParams<{ parte: string }>();
  return <div className="max-w-xl" key={parte}>{parte === 'notificacoes' ? <Notificacoes /> : parte === 'seguranca' ? <Seguranca /> : parte === 'excluir' ? <Excluir /> : <MeusDados />}</div>;
}
type Fim = { ok: boolean; text: string } | null;
const Resultado = ({ v }: { v: Fim }) => v && <p className={`mt-4 text-[15.5px] font-semibold ${v.ok ? 'text-[#0a7568] dark:text-[#6fe0d1]' : 'text-destructive'}`} role={v.ok ? 'status' : 'alert'}>{v.text}</p>;

function MeusDados() {
  const qc = useQueryClient(), [f, setF] = useState<{ name: string; phone: string; email: string; relationship: string } | null>(null), [busy, setBusy] = useState(false), [fim, setFim] = useState<Fim>(null);
  useEffect(() => { api<User>('/auth/me').then(u => setF({ name: u.name, phone: u.phone, email: u.email, relationship: u.relationship ?? '' })).catch(e => setFim({ ok: false, text: (e as Error).message })); }, []);
  const salvar = async (e: React.FormEvent) => { e.preventDefault(); if (!f) return; setBusy(true); setFim(null); try { await api('/auth/profile', { method: 'PATCH', body: JSON.stringify({ ...f, relationship: f.relationship || undefined }) }); await qc.invalidateQueries({ queryKey: getGetCurrentUserQueryKey() }); setFim({ ok: true, text: 'Dados salvos.' }); } catch (err) { setFim({ ok: false, text: (err as Error).message }); } finally { setBusy(false); } };
  return <><PageHeader title="Seus dados" />{f && <form onSubmit={salvar} className="space-y-4"><Field label="Nome" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} autoComplete="name" data-testid="input-account-name" /><Field label="Celular" value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} inputMode="tel" autoComplete="tel" data-testid="input-account-phone" /><Field label="E-mail" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} type="email" autoComplete="email" data-testid="input-account-email" />
    <Vinculo valor={f.relationship} onChange={relationship => setF({ ...f, relationship })} /><Button type="submit" className="w-full !rounded-[16px] !py-4 !text-[17px]" disabled={busy} data-testid="button-save-account">{busy ? 'Salvando…' : 'Salvar'}</Button></form>}<Resultado v={fim} /></>;
}
export function Vinculo({ valor, onChange }: { valor: string; onChange: (v: string) => void }) {
  return <div role="radiogroup" aria-label="Você é"><p className="mb-2 text-[13.5px] font-semibold text-foreground/80">Você é</p><div className="flex flex-wrap gap-2">{VINCULOS.map(v => <button key={v} type="button" role="radio" aria-checked={valor === v} onClick={() => onChange(v)} className={`chip ${valor === v ? 'on' : ''}`} data-testid={`vinculo-${v.toLowerCase().replaceAll(/[^a-zã]+/g, '-')}`}>{v}</button>)}</div></div>;
}

function Notificacoes() {
  const [prefs, setPrefs] = useState<Prefs | null>(null), [estado, setEstado] = useState<EstadoAvisos | null>(null);
  useEffect(() => { api<{ prefs: Prefs }>('/auth/notify-prefs').then(r => setPrefs(r.prefs)).catch(() => undefined); }, []);
  const mudar = async (key: keyof Prefs, value: boolean) => { setPrefs(p => p && { ...p, [key]: value }); try { setPrefs((await api<{ prefs: Prefs }>('/auth/notify-prefs', { method: 'PUT', body: JSON.stringify({ [key]: value }) })).prefs); } catch { setPrefs(p => p && { ...p, [key]: !value }); } };
  return <><PageHeader title="Notificações" /><div className="group-ios"><AvisosRow onState={setEstado} />{prefs && estado && estado !== 'off' && TOPICS.filter(t => !SO_TRANSPORTE || t.key !== 'routine').map(t => { const Icon = t.icon; return <div key={t.key} className="flex items-center gap-4 px-4 py-3.5"><Icon size={23} strokeWidth={1.8} className="shrink-0" /><div className="min-w-0 flex-1"><p className="text-[16.5px] font-semibold">{t.title}</p><p className="text-[14px] text-muted-foreground">{t.text}</p></div><Switch on={prefs[t.key]} onChange={v => void mudar(t.key, v)} label={t.title} testId={`switch-${t.key}`} /></div>; })}</div><p className="mt-3 text-[14px] text-muted-foreground">Vale só para você. Cada responsável escolhe as próprias.</p></>;
}

function Seguranca() {
  const [tem, setTem] = useState<boolean | null>(null), [pw, setPw] = useState({ current: '', next: '' }), [busy, setBusy] = useState(false), [fim, setFim] = useState<Fim>(null);
  useEffect(() => { api<User>('/auth/me').then(u => setTem(u.hasPassword !== false)).catch(() => setTem(true)); }, []);
  const salvar = async (e: React.FormEvent) => { e.preventDefault(); setBusy(true); setFim(null); try { await api('/auth/password', { method: 'POST', body: JSON.stringify(pw) }); setPw({ current: '', next: '' }); setTem(true); setFim({ ok: true, text: 'Senha salva.' }); } catch (err) { setFim({ ok: false, text: (err as Error).message }); } finally { setBusy(false); } };
  return <><PageHeader title="Segurança" />{tem !== null && <form className="space-y-4" onSubmit={salvar}><h2 className="text-[19px] font-bold tracking-[-.025em]">{tem ? 'Trocar a senha' : 'Criar uma senha'}</h2>{!tem && <p className="text-[15.5px] text-foreground/75">Hoje você entra pelo Google ou pela Apple. Com uma senha, também entra pelo e-mail.</p>}{tem && <Field label="Senha atual" type="password" value={pw.current} onChange={e => setPw({ ...pw, current: e.target.value })} autoComplete="current-password" data-testid="input-password-current" />}<Field label="Nova senha" type="password" value={pw.next} onChange={e => setPw({ ...pw, next: e.target.value })} autoComplete="new-password" placeholder="6 caracteres ou mais" data-testid="input-password-next" /><Button type="submit" className="w-full !rounded-[16px] !py-4 !text-[17px]" disabled={busy || (tem && !pw.current) || pw.next.length < 6} data-testid="button-change-password">{busy ? 'Salvando…' : 'Salvar senha'}</Button></form>}<Resultado v={fim} />
    <div className="mt-9"><Linha icon={ScanLine} href="/pulseira" t="Perdi a pulseira" s="Bloqueie a antiga na hora" /><Linha icon={UsersRound} href="/pessoas" t="Quem tem acesso" s="Veja e remova pessoas" /><Linha icon={ShieldCheck} href="/privacidade" t="Privacidade dos dados" /><Link href="/configuracoes/excluir" className="lin text-destructive" data-testid="button-open-delete"><Trash2 />Excluir conta<ChevronRight size={20} className="ir" /></Link></div></>;
}

function Excluir() {
  const qc = useQueryClient(), [, go] = useLocation(), [tem, setTem] = useState(true), [v, setV] = useState(''), [busy, setBusy] = useState(false), [fim, setFim] = useState<Fim>(null);
  useEffect(() => { api<User>('/auth/me').then(u => setTem(u.hasPassword !== false)).catch(() => undefined); }, []);
  const apagar = async (e: React.FormEvent) => { e.preventDefault(); setBusy(true); setFim(null); try { await api('/auth/account', { method: 'DELETE', body: JSON.stringify({ password: v }) }); go('/login'); qc.clear(); } catch (err) { setFim({ ok: false, text: (err as Error).message }); setBusy(false); } };
  return <><PageHeader title="Excluir conta" /><p className="text-[16.5px] leading-relaxed text-foreground/80">Se você é o titular, saem junto as crianças, o histórico, os documentos e as pessoas da família. Não dá para desfazer. A assinatura não é cancelada sozinha: cancele antes pelo e-mail da compra.</p><form className="mt-6 space-y-4" onSubmit={apagar}><Field label={tem ? 'Confirme com sua senha' : 'Digite EXCLUIR para confirmar'} type={tem ? 'password' : 'text'} value={v} onChange={e => setV(e.target.value)} autoComplete={tem ? 'current-password' : 'off'} data-testid="input-delete-password" /><Button variant="danger" type="submit" className="w-full !rounded-[16px] !py-4 !text-[17px]" disabled={!v || busy} data-testid="button-delete-account">{busy ? 'Excluindo…' : 'Excluir minha conta'}</Button></form><Resultado v={fim} /></>;
}
