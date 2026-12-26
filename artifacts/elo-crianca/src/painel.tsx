import { Recado } from '@/recado';
import { cadastraAparelho, esqueceAparelho, ouveApp } from '@/app-loja';
import { EnviarConvite } from '@/convite-envio';
import { useCallback, useEffect, useState } from 'react';
import { useLocation, useParams } from 'wouter';
import { BarChart3, Bus, ChevronRight, ClipboardList, GraduationCap, Map as MapIcon, Nfc, QrCode, Route as RotaIcone, Settings, Wallet, X } from 'lucide-react';
import QRCode from 'qrcode';
import { Button, Field, Logo } from '@/components/elo-ui';
import { Erro, Quadro } from '@/entrar';
import { FichaBody, fmtPhone, telHref, type Ficha } from '@/ficha';
import { LerPulseira } from '@/ler-pulseira';
import './motorista.css';
import { EscolheVeiculo, type Veiculo } from '@/veiculo';
import { tocar } from '@/som';
import { Forgot } from '@/senha';
import { Frota, TrocaVan } from '@/frota-trajetos';
import { BuscaEndereco } from '@/endereco';
import type { Garagem } from '@/garagem';
import { CadastroReceber, CartaoConta, useConta } from '@/receber';
import { Cores } from '@/veiculo-conta';
import { Carteira, type Due, type Statement } from '@/carteira';
import { Desempenho } from '@/desempenho';
import { FleetMap, type FleetVan } from '@/frota-mapa';
import { bahiaToday, Face } from '@/trajeto';
import { call, CopyButton, Drawer, Empty, Head, HttpError, money, PanelFrame, STATUS, useLive, type Tab } from '@/painel-ui';
import { Carregando } from '@/casca';

/** Painel da escola e da empresa de transporte. O mesmo endereço funciona no computador e no celular. */
type Org = { id: number; kind: 'escola' | 'empresa'; code: string; name: string; contactName: string; email: string; phone: string; city: string; pixKey: string | null; isDemo: boolean; place?: Place | null };
type Place = { lat: number; lng: number; label: string | null };
type VanRow = FleetVan & { code: string; driverPhone: string | null; model: string | null; speed: number | null; children: number; arrivedAt?: string | null; arrivedLabel?: string | null; naGaragem?: boolean; saiuAs?: string | null };
/** Chegada marcada pelo GPS do motorista. */
const arrival = (v: VanRow, school: boolean) => (v.arrivedAt ? `Chegou${school ? '' : ` em ${v.arrivedLabel ?? 'escola'}`} às ${v.arrivedAt}` : null);
type KidRow = { id: number; name: string; shortName: string; photoUrl: string | null; vanId: number | null; school: string | null; status: string; last: { type: string; time: string } | null; absent: { period: string; note: string | null } | null; ficha: Ficha | null; documents: { id: number; name: string; url: string }[] };
type Board = { org: Org; date: string; time: string; vans: VanRow[]; children: KidRow[] };

const lastText = (k: KidRow) => (k.absent && k.status === 'falta' ? `${k.absent.period === 'dia' ? 'Dia todo' : k.absent.period === 'ida' ? 'Na ida' : 'Na volta'}${k.absent.note ? ` · ${k.absent.note}` : ''}` : k.last ? `${k.last.type === 'board' ? 'Embarcou' : 'Desembarcou'} às ${k.last.time}` : 'Sem leitura hoje');

export default function PainelPage() {
  const { tab = 'agora' } = useParams<{ tab?: string }>();
  const [org, setOrg] = useState<Org | null | undefined>(undefined);
  const [, go] = useLocation();
  const [semRede, setSemRede] = useState(0);
  // Só "sem sessão" mostra o login. Sinal fraco ou servidor reiniciando: tenta de novo.
  useEffect(() => { let t = 0; call<{ org: Org }>('/painel/eu').then(r => setOrg(r.org)).catch((e: { status?: number }) => { if (e.status === 401) setOrg(null); else t = window.setTimeout(() => setSemRede(n => n + 1), 4000); }); return () => window.clearTimeout(t); }, [semRede]);
  // No app da loja, liga este celular à conta: é daqui que o widget da escola sabe o que mostrar.
  useEffect(() => { if (!org) return; const f = () => void cadastraAparelho('/api/painel/aparelho'); f(); return ouveApp(f); }, [org?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (org === undefined) return <Carregando aviso={semRede ? 'Sem internet. Tentando de novo…' : undefined} />;
  if (!org) return <Gate onIn={o => { setOrg(o); go('/painel'); }} />;
  const out = () => { void esqueceAparelho(); call('/painel/sair', { method: 'POST' }).catch(() => undefined).finally(() => { setOrg(null); go('/painel'); }); };
  return <Panel org={org} setOrg={setOrg} tab={tab} onLogout={out} />;
}

function Gate({ onIn }: { onIn: (o: Org) => void }) {
  const q = new URLSearchParams(window.location.search);
  const [mode, setMode] = useState<'entrar' | 'criar'>(q.get('criar') ? 'criar' : 'entrar');
  const [kind, setKind] = useState<'escola' | 'empresa'>(q.get('criar') === 'escola' ? 'escola' : 'empresa');
  const [f, setF] = useState({ name: '', contactName: '', email: '', phone: '', city: '', password: '', escola: (q.get('escola') ?? '').toUpperCase(), termsAccepted: false });
  const [error, setError] = useState('');
  const [forgot, setForgot] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF(v => ({ ...v, [k]: e.target.value }));
  const send = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError('');
    try { onIn((await call<{ org: Org }>(mode === 'entrar' ? '/painel/login' : '/painel/cadastro', { method: 'POST', body: JSON.stringify(mode === 'entrar' ? { email: f.email, password: f.password } : { ...f, kind }) })).org); }
    catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  };
  const input = (k: 'name' | 'contactName' | 'email' | 'phone' | 'city' | 'password' | 'escola', label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => <Field label={label} value={f[k]} onChange={set(k)} data-testid={`gate-${k}`} {...props} />;
  const titulo = forgot ? 'Senha nova' : mode === 'entrar' ? 'Entre no painel' : 'Crie sua conta';
  return <Quadro selo="Escola" foto="/inicio/foto-escola.webp" frase="A saída, sem correria." titulo={titulo} texto={forgot ? 'Diga o e-mail da conta para criar outra senha.' : mode === 'entrar' ? 'Quem embarcou, quem chegou e onde cada van está.' : 'Leva um minuto. Depois é só conectar os motoristas.'}>
    {forgot ? <div className="mt-7"><Forgot kind="painel" email={f.email} onBack={() => setForgot(false)} /></div> : <>
      <form className="mt-7 space-y-4" onSubmit={send}>
        {mode === 'criar' && <><div className="pn-seg"><button type="button" className={kind === 'escola' ? 'on' : ''} aria-pressed={kind === 'escola'} onClick={() => setKind('escola')} data-testid="gate-escola">Escola</button><button type="button" className={kind === 'empresa' ? 'on' : ''} aria-pressed={kind === 'empresa'} onClick={() => setKind('empresa')} data-testid="gate-empresa">Transporte</button></div>
          {input('name', kind === 'escola' ? 'Nome da escola' : 'Nome da empresa ou do transporte', { required: true })}{input('contactName', 'Seu nome e sobrenome', { required: true, autoComplete: 'name' })}
          <div className="grid grid-cols-2 gap-3">{input('phone', 'Celular', { type: 'tel', inputMode: 'tel', placeholder: '(71) 90000-0000', required: true, autoComplete: 'tel' })}{input('city', 'Cidade', { autoComplete: 'address-level2' })}</div></>}
        {input('email', 'E-mail', { type: 'email', required: true, autoComplete: 'username', placeholder: 'voce@exemplo.com' })}
        {input('password', 'Senha', { type: 'password', required: true, minLength: mode === 'criar' ? 8 : undefined, placeholder: mode === 'criar' ? '8 caracteres ou mais' : 'Sua senha', autoComplete: mode === 'criar' ? 'new-password' : 'current-password' })}
        {mode === 'criar' && kind === 'empresa' && input('escola', 'Código da escola que indicou (opcional)', { maxLength: 6 })}
        {mode === 'criar' && <label className="flex items-start gap-3 pt-1 text-[15px] leading-relaxed text-foreground/80"><input type="checkbox" className="mt-0.5 h-[21px] w-[21px] shrink-0 accent-[#ee3a6b]" checked={f.termsAccepted} onChange={e => setF(v => ({ ...v, termsAccepted: e.target.checked }))} data-testid="gate-terms" /><span>Li e aceito os <a href="/termos" target="_blank" className="font-semibold text-foreground underline underline-offset-4">termos de uso</a> e a <a href="/privacidade" target="_blank" className="font-semibold text-foreground underline underline-offset-4">política de privacidade</a>.</span></label>}
        {error && <Erro test="gate-erro">{error}</Erro>}
        <Button className="w-full !rounded-[14px] !bg-[#d91f55] !py-4 !text-[17px] !text-white" type="submit" disabled={busy} data-testid="gate-submit">{busy ? 'Aguarde…' : mode === 'entrar' ? 'Entrar' : 'Criar conta'}</Button>
        {mode === 'entrar' && <button type="button" className="w-full py-1.5 text-[15.5px] font-semibold" onClick={() => setForgot(true)} data-testid="gate-forgot">Esqueci minha senha</button>}
      </form>
      <p className="mt-8 text-center text-[15.5px] text-foreground/75">{mode === 'entrar' ? 'Ainda não tem conta? ' : 'Já tem conta? '}<button className="font-semibold text-foreground underline underline-offset-4" onClick={() => { setMode(mode === 'entrar' ? 'criar' : 'entrar'); setError(''); }} data-testid="gate-switch">{mode === 'entrar' ? 'Criar conta' : 'Entrar'}</button></p></>}
  </Quadro>;
}

function Panel({ org, setOrg, tab, onLogout }: { org: Org; setOrg: (o: Org | null) => void; tab: string; onLogout: () => void }) {
  const school = org.kind === 'escola';
  // A empresa de transporte usa a cor do app do motorista; a escola, a dela.
  useEffect(() => { document.documentElement.dataset.app = school ? 'escola' : 'motorista'; }, [school]);
  const { data, offline, reload } = useLive(() => call<Board>('/painel/resumo'), 6000, () => setOrg(null), (d, p) => ({ ...d, vans: d.vans.map(v => v.id === p.id ? { ...v, live: true, lat: p.lat, lng: p.lng, heading: p.heading } : v) }));
  const [kid, setKid] = useState<number | null>(null);
  const tabs: Tab[] = [{ id: 'agora', label: 'Ao vivo', icon: MapIcon }, { id: 'resumo', label: 'Resumo', icon: BarChart3 }, { id: 'alunos', label: 'Alunos', icon: GraduationCap }, ...(school ? [] : [{ id: 'trajetos', label: 'Trajetos', icon: RotaIcone }]), { id: 'veiculos', label: 'Veículos', icon: Bus }, { id: 'historico', label: 'Histórico', icon: ClipboardList }, { id: 'carteira', label: 'Carteira', icon: Wallet }, { id: 'conta', label: 'Conta', icon: Settings }];
  const open = data?.children.find(k => k.id === kid);
  return <PanelFrame base="/painel" tabs={tabs} tab={tab} title={org.name} name={org.name} detail={org.isDemo ? 'Demonstração' : school ? 'Escola' : 'Empresa de transporte'} marca={school ? 'Escola' : 'Empresa'} onLogout={onLogout}><Recado url="/painel/recados" />
    {offline && <p className="mb-4 rounded-2xl bg-[#fff4dc] px-4 py-3 text-[14.5px] font-semibold text-[#7a4b00]" role="status">Sem conexão. Mostrando a última atualização.</p>}
    {!data ? <div className="skeleton h-[60dvh] rounded-[22px]" /> : tab === 'alunos' ? <Students data={data} onOpen={setKid} /> : tab === 'trajetos' && !school ? <Frota data={data} /> : tab === 'veiculos' ? <Vehicles data={data} reload={reload} /> : tab === 'historico' ? <History /> : tab === 'resumo' ? <Desempenho who={org.kind} load={d => call(`/painel/analise?dias=${d}`)} /> : tab === 'carteira' || tab === 'ganhos' ? <Earnings org={org} /> : tab === 'conta' ? <Account org={org} setOrg={setOrg} /> : <Now data={data} onOpen={setKid} />}
    {open && data && <Drawer label={open.name} onClose={() => setKid(null)}>
      <div className="mb-5 flex items-center gap-3.5"><Face kid={open} size={60} /><div className="min-w-0 flex-1"><h2 className="text-[22px] font-bold leading-tight">{open.name}</h2><span className={`pn-st mt-1.5 inline-block ${open.status}`}>{STATUS[open.status]}</span></div><button onClick={() => setKid(null)} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-muted" aria-label="Fechar"><X size={18} /></button></div>
      <dl className="mb-4 grid gap-2.5 text-[15px]">{[['Hoje', lastText(open)], ['Veículo', (() => { const v = data.vans.find(x => x.id === open.vanId); return v ? `${v.driverName}${v.plate ? ` · ${v.plate}` : ''}` : 'Sem transporte conectado'; })()], ...(open.school ? [['Escola', open.school]] : [])].map(([k, v]) => <div key={k} className="flex justify-between gap-4 border-b border-border pb-2.5"><dt className="text-muted-foreground">{k}</dt><dd className="text-right font-semibold">{v}</dd></div>)}</dl>
      {!school && data.vans.length > 1 && <TrocaVan kid={open} vans={data.vans} onMudou={reload} />}
      <FichaBody ficha={open.ficha} docs={open.documents} />
    </Drawer>}
  </PanelFrame>;
}

function KidLine({ k, van, onOpen }: { k: KidRow; van?: VanRow; onOpen: (id: number) => void }) {
  return <button className="pn-row" onClick={() => onOpen(k.id)} data-testid={`kid-${k.id}`}><Face kid={k} size={40} /><span className="tx"><b>{k.name}</b><small>{lastText(k)}{van ? ` · ${van.driverName}` : ''}</small>{k.ficha?.allergies && <small className="al">Alergia: {k.ficha.allergies}</small>}</span><span className={`pn-st ${k.status}`}>{STATUS[k.status]}</span></button>;
}

type Saida = { id: number; name: string; time: string; photoUrl: string | null; repeated: boolean };
/** Porta da escola: lê a pulseira de quem está saindo e a família recebe o aviso na hora. */
function SaidaEscola() {
  const [aberto, setAberto] = useState(false);
  const [saiu, setSaiu] = useState<Saida | null>(null);
  const [erro, setErro] = useState('');
  const ler = useCallback(async (code: string) => {
    setErro('');
    try { const r = await call<Saida>('/painel/saida', { method: 'POST', body: JSON.stringify({ code }) }); tocar('leitura_ok'); setSaiu(r); }
    catch (e) { tocar('leitura_erro'); setSaiu(null); setErro((e as Error).message); }
  }, []);
  if (!aberto) return <button className="pn-saida" onClick={() => setAberto(true)} data-testid="abrir-saida"><QrCode size={24} /><span className="min-w-0 flex-1 text-left"><b className="block">Registrar saída</b><small>Leia a pulseira na porta e a família é avisada</small></span><ChevronRight size={20} /></button>;
  return <section className="pn-card mb-4 max-w-md" data-testid="saida-escola"><div className="mb-3 flex items-center justify-between"><h2 className="text-[19px] font-bold">Saída da escola</h2><button className="text-[14.5px] font-semibold text-muted-foreground" onClick={() => { setAberto(false); setSaiu(null); setErro(''); }}>Fechar</button></div>
    <LerPulseira onCode={ler} />
    {saiu && <div className="mt-3 flex items-center gap-3" role="status" data-testid="saida-ok"><Face kid={{ id: saiu.id, name: saiu.name, photoUrl: saiu.photoUrl }} size={52} /><p><b className="block text-[17px]">{saiu.name} saiu às {saiu.time}</b><small className="text-[14px] text-muted-foreground">{saiu.repeated ? 'Saída já registrada' : 'A família já foi avisada'}</small></p></div>}
    {erro && <p className="mt-3 text-[14.5px] font-semibold text-destructive" role="alert">{erro}</p>}
  </section>;
}

/** Ponto do portão: liga um aparelho que fica parado e só lê pulseiras. */
function PontoPortao() {
  const [aberto, setAberto] = useState(false);
  const [p, setP] = useState<{ url: string; entrada: boolean } | null>(null); const [img, setImg] = useState(''); const [erro, setErro] = useState('');
  const pede = (corpo: { nova?: boolean; entrada?: boolean } = {}) => { setErro(''); return call<{ url: string; entrada: boolean }>('/painel/ponto', { method: 'POST', body: JSON.stringify(corpo) }).then(async r => { setImg(await QRCode.toDataURL(r.url, { margin: 1, width: 560, color: { dark: '#0b1f1e', light: '#ffffff' } })); setP(r); }).catch(e => setErro((e as Error).message)); };
  return <><button className="pn-saida portao" onClick={() => { setAberto(true); void pede(); }} data-testid="abrir-ponto"><Nfc size={24} /><span className="min-w-0 flex-1 text-left"><b className="block">Ponto do portão</b><small>Um aparelho parado: a criança encosta e passa</small></span><ChevronRight size={20} /></button>
    {aberto && <Drawer label="Ponto do portão" onClose={() => setAberto(false)}><h2 className="text-[22px] font-bold">Ponto do portão</h2><p className="mt-1.5 text-[15px] text-muted-foreground">Aponte a câmera do aparelho que vai ficar no portão. Ele abre direto, sem senha, e só lê pulseiras.</p>
      {img && p ? <img src={img} alt="QR Code do ponto do portão" className="mx-auto my-5 w-full max-w-[260px] rounded-2xl bg-white p-3" data-testid="ponto-qr" data-url={p.url} /> : <div className="skeleton mx-auto my-5 aspect-square w-full max-w-[260px] rounded-2xl" />}
      {erro && <p className="pn-err" role="alert">{erro}</p>}
      {p && <><div className="leitura mb-4" data-modo={p.entrada ? 'nfc' : 'qr'} role="group" aria-label="O que o ponto registra"><button type="button" aria-pressed={!p.entrada} onClick={() => void pede({ entrada: false })} data-testid="ponto-saida">Só a saída</button><button type="button" aria-pressed={p.entrada} onClick={() => void pede({ entrada: true })} data-testid="ponto-entrada">Entrada e saída</button></div>
        <div className="grid gap-2"><a className="pn-btn" href={p.url} target="_blank" rel="noreferrer">Abrir neste aparelho</a><CopyButton text={p.url} label="Copiar o link" /></div>
        <button className="mt-5 text-[14.5px] font-semibold text-muted-foreground underline" onClick={() => { if (confirm('O aparelho que está no portão para de funcionar até ler o QR Code novo. Trocar o acesso?')) void pede({ nova: true }); }}>Trocar o acesso (aparelho perdido)</button></>}
    </Drawer>}</>;
}

function Now({ data, onOpen }: { data: Board; onOpen: (id: number) => void }) {
  const [van, setVan] = useState<number | null>(null);
  const [only, setOnly] = useState<string | null>(null);
  const count = (s: string) => data.children.filter(k => k.status === s).length;
  const live = data.vans.filter(v => v.live).length;
  const list = data.children.filter(k => (van === null || k.vanId === van) && (only === null || k.status === only));
  const picked = data.vans.find(v => v.id === van);
  const nums = ['van', 'escola', 'casa', 'falta', 'aguardando'];
  return <><Head title="Ao vivo" text={`Atualizado às ${data.time}`} />
    {data.org.kind === 'escola' && !data.org.isDemo && <div className="pn-porta"><SaidaEscola /><PontoPortao /></div>}
    <div className="pn-nums"><div><b data-testid="num-live">{live}</b><small>em rota</small></div>{nums.map(s => <button key={s} className={only === s ? 'on' : ''} aria-pressed={only === s} onClick={() => setOnly(only === s ? null : s)} data-testid={`num-${s}`}><b>{count(s)}</b><small>{STATUS[s].toLowerCase()}</small></button>)}</div>
    <div className="pn-live"><div className="pn-mapbox"><FleetMap vans={data.vans} selected={van} onSelect={setVan} />{!live && <p className="pn-empty-map">Nenhum veículo em rota agora</p>}</div>
      <div className="pn-list">
        {van === null && data.vans.filter(v => v.arrivedAt).map(v => <button key={`c${v.id}`} className="pn-row" onClick={() => setVan(v.id)} data-testid={`arrived-${v.id}`}><span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#1fbfa9] text-white"><Bus size={19} /></span><span className="tx"><b>{v.driverName}</b><small>{arrival(v, data.org.kind === 'escola')}</small></span><span className="pn-st escola">Chegou</span></button>)}
        {picked && <div className="pn-row on"><span className="tx"><b>{picked.driverName}</b><small>{[arrival(picked, data.org.kind === 'escola'), picked.plate, picked.model, picked.live && picked.speed != null ? `${Math.round(picked.speed * 3.6)} km/h` : null].filter(Boolean).join(' · ')}</small></span><button className="text-[13.5px] font-semibold text-muted-foreground" onClick={() => setVan(null)}>Ver todos</button></div>}
        {list.map(k => <KidLine key={k.id} k={k} van={van === null ? data.vans.find(v => v.id === k.vanId) : undefined} onOpen={onOpen} />)}
        {!list.length && (data.children.length ? <Empty title="Ninguém aqui agora" text="Toque em outro número para ver os alunos." /> : <Start org={data.org} />)}
      </div></div></>;
}

function Start({ org }: { org: Org }) {
  if (org.kind === 'empresa') return <Empty title="Comece pelo primeiro veículo" text="Cadastre em Veículos, mande o QR Code ao motorista e o código aos pais. As crianças aparecem aqui quando os pais conectarem." />;
  const msg = `Conecte seu filho à ${org.name} no ELO Criança. No app, abra a criança, toque em Escola e digite o código ${org.code}. https://elo.imperioacademyoficial.com`;
  return <Empty title="Conecte os alunos" text="Mande o código para os pais. Cada aluno aparece aqui quando a família conectar."><p className="pn-code">{org.code}</p><div className="mt-4 flex flex-wrap justify-center gap-2"><a className="pn-btn" href={`https://wa.me/?text=${encodeURIComponent(msg)}`} target="_blank" rel="noreferrer">Enviar no WhatsApp</a><CopyButton text={msg} label="Copiar mensagem" /></div></Empty>;
}

function Students({ data, onOpen }: { data: Board; onOpen: (id: number) => void }) {
  const [q, setQ] = useState(''); const [st, setSt] = useState(''); const [van, setVan] = useState('');
  const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const list = data.children.filter(k => (!q || norm(k.name).includes(norm(q))) && (!st || k.status === st) && (!van || String(k.vanId) === van));
  return <><Head title="Alunos" text={`${data.children.length} ${data.children.length === 1 ? 'aluno conectado' : 'alunos conectados'}`} />
    <div className="pn-bar"><input className="pn-in flex-1" placeholder="Buscar pelo nome" aria-label="Buscar aluno" value={q} onChange={e => setQ(e.target.value)} data-testid="search-kid" /><select className="pn-in" value={st} onChange={e => setSt(e.target.value)} aria-label="Situação"><option value="">Todas as situações</option>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select><select className="pn-in" value={van} onChange={e => setVan(e.target.value)} aria-label="Veículo"><option value="">Todos os veículos</option>{data.vans.map(v => <option key={v.id} value={v.id}>{v.driverName}</option>)}</select></div>
    <div className="pn-list">{list.map(k => <KidLine key={k.id} k={k} van={data.vans.find(v => v.id === k.vanId)} onOpen={onOpen} />)}{!list.length && (data.children.length ? <Empty title="Nenhum aluno encontrado" text="Confira o nome ou limpe os filtros." /> : <Start org={data.org} />)}</div></>;
}

function Vehicles({ data, reload }: { data: Board; reload: () => void }) {
  const mine = data.org.kind === 'empresa';
  const [form, setForm] = useState<{ id?: number; driverName: string; driverPhone: string; plate: string; model: string; tipo: Veiculo; cor?: string; link?: string } | null>(null);
  const [access, setAccess] = useState<VanRow | null>(null);
  const [error, setError] = useState('');
  const [salvando, setSalvando] = useState(false), [garagem, setGaragem] = useState<{ v: VanRow; lugar: Garagem } | null>(null);
  const abreGaragem = (v: VanRow) => call<{ garagem: Garagem }>(`/painel/vans/${v.id}/garagem`).then(r => setGaragem({ v, lugar: r.garagem })).catch(e => alert((e as Error).message));
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); if (!form || salvando) return; setError(''); setSalvando(true);
    try { await call(form.id ? `/painel/vans/${form.id}` : '/painel/vans', { method: form.id ? 'PATCH' : 'POST', body: JSON.stringify(form) }); setForm(null); reload(); } catch (err) { setError((err as Error).message); } finally { setSalvando(false); }
  };
  const blank = { driverName: '', driverPhone: '', plate: '', model: '', tipo: 'van' as Veiculo };
  return <><Head title="Veículos" text={mine ? 'Cada motorista entra no celular dele pelo QR Code.' : 'Os transportes que levam os seus alunos.'}>{mine && <button className="pn-btn" onClick={() => { setError(''); setForm(blank); }} data-testid="button-new-van">Cadastrar veículo</button>}</Head>
    <div className="pn-list">{data.vans.map(v => <div key={v.id} className="pn-row flex-wrap" data-testid={`van-${v.id}`}><span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${v.live ? 'bg-[#1fbfa9] text-white' : 'bg-muted text-muted-foreground'}`}><Bus size={20} /></span><span className="tx"><b>{v.driverName}</b><small>{[arrival(v, !mine), v.plate, v.model, `${v.children} ${v.children === 1 ? 'aluno' : 'alunos'}`].filter(Boolean).join(' · ')}</small></span><span className={`pn-st ${v.live ? 'van' : ''}`}>{v.naGaragem ? 'Na garagem' : v.live ? `Em rota · ${v.onboard} a bordo` : 'Parado'}</span>
      <span className="flex gap-2 max-sm:w-full">{v.driverPhone && <a className="pn-btn alt !px-3.5 !py-2 !text-[14px]" href={telHref(v.driverPhone)}>Ligar</a>}{mine && <><button className="pn-btn alt !px-3.5 !py-2 !text-[14px]" onClick={() => { setError(''); setForm({ id: v.id, driverName: v.driverName, driverPhone: v.driverPhone ?? '', plate: v.plate ?? '', model: v.model ?? '', tipo: v.tipo ?? 'van', cor: v.cor ?? undefined }); }}>Editar</button><button className="pn-btn alt !px-3.5 !py-2 !text-[14px]" onClick={() => void abreGaragem(v)} data-testid={`garagem-${v.id}`}>Garagem</button><button className="pn-btn !px-3.5 !py-2 !text-[14px]" onClick={() => setAccess(v)} data-testid={`access-${v.id}`}>QR Code</button></>}</span></div>)}
      {!data.vans.length && <Empty title={mine ? 'Nenhum veículo ainda' : 'Nenhum transporte ainda'} text={mine ? 'Cadastre a van ou o ônibus para gerar o acesso do motorista.' : 'Os veículos aparecem quando os alunos conectados usam um transporte com ELO.'} />}</div>
    {form && <Drawer label="Veículo" onClose={() => setForm(null)}><h2 className="mb-4 text-[22px] font-bold">{form.id ? 'Editar veículo' : 'Cadastrar veículo'}</h2><form className="grid gap-3" onSubmit={save}>
      {([['driverName', 'Nome do motorista', true], ['driverPhone', 'Celular do motorista', false], ['plate', 'Placa', false], ['model', 'Modelo', false]] as const).map(([k, label, req]) => <label key={k}><span className="mb-1.5 block text-[13.5px] font-semibold">{label}</span><input className="pn-in w-full" required={req && !form.link} value={form[k]} onChange={e => setForm({ ...form, [k]: e.target.value })} data-testid={`van-${k}`} /></label>)}
      <EscolheVeiculo valor={form.tipo} cor={form.cor} onMuda={tipo => setForm({ ...form, tipo })} /><Cores valor={form.cor ?? ''} onMuda={cor => setForm({ ...form, cor })} />
      {!form.id && <details className="text-[14.5px]"><summary className="cursor-pointer font-semibold">O veículo já usa o ELO</summary><label className="mt-3 block"><span className="mb-1.5 block text-[13.5px] text-muted-foreground">Cole o link do motorista. As crianças continuam conectadas.</span><input className="pn-in w-full" value={form.link ?? ''} onChange={e => setForm({ ...form, link: e.target.value })} data-testid="van-link" /></label></details>}
      {error && <p className="pn-err" role="alert">{error}</p>}<div className="mt-2 flex gap-2"><button className="pn-btn flex-1" disabled={salvando} data-testid="van-save">{salvando ? 'Salvando…' : 'Salvar'}</button><button type="button" className="pn-btn alt" onClick={() => setForm(null)}>Cancelar</button></div></form></Drawer>}
    {garagem && <BuscaEndereco base="/painel" titulo={garagem.lugar ? `Garagem: ${garagem.lugar.label}` : `Garagem de ${garagem.v.driverName}`} dica="Rua e número" aqui perto={garagem.lugar} onClose={() => setGaragem(null)} onPick={async lugar => { await call(`/painel/vans/${garagem.v.id}/garagem`, { method: 'PUT', body: JSON.stringify({ lugar }) }); setGaragem(null); reload(); }} />}
    {access && <Access van={access} onClose={() => setAccess(null)} />}</>;
}

function Access({ van, onClose }: { van: VanRow; onClose: () => void }) {
  const [url, setUrl] = useState(''); const [badge, setBadge] = useState(''); const [img, setImg] = useState(''); const [error, setError] = useState('');
  const load = (nova = false) => call<{ url: string; badgeUrl: string }>(`/painel/vans/${van.id}/acesso`, { method: 'POST', body: JSON.stringify({ nova }) }).then(async r => { setUrl(r.url); setBadge(r.badgeUrl); setImg(await QRCode.toDataURL(r.url, { margin: 1, width: 560, color: { dark: '#0b1f1e', light: '#ffffff' } })); }).catch(e => setError((e as Error).message));
  useEffect(() => { load(); }, []);
  return <Drawer label="Acesso do motorista" onClose={onClose}><h2 className="text-[22px] font-bold">Acesso de {van.driverName}</h2><p className="mt-1.5 text-[15px] text-muted-foreground">Aponte a câmera do celular do motorista. Ele entra direto, sem senha.</p>
    {img ? <img src={img} alt={`QR Code do motorista ${van.driverName}`} className="mx-auto my-5 w-full max-w-[280px] rounded-2xl bg-white p-3" data-testid="driver-qr" data-url={url} /> : <div className="skeleton mx-auto my-5 aspect-square w-full max-w-[280px] rounded-2xl" />}
    {error && <p className="pn-err">{error}</p>}
    <div className="grid gap-2"><a className="pn-btn" href={`https://wa.me/${van.driverPhone ? `55${van.driverPhone.replace(/^55(?=\d{10,11}$)/, '')}` : ''}?text=${encodeURIComponent(`Seu acesso ao ELO Motorista. Não repasse este link: ${url}`)}`} target="_blank" rel="noreferrer">Mandar acesso ao motorista</a><CopyButton text={url} label="Copiar link do motorista" />{badge && <a className="pn-btn alt" href={badge} target="_blank" rel="noreferrer" data-testid="link-badge">Abrir e imprimir o crachá</a>}</div>
    <div className="mt-6 rounded-2xl bg-muted p-4"><p className="text-[14px] text-muted-foreground">Código para os pais conectarem as crianças</p><p className="pn-code">{van.code}</p></div><div className="mt-3"><EnviarConvite code={van.code} compacto /></div>
    <button className="mt-5 text-[14.5px] font-semibold text-muted-foreground underline" onClick={() => { if (confirm('O acesso de quem dirige hoje, a senha dele e os auxiliares param de funcionar. Gerar outro acesso?')) load(true); }}>Trocar o acesso (celular perdido ou outro motorista)</button>
  </Drawer>;
}

const KIND: Record<string, string> = { chegada: 'escola', embarque: 'van', desembarque: 'escola', falta: 'falta', ocorrencia: 'falta', outro: '' };
const KIND_LABEL: Record<string, string> = { chegada: 'Chegada', embarque: 'Embarque', desembarque: 'Desembarque', falta: 'Falta', ocorrencia: 'Ocorrência', outro: 'Registro' };
function History() {
  type Item = { id: string; time: string; kind: string; title: string; note: string; child: string | null; van: string | null };
  const [day, setDay] = useState(bahiaToday()); const [kind, setKind] = useState('');
  const [items, setItems] = useState<Item[] | null>(null); const [error, setError] = useState('');
  useEffect(() => { let on = true; setItems(null); setError(''); call<{ items: Item[] }>(`/painel/historico?dia=${day}`).then(r => { if (on) setItems(r.items); }).catch(e => { if (on) setError((e as Error).message); }); return () => { on = false; }; }, [day]);
  const list = (items ?? []).filter(i => !kind || i.kind === kind);
  const csv = () => {
    // Célula que começa com = + - @ vira fórmula na planilha: entra como texto.
    const cell = (v: string) => `"${(/^[=+\-@]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;
    const body = [['Hora', 'Tipo', 'Aluno', 'Registro', 'Observação', 'Veículo'], ...list.map(i => [i.time, KIND_LABEL[i.kind], i.child ?? '', i.title, i.note, i.van ?? ''])].map(r => r.map(cell).join(';')).join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff', body], { type: 'text/csv' })); a.download = `historico-${day}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  return <><Head title="Histórico" text="Embarques, desembarques, faltas e ocorrências de cada dia."><button className="pn-btn alt" onClick={csv} disabled={!list.length}>Baixar planilha</button></Head>
    <div className="pn-bar"><input type="date" className="pn-in" value={day} max={bahiaToday()} onChange={e => e.target.value && setDay(e.target.value)} aria-label="Dia" data-testid="history-day" /><select className="pn-in" value={kind} onChange={e => setKind(e.target.value)} aria-label="Tipo"><option value="">Tudo</option>{Object.entries(KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
    {error && <p className="pn-err">{error}</p>}
    <div className="pn-list">{items === null && !error ? <div className="skeleton h-64" /> : list.map(i => <div key={i.id} className="pn-row"><span className="w-12 shrink-0 text-[15px] font-bold tabular-nums">{i.time === '00:00' ? '' : i.time}</span><span className="tx"><b>{i.child ?? 'Todos do veículo'}</b><small>{[i.title, i.note, i.van].filter(Boolean).join(' · ')}</small></span><span className={`pn-st ${KIND[i.kind]}`}>{KIND_LABEL[i.kind]}</span></div>)}{items && !list.length && <Empty title="Nada registrado neste dia" text="Escolha outro dia no calendário." />}</div></>;
}

type Gains = { kind: 'escola'; statement: Statement | null; links: { shareUrl: string; driverUrl: string } | null } | { kind: 'empresa'; vans: { vanId: number; driverName: string; plate: string | null; statement: Statement | null; links: { shareUrl: string } | null }[] };
function Earnings({ org }: { org: Org }) {
  const conta = useConta(call, '/painel', !org.isDemo), [faz, setFaz] = useState(false);
  const { data, reload } = useLive(() => call<Gains>('/painel/ganhos'), 60_000);
  const { data: due } = useLive(() => call<Due>('/painel/mensalidade'), 60_000);
  const [error, setError] = useState('');
  if (!data) return <><Head title="Carteira" /><div className="skeleton h-72 rounded-[22px]" /></>;
  const pix = <div><h2 className="mb-3">Conta para receber</h2><CartaoConta c={conta.c} onAbre={() => setFaz(true)} />{faz && conta.c && <CadastroReceber pede={call} base="/painel" c={conta.c} onClose={() => setFaz(false)} onFeito={r => { conta.setC(r); setFaz(false); }} />}</div>;
  if (data.kind === 'escola') {
    const s = data.statement;
    return <><Head title="Carteira" text="A escola ganha por motorista ativo e por família que entrar com o código dela." />
      {!s || !data.links ? <div className="pn-card"><Empty title="Na sua conta, os ganhos aparecem aqui" text="Motoristas que a escola trouxe, valor do mês e o que já foi acertado." /></div> : <Carteira kind="escola" list={[s]} pix={pix}>
        <section className="pn-card w6"><h2>Convide os motoristas</h2><p className="mb-4 mt-1.5 text-[14.5px] text-muted-foreground">Quem se cadastrar por este link fica ligado à escola. {s.driverSharePct !== null ? `Você recebe ${s.driverSharePct}% da mensalidade dele em cada mês pago, enquanto ele estiver ativo.` : 'Você recebe uma parte da mensalidade dele em cada mês pago, enquanto ele estiver ativo.'}</p><CopyButton className="pn-btn" text={data.links.driverUrl} label="Copiar link para motoristas" /></section>
        <section className="pn-card w6"><h2>Convide as famílias</h2><p className="mb-4 mt-1.5 text-[14.5px] text-muted-foreground">A família que assinar por este link rende {s.partner.sharePct}% da mensalidade para a escola, enquanto estiver ativa.</p><CopyButton className="pn-btn" text={data.links.shareUrl} label="Copiar link para famílias" /></section></Carteira>}</>;
  }
  const start = async (id: number) => { setError(''); try { await call(`/painel/vans/${id}/ganhos`, { method: 'POST' }); reload(); } catch (e) { setError((e as Error).message); } };
  const list = data.vans.map(v => v.statement).filter((s): s is Statement => !!s);
  const cars = <section className="pn-card"><h2>Por veículo</h2><p className="mt-1 text-[14.5px] text-muted-foreground">Cada motorista tem o próprio código. Mande o link dele para os pais daquela rota.</p>{error && <p className="pn-err mt-2" role="alert">{error}</p>}
    <div className="mt-2">{data.vans.map(v => <div key={v.vanId} className="flex flex-wrap items-center gap-3 border-b border-border py-3 text-[15px] last:border-0" data-testid={`gain-${v.vanId}`}><span className="min-w-0 flex-1"><b className="block truncate">{v.driverName}</b><small className="text-[13px] text-muted-foreground">{[v.plate, v.statement ? `${v.statement.children} ${v.statement.children === 1 ? 'criança' : 'crianças'} pelo código` : 'Ganhos desligados'].filter(Boolean).join(' · ')}</small></span>{v.statement && v.links ? <><b>{money(v.statement.thisMonth.runningCents)}</b><CopyButton className="pn-btn alt !px-3.5 !py-2 !text-[14px]" text={v.links.shareUrl} label="Copiar link" /></> : <button className="pn-btn !px-3.5 !py-2 !text-[14px]" onClick={() => start(v.vanId)}>Ativar ganhos</button>}</div>)}</div></section>;
  return <><Head title="Carteira" text="Ganhos de todos os motoristas da empresa, em um lugar só." />
    {!data.vans.length ? <div className="pn-card"><Empty title="Cadastre um veículo primeiro" text="Os ganhos são separados por motorista." /></div>
      : list.length ? <Carteira kind="empresa" list={list} pix={pix} due={due}>{cars}</Carteira> : <div className="pn-grid"><section className="pn-card">{pix}</section>{cars}</div>}</>;
}

/** Endereço da escola: é ele que o GPS do transporte usa para marcar a chegada. */
function SchoolPlace({ org, setOrg }: { org: Org; setOrg: (o: Org) => void }) {
  const [edit, setEdit] = useState(!org.place); const [q, setQ] = useState(''); const [hits, setHits] = useState<{ label: string; full: string; lat: number; lng: number }[]>([]); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  const find = async (e: React.FormEvent) => { e.preventDefault(); setMsg(''); setBusy(true); try { const r = await call<typeof hits>(`/painel/endereco?q=${encodeURIComponent(q)}`); setHits(r); if (!r.length) setMsg('Nada encontrado. Tente rua, número e cidade.'); } catch (err) { setMsg((err as Error).message); } setBusy(false); };
  const save = async (place: Place) => { setMsg(''); setBusy(true); try { setOrg((await call<{ org: Org }>('/painel/conta', { method: 'PATCH', body: JSON.stringify({ place }) })).org); setEdit(false); setHits([]); setQ(''); } catch (err) { setMsg((err as Error).message); } setBusy(false); };
  const here = () => navigator.geolocation?.getCurrentPosition(p => save({ lat: p.coords.latitude, lng: p.coords.longitude, label: org.name }), () => setMsg('Permita o acesso à localização.'), { enableHighAccuracy: true, timeout: 15000 });
  return <div className="pn-card" data-testid="school-place"><h2>Endereço da escola</h2><p className="mt-1.5 text-[14.5px] text-muted-foreground">Quando o transporte chega aqui, o GPS marca a chegada sozinho. A escola não precisa apertar nada.</p>
    {org.place && !edit ? <div className="mt-3 flex items-center gap-3"><b className="min-w-0 flex-1 text-[15.5px]">{org.place.label ?? 'Endereço marcado'}</b><button className="pn-btn alt !px-3.5 !py-2 !text-[14px]" onClick={() => setEdit(true)}>Alterar</button></div>
      : <><form onSubmit={find} className="mt-3 flex gap-2"><input className="pn-in min-w-0 flex-1" value={q} onChange={e => setQ(e.target.value)} placeholder="Rua, número e cidade" aria-label="Endereço da escola" data-testid="place-q" /><button className="pn-btn" disabled={busy || q.trim().length < 4}>Buscar</button></form><button type="button" onClick={here} className="mt-2.5 text-[14.5px] font-semibold text-primary">Estou na escola agora</button><div className="mt-1">{hits.map(h => <button key={`${h.lat},${h.lng}`} disabled={busy} onClick={() => save({ lat: h.lat, lng: h.lng, label: h.label })} className="block w-full border-t border-border py-2.5 text-left" data-testid="place-hit"><b className="block text-[14.5px]">{h.label}</b><small className="block truncate text-[13px] text-muted-foreground">{h.full}</small></button>)}</div></>}
    {msg && <p className="mt-2 text-[14px] font-semibold text-destructive" role="alert">{msg}</p>}</div>;
}
function Account({ org, setOrg }: { org: Org; setOrg: (o: Org) => void }) {
  const [f, setF] = useState({ contactName: org.contactName, phone: fmtPhone(org.phone), city: org.city, password: '', newPassword: '' });
  const [msg, setMsg] = useState(''); const [error, setError] = useState('');
  const save = async (e: React.FormEvent) => { e.preventDefault(); setMsg(''); setError(''); try { setOrg((await call<{ org: Org }>('/painel/conta', { method: 'PATCH', body: JSON.stringify({ ...f, newPassword: f.newPassword || undefined }) })).org); setF(v => ({ ...v, password: '', newPassword: '' })); setMsg('Dados salvos.'); } catch (err) { setError(err instanceof HttpError ? err.message : 'Sem conexão. Tente de novo.'); } };
  const row = (k: keyof typeof f, label: string, type = 'text', auto?: string) => <label><span className="mb-1.5 block text-[13.5px] font-semibold">{label}</span><input className="pn-in w-full" type={type} autoComplete={auto} value={f[k]} onChange={e => setF({ ...f, [k]: e.target.value })} data-testid={`acc-${k}`} /></label>;
  return <><Head title="Conta" text={org.email} /><div className="grid items-start gap-4 lg:grid-cols-2"><form className="pn-card grid gap-3" onSubmit={save}>{row('contactName', 'Responsável')}{row('phone', 'Celular', 'tel')}{row('city', 'Cidade')}<details><summary className="cursor-pointer text-[14.5px] font-semibold">Trocar a senha</summary><div className="mt-3 grid gap-3">{row('password', 'Senha atual', 'password', 'current-password')}{row('newPassword', 'Senha nova', 'password', 'new-password')}</div></details>{error && <p className="pn-err" role="alert">{error}</p>}{msg && <p className="text-[14.5px] font-semibold text-primary" role="status">{msg}</p>}<button className="pn-btn" data-testid="acc-save">Salvar</button></form>
    {org.kind === 'escola' && <div className="grid gap-4"><SchoolPlace org={org} setOrg={setOrg} /><div className="pn-card"><h2>Código da escola</h2><p className="mt-1.5 text-[14.5px] text-muted-foreground">Os pais digitam no app para conectar o aluno. Só aparece aqui quem os pais conectarem.</p><p className="pn-code mt-3">{org.code}</p></div></div>}</div></>;
}
