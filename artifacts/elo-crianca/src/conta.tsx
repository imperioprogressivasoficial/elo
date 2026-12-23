import { useEffect, useState } from 'react';
import { Link, useLocation, useParams, useSearch } from 'wouter';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bus, CalendarClock, Check, ChevronDown, ChevronRight, CircleAlert, FileText, House, LockKeyhole, LogOut, Monitor, ScanLine, ScrollText, ShieldCheck, Smartphone, Tablet, UserRound, UsersRound } from 'lucide-react';
import { getGetCurrentUserQueryKey, getListChildrenQueryKey, useGetCurrentUser, useListChildren } from '@workspace/api-client-react';
import { useAtiva } from '@/ativa';
import { desligarAvisos, estadoAvisos, ligarAvisos, type EstadoAvisos } from '@/avisos';
import { Banners } from '@/banners';
import { Button, Field, PageHeader } from '@/components/elo-ui';
import { FotoGrande } from '@/crianca';
import { useVoltar } from '@/casca';
import { SO_TRANSPORTE } from '@/foco';
import { Folha, TopoTela } from '@/folha';
import { esquecerRecentes } from '@/endereco';
import { MarcaApple, MarcaGoogle } from '@/marcas';
import { tocar } from '@/som';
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

const sair = async (qc: ReturnType<typeof useQueryClient>, go: (p: string) => void) => { await api('/auth/logout', { method: 'POST', body: '{}' }).catch(() => undefined); go('/login'); qc.clear(); esquecerRecentes(); };

type Passo = { t: string; ok: boolean; href: string; porque: string };
function usePronto() {
  const ativa = useAtiva(), { data } = useListChildren({ query: { queryKey: getListChildrenQueryKey() } });
  const [itens, setItens] = useState<Passo[] | null>(null);
  useEffect(() => {
    if (!data || !ativa) return; let off = false; const kids = data as Kid[];
    (async () => {
      const [vans, bands, av] = await Promise.all([Promise.all(kids.map(k => api<{ van: Van | null; places?: Places }>(`/children/${k.id}/van`))), Promise.all(kids.map(k => api<{ active: boolean }>(`/children/${k.id}/band`))), estadoAvisos().catch(() => 'off' as EstadoAvisos)]);
      const todos = (f: (i: number) => boolean) => kids.length > 0 && kids.every((_, i) => f(i)), falta = (f: (i: number) => boolean) => kids[Math.max(0, kids.findIndex((_, i) => !f(i)))];
      const foto = (i: number) => !!kids[i].photoUrl, end = (i: number) => !!vans[i].places?.home && !!vans[i].places?.school, van = (i: number) => !!vans[i].van, pul = (i: number) => bands[i].active;
      if (!off) setItens([
        { t: 'Foto da criança', ok: todos(foto), href: kids.length ? `/criancas/${falta(foto).id}` : '/criancas?nova=1', porque: 'O motorista reconhece seu filho na hora de subir na van.' }, { t: 'Casa e escola', ok: todos(end), href: '/enderecos', porque: 'O mapa mostra o caminho e quanto falta para chegar.' }, { t: 'Transporte conectado', ok: todos(van), href: '/trajeto', porque: 'Digite o código do motorista e veja a van no mapa.' },
        { t: 'Pulseira ativada', ok: todos(pul), href: '/pulseira', porque: 'É ela que avisa quando seu filho sobe e desce da van.' }, { t: 'Notificações ligadas', ok: av === 'on', href: '/configuracoes/notificacoes', porque: 'Você sabe do embarque mesmo com o app fechado.' }]);
    })().catch(() => undefined);
    return () => { off = true; };
  }, [data, ativa]);
  return itens;
}
/** O que falta para o embarque avisar de verdade. Some quando está tudo feito. */
function TudoPronto() {
  const itens = usePronto(), [aberto, setAberto] = useState(false);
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
    <div className="flex items-center justify-between gap-5"><Link href="/configuracoes/inicio" className="min-w-0 active:opacity-60" data-testid="abrir-minha-conta"><h1 className="break-words text-[34px] font-bold leading-[1.04] tracking-[-.045em]">{me.name}</h1><p className="mt-2 truncate text-[15.5px] text-foreground/70">{me.email}</p><span className="pil mt-3">Minha conta<ChevronRight size={17} /></span></Link><FotoGrande src={me.photoUrl} nome={me.name} tamanho={98} rotulo="Trocar sua foto" test="input-account-photo" enviar={async objectPath => { await api('/auth/profile/photo', { method: 'POST', body: JSON.stringify({ objectPath }) }); await qc.invalidateQueries({ queryKey: getGetCurrentUserQueryKey() }); }} /></div>
    <div className="mt-7 grid grid-cols-2 gap-3 md:grid-cols-4"><Bloco nome="ajuda" href="/ajuda" label="Ajuda" />{!cuidador && <Bloco nome="plano" href="/plano" label="Plano" />}<Bloco nome="avisos" href="/configuracoes/notificacoes" label="Notificações" /><Bloco nome="seguranca" href="/configuracoes/seguranca" label="Segurança" /></div>
    {!cuidador && <div className="mt-4 space-y-4"><TudoPronto /><Banners quais={['indique', 'pessoas']} /></div>}
    <div className="mt-6"><Linha icon={UserRound} href="/configuracoes/inicio" t="Minha conta" s="Dados, segurança e privacidade" />{!cuidador && <><Linha icon={UsersRound} href="/pessoas" t="Pessoas" s="Quem mais acompanha" /><Linha icon={House} href="/enderecos" t="Locais salvos" s="Casa, escola e outros lugares" /></>}<Linha icon={ScrollText} href="/termos" t="Termos de uso" /><Linha icon={ShieldCheck} href="/privacidade" t="Privacidade" />
      <button className="lin" onClick={() => void sair(qc, go)} data-testid="button-account-logout"><LogOut />Sair da conta</button></div>
  </div>;
}

type Fim = { ok: boolean; text: string } | null;
const Resultado = ({ v }: { v: Fim }) => v && <p className={`mt-4 text-[15.5px] font-semibold ${v.ok ? 'text-[#0a7568] dark:text-[#6fe0d1]' : 'text-destructive'}`} role={v.ok ? 'status' : 'alert'}>{v.text}</p>;

const ABAS = [['inicio', 'Início'], ['dados', 'Dados pessoais'], ['seguranca', 'Segurança'], ['privacidade', 'Privacidade e dados']] as const;
type Aba = (typeof ABAS)[number][0];
/** Minha conta em quatro abas. Notificações e excluir abrem em tela própria. */
export function ContaParte() {
  const { parte } = useParams<{ parte: string }>(), voltar = useVoltar(), [, go] = useLocation(), aba = ABAS.find(a => a[0] === parte)?.[0];
  const { data } = useGetCurrentUser({ query: { queryKey: getGetCurrentUserQueryKey(), retry: false } }), me = data as User | undefined;
  useEffect(() => { window.scrollTo(0, 0); }, [parte]);
  if (!aba) return <div className="max-w-xl" key={parte}>{parte === 'excluir' ? <Excluir /> : <Notificacoes />}</div>;
  const ir = (a: Aba) => { tocar('toque'); go(`/configuracoes/${a}`, { replace: true }); };
  return <div className="max-w-2xl" data-testid="minha-conta"><TopoTela titulo="Minha conta" onFechar={voltar}><div className="tt-abas" role="tablist">{ABAS.map(([k, t]) => <button key={k} role="tab" aria-selected={aba === k} onClick={() => ir(k)} data-testid={`mc-${k}`}>{t}</button>)}</div></TopoTela>
    {me && <div className="pg pt-6" key={aba} style={{ ['--dx' as string]: '0px' }}>{aba === 'inicio' ? <Inicio me={me} ir={ir} /> : aba === 'dados' ? <Dados me={me} /> : aba === 'seguranca' ? <Seguranca me={me} /> : <Privacidade cuidador={me.role === 'caregiver'} />}</div>}</div>;
}
const useMinhaFoto = () => { const qc = useQueryClient(); return async (objectPath: string) => { await api('/auth/profile/photo', { method: 'POST', body: JSON.stringify({ objectPath }) }); await qc.invalidateQueries({ queryKey: getGetCurrentUserQueryKey() }); }; };

function Inicio({ me, ir }: { me: User; ir: (a: Aba) => void }) {
  const enviar = useMinhaFoto(), passos = usePronto(), cuidador = me.role === 'caregiver', falta = cuidador ? undefined : passos?.find(p => !p.ok);
  return <><div className="flex flex-col items-center text-center"><FotoGrande src={me.photoUrl} nome={me.name} tamanho={104} rotulo="Trocar sua foto" test="mc-foto" enviar={enviar} /><h1 className="mt-3.5 text-[28px] font-bold leading-tight tracking-[-.04em]">{me.name}</h1><p className="mt-0.5 break-all text-[16px] text-foreground/75">{me.email}</p>{(me.relationship || cuidador) && <span className="mt-2.5 rounded-[9px] bg-foreground/[.07] px-3 py-1.5 text-[14.5px] font-semibold">{cuidador ? 'Acompanha a criança' : me.relationship}</span>}</div>
    <div className="mc-3 mt-8"><button onClick={() => ir('dados')}><UserRound />Dados pessoais</button><button onClick={() => ir('seguranca')}><ShieldCheck />Segurança</button><button onClick={() => ir('privacidade')}><LockKeyhole />Privacidade e dados</button></div>
    {falta && <section className="mt-9" data-testid="mc-sugestao"><h2 className="mc-h mb-3.5 !text-[20px]">Sugestões</h2><div className="mc-c flex gap-4"><div className="min-w-0 flex-1"><p className="mc-h !text-[22px]">{SUGESTAO[falta.t] ?? falta.t}</p><p className="mt-2 text-[16px] leading-relaxed text-foreground/80">{falta.porque}</p><Link href={falta.href} className="pil mt-4">Fazer agora</Link></div><span className="h-[72px] w-[72px] shrink-0 [&_img]:h-full [&_img]:w-full [&_img]:object-contain"><Obj nome={OBJETO[falta.t] ?? 'avisos'} /></span></div></section>}</>;
}
const SUGESTAO: Record<string, string> = { 'Foto da criança': 'Coloque a foto do seu filho', 'Casa e escola': 'Coloque a casa e a escola', 'Transporte conectado': 'Conecte a van', 'Pulseira ativada': 'Ative a pulseira', 'Notificações ligadas': 'Ligue as notificações' };
const OBJETO: Record<string, Objeto> = { 'Foto da criança': 'criancas', 'Casa e escola': 'enderecos', 'Transporte conectado': 'embarque', 'Pulseira ativada': 'pulseira', 'Notificações ligadas': 'avisos' };

type Campo = 'name' | 'relationship' | 'phone' | 'email';
const CAMPOS: Record<Campo, string> = { name: 'Nome', relationship: 'Você é', phone: 'Celular', email: 'E-mail' };
const fone = (p: string) => { const d = p.replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, ''); return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : d.length === 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : p; };
function Dados({ me }: { me: User }) {
  const enviar = useMinhaFoto(), [campo, setCampo] = useState<Campo | null>(null);
  const valor: Record<Campo, string> = { name: me.name, relationship: me.relationship || 'Escolha o seu vínculo', phone: me.phone ? fone(me.phone) : 'Adicione o seu celular', email: me.email };
  return <><h1 className="mc-h !text-[30px]">Dados pessoais</h1><div className="my-6"><FotoGrande src={me.photoUrl} nome={me.name} tamanho={104} rotulo="Trocar sua foto" test="dados-foto" enviar={enviar} /></div>
    <div>{(Object.keys(CAMPOS) as Campo[]).filter(c => c !== 'relationship' || me.role !== 'caregiver').map(c => <button key={c} className="lin !py-[17px]" onClick={() => setCampo(c)} data-testid={`dado-${c}`}><span className="min-w-0"><b className="block text-[17px] font-semibold">{CAMPOS[c]}</b><small className="!text-[16px] break-words">{valor[c]}</small></span><ChevronRight size={20} className="ir" /></button>)}</div>
    {campo && <EditaCampo campo={campo} atual={campo === 'phone' ? me.phone : campo === 'relationship' ? me.relationship ?? '' : me[campo]} onClose={() => setCampo(null)} />}</>;
}
function EditaCampo({ campo, atual, onClose }: { campo: Campo; atual: string; onClose: () => void }) {
  const qc = useQueryClient(), [v, setV] = useState(atual), [busy, setBusy] = useState(false), [erro, setErro] = useState('');
  return <Folha titulo={CAMPOS[campo]} onClose={onClose} test="folha-dado">{fechar => <form onSubmit={async e => { e.preventDefault(); setBusy(true); setErro(''); try { await api('/auth/profile', { method: 'PATCH', body: JSON.stringify({ [campo]: v }) }); await qc.invalidateQueries({ queryKey: getGetCurrentUserQueryKey() }); tocar('sucesso'); fechar(); } catch (err) { setErro((err as Error).message); setBusy(false); } }}>
    {campo === 'relationship' ? <div className="fol-op !pb-3" role="radiogroup" aria-label="Você é">{VINCULOS.map(o => <button key={o} type="button" role="radio" aria-checked={v === o} onClick={() => setV(o)}>{o}</button>)}</div>
      : <input className="campo" value={v} onChange={e => setV(e.target.value)} aria-label={CAMPOS[campo]} type={campo === 'email' ? 'email' : 'text'} inputMode={campo === 'phone' ? 'tel' : campo === 'email' ? 'email' : undefined} autoComplete={campo === 'phone' ? 'tel' : campo} maxLength={campo === 'email' ? 160 : 80} data-testid="dado-campo" />}
    {campo === 'email' && <p className="mt-3 text-[15px] text-foreground/75">É com ele que você entra no app.</p>}
    {erro && <p className="mt-3 text-[15px] font-semibold text-destructive" role="alert">{erro}</p>}
    <button className="fol-b mt-5" disabled={busy || !v.trim() || v === atual} data-testid="dado-salvar">{busy ? 'Salvando…' : 'Salvar'}</button></form>}</Folha>;
}

type Aparelho = { id: string; nome: string; onde: string; tipo: 'celular' | 'tablet' | 'computador'; atual: boolean; visto: string | null; entrou: string | null };
type Contas = Record<'google' | 'apple', { ativo: boolean; ligado: boolean }>;
const ICONE = { celular: Smartphone, tablet: Tablet, computador: Monitor };
const QUANDO = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const usado = (v: string | null) => (v ? `Usado em ${QUANDO.format(new Date(v)).replace('.', '')}` : 'Sem registro do último uso');
const SOCIAL: Record<string, Fim> = { ligado: { ok: true, text: 'Pronto. Agora você também entra por aqui.' }, outra: { ok: false, text: 'Essa conta já está ligada a outro cadastro do ELO.' }, cancelado: { ok: false, text: 'Você cancelou. Tente de novo quando quiser.' }, erro: { ok: false, text: 'Não deu para confirmar agora. Tente de novo.' }, breve: { ok: false, text: 'Essa entrada ainda não está ligada no ELO.' } };
function Seguranca({ me }: { me: User }) {
  const qc = useQueryClient(), busca = useSearch(), [todos, setTodos] = useState(false), [folha, setFolha] = useState<'senha' | 'todos' | Aparelho | null>(null), [fim, setFim] = useState<Fim>(() => SOCIAL[new URLSearchParams(busca).get('social') ?? ''] ?? null);
  const { data: lista } = useQuery({ queryKey: ['aparelhos'], queryFn: () => api<Aparelho[]>('/auth/aparelhos') }), { data: contas } = useQuery({ queryKey: ['contas'], queryFn: () => api<Contas>('/auth/social/contas') });
  const tem = me.hasPassword !== false, atual = lista?.find(a => a.atual), outros = lista?.filter(a => !a.atual) ?? [], cuidador = me.role === 'caregiver';
  const sair = async (id?: string) => { const r = await api<{ saiu: number }>('/auth/aparelhos/sair', { method: 'POST', body: JSON.stringify(id ? { id } : {}) }); await qc.invalidateQueries({ queryKey: ['aparelhos'] }); setFim({ ok: true, text: r.saiu === 1 ? '1 aparelho saiu da conta.' : `${r.saiu} aparelhos saíram da conta.` }); };
  const desligar = async (p: 'google' | 'apple') => { setFim(null); try { await api(`/auth/social/contas/${p}`, { method: 'DELETE' }); await qc.invalidateQueries({ queryKey: ['contas'] }); } catch (e) { setFim({ ok: false, text: (e as Error).message }); } };
  const social = (p: 'google' | 'apple', nome: string, marca: React.ReactNode) => { const c = contas?.[p]; return <div className="flex min-h-[72px] items-center gap-4 border-b border-foreground/10 py-3" data-testid={`conta-social-${p}`}>{marca}<b className="flex-1 text-[17px] font-semibold">{nome}</b>{!c ? null : c.ligado ? <button className="pil" onClick={() => void desligar(p)}>Desconectar</button> : c.ativo ? <a className="pil" href={`/api/auth/social/${p}/start?ligar=1`}>Conectar</a> : <span className="text-[15px] text-foreground/65">Em breve</span>}</div>; };
  return <><h1 className="mc-h !text-[30px]">Segurança</h1><Resultado v={fim} />
    <h2 className="mc-h mb-1 mt-6">Entrar no ELO</h2><button className="lin !py-[17px]" onClick={() => setFolha('senha')} data-testid="abrir-senha"><span><b className="block text-[17px] font-semibold">{tem ? 'Senha' : 'Criar uma senha'}</b><small className="!text-[15.5px]">{tem ? 'Trocar a senha da conta' : 'Hoje você entra pelo Google ou pela Apple. Com a senha, entra também pelo e-mail.'}</small></span><ChevronRight size={20} className="ir" /></button>
    <h2 className="mc-h mb-1 mt-8">Contas conectadas</h2><p className="text-[15.5px] text-foreground/75">Entre com um toque, sem digitar a senha.</p>{social('apple', 'Apple', <MarcaApple />)}{social('google', 'Google', <MarcaGoogle />)}
    <h2 className="mc-h mt-9">Onde sua conta está aberta</h2><p className="mb-4 mt-1 text-[15.5px] leading-relaxed text-foreground/75">Se não reconhece algum aparelho, tire ele daqui e troque a senha.</p>
    {atual && <div className="mc-c flex items-start gap-4" data-testid="aparelho-atual"><IconeAp a={atual} /><span><b className="block text-[17px] font-semibold">{atual.nome}</b><span className="block text-[16px] font-semibold text-[#0a7568] dark:text-[#6fe0d1]">Este aparelho</span>{atual.onde && <span className="block text-[15.5px] text-foreground/75">{atual.onde}</span>}</span></div>}
    {outros.slice(0, todos ? 99 : 4).map(a => <button key={a.id} className="lin !py-[17px] !px-[18px]" onClick={() => setFolha(a)} data-testid="aparelho-outro"><IconeAp a={a} /><span className="min-w-0"><b className="block text-[17px] font-semibold">{a.nome}</b><small className="!text-[15px]">{[a.onde, usado(a.visto)].filter(Boolean).join(' • ')}</small></span><ChevronRight size={20} className="ir" /></button>)}
    {outros.length > 4 && !todos && <button className="lin !px-[18px] !py-[17px] font-semibold" onClick={() => setTodos(true)}>Ver mais {outros.length - 4}</button>}
    {outros.length > 0 && <button className="lin !px-[18px] !py-[17px]" onClick={() => setFolha('todos')} data-testid="sair-todos"><LogOut /><span><b className="block text-[17px] font-semibold">Sair em todos os aparelhos</b><small className="!text-[15px]">Todos, menos este</small></span></button>}
    {!cuidador && <><h2 className="mc-h mb-1 mt-9">Pulseira e acessos</h2><Linha icon={ScanLine} href="/pulseira" t="Perdi a pulseira" s="Bloqueie a antiga na hora" /><Linha icon={UsersRound} href="/pessoas" t="Quem tem acesso" s="Veja e remova pessoas" /></>}
    {folha === 'senha' && <TrocaSenha tem={tem} onFeito={() => { setFim({ ok: true, text: 'Senha salva.' }); void qc.invalidateQueries({ queryKey: getGetCurrentUserQueryKey() }); }} onClose={() => setFolha(null)} />}
    {folha && folha !== 'senha' && <SairDe alvo={folha} sair={sair} onClose={() => setFolha(null)} />}</>;
}
const IconeAp = ({ a }: { a: Aparelho }) => { const I = ICONE[a.tipo]; return <I size={24} strokeWidth={1.8} className="shrink-0" />; };
function SairDe({ alvo, sair, onClose }: { alvo: 'todos' | Aparelho; sair: (id?: string) => Promise<void>; onClose: () => void }) {
  const [busy, setBusy] = useState(false), [erro, setErro] = useState(''), um = alvo === 'todos' ? null : alvo;
  return <Folha titulo={um ? um.nome : 'Sair dos outros?'} onClose={onClose} test="folha-sair">{fechar => <><p className="pb-5 text-[16.5px] leading-relaxed text-foreground/80">{um ? <>{um.onde && <>{um.onde}<br /></>}{usado(um.visto)}{um.entrou && <><br />Entrou em {QUANDO.format(new Date(um.entrou)).replace('.', '')}</>}</> : 'Os outros aparelhos vão precisar do e-mail e da senha para entrar de novo. Este continua aberto.'}</p>{erro && <p className="mb-3 text-[15px] font-semibold text-destructive" role="alert">{erro}</p>}
    <button className="fol-b perigo" disabled={busy} onClick={async () => { setBusy(true); try { await sair(um?.id); fechar(); } catch (e) { setErro((e as Error).message); setBusy(false); } }} data-testid="sair-confirmar">{um ? 'Sair deste aparelho' : 'Sair em todos'}</button></>}</Folha>;
}
function TrocaSenha({ tem, onFeito, onClose }: { tem: boolean; onFeito: () => void; onClose: () => void }) {
  const [pw, setPw] = useState({ current: '', next: '' }), [busy, setBusy] = useState(false), [erro, setErro] = useState('');
  return <Folha titulo={tem ? 'Trocar a senha' : 'Criar uma senha'} onClose={onClose} test="folha-senha">{fechar => <form className="space-y-4" onSubmit={async e => { e.preventDefault(); setBusy(true); setErro(''); try { await api('/auth/password', { method: 'POST', body: JSON.stringify(pw) }); tocar('sucesso'); onFeito(); fechar(); } catch (err) { setErro((err as Error).message); setBusy(false); } }}>
    {tem && <Field label="Senha atual" type="password" value={pw.current} onChange={e => setPw({ ...pw, current: e.target.value })} autoComplete="current-password" data-testid="input-password-current" />}<Field label="Nova senha" type="password" value={pw.next} onChange={e => setPw({ ...pw, next: e.target.value })} autoComplete="new-password" placeholder="6 caracteres ou mais" data-testid="input-password-next" />
    {erro && <p className="text-[15px] font-semibold text-destructive" role="alert">{erro}</p>}<button className="fol-b" disabled={busy || (tem && !pw.current) || pw.next.length < 6} data-testid="button-change-password">{busy ? 'Salvando…' : 'Salvar senha'}</button></form>}</Folha>;
}

function Privacidade({ cuidador }: { cuidador: boolean }) {
  const l = (href: string, t: string, s: string, test?: string) => <Link href={href} className="lin !py-[17px]" data-testid={test}><span><b className="block text-[17px] font-semibold">{t}</b><small className="!text-[15.5px]">{s}</small></span><ChevronRight size={20} className="ir" /></Link>;
  return <><h1 className="mc-h !text-[30px]">Privacidade e dados</h1><h2 className="mc-h mb-1 mt-6">Privacidade</h2>{l('/privacidade', 'Como cuidamos dos seus dados', 'O que guardamos, para que serve e por quanto tempo.')}{l('/configuracoes/notificacoes', 'Notificações', 'Escolha quais avisos você recebe.')}{l('/termos', 'Termos de uso', 'As regras do ELO.')}
    {!cuidador && <><h2 className="mc-h mb-1 mt-8">Quem vê os dados do seu filho</h2>{l('/pessoas', 'Pessoas da família', 'Quem acompanha junto com você.')}{l('/documentos', 'Documentos', 'O que o motorista e a escola podem abrir.')}</>}
    <h2 className="mc-h mb-1 mt-8">Sua conta</h2><Link href="/configuracoes/excluir" className="lin !py-[17px] !text-[#c4243b] dark:!text-[#ff8b8b]" data-testid="button-open-delete"><span><b className="block text-[17px] font-semibold">Excluir conta</b><small className="!text-[15.5px]">Apaga seus dados. Não dá para desfazer.</small></span><ChevronRight size={20} className="ir" /></Link></>;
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

function Excluir() {
  const qc = useQueryClient(), [, go] = useLocation(), [tem, setTem] = useState(true), [v, setV] = useState(''), [busy, setBusy] = useState(false), [fim, setFim] = useState<Fim>(null);
  useEffect(() => { api<User>('/auth/me').then(u => setTem(u.hasPassword !== false)).catch(() => undefined); }, []);
  const apagar = async (e: React.FormEvent) => { e.preventDefault(); setBusy(true); setFim(null); try { await api('/auth/account', { method: 'DELETE', body: JSON.stringify({ password: v }) }); go('/login'); qc.clear(); } catch (err) { setFim({ ok: false, text: (err as Error).message }); setBusy(false); } };
  return <><PageHeader title="Excluir conta" /><p className="text-[16.5px] leading-relaxed text-foreground/80">Se você é o titular, saem junto as crianças, o histórico, os documentos e as pessoas da família. Não dá para desfazer. A assinatura não é cancelada sozinha: cancele antes pelo e-mail da compra.</p><form className="mt-6 space-y-4" onSubmit={apagar}><Field label={tem ? 'Confirme com sua senha' : 'Digite EXCLUIR para confirmar'} type={tem ? 'password' : 'text'} value={v} onChange={e => setV(e.target.value)} autoComplete={tem ? 'current-password' : 'off'} data-testid="input-delete-password" /><Button variant="danger" type="submit" className="w-full !rounded-[16px] !py-4 !text-[17px]" disabled={!v || busy} data-testid="button-delete-account">{busy ? 'Excluindo…' : 'Excluir minha conta'}</Button></form><Resultado v={fim} /></>;
}
