import { useEffect, useState } from 'react';
import { useLocation, useParams } from 'wouter';
import { BadgeCheck, Briefcase, Building2, Gift, GraduationCap, LayoutDashboard, Map as MapIcon, Settings, Users, Wallet } from 'lucide-react';
import { Logo } from '@/components/elo-ui';
import { fmtPhone } from '@/ficha';
import { AjustesTab } from '@/ajustes';
import { IdentidadeTab } from '@/identidade-admin';
import { CenariosTab } from '@/cenarios';
import { CustosTab, KitsTab } from '@/custos';
import { NegocioTab } from '@/negocio';
import { ResumoTab } from '@/resumo';
import { FleetMap, type FleetVan } from '@/frota-mapa';
import { call, Empty, Head, PanelFrame, STATUS, useLive, type Tab } from '@/painel-ui';

/** Painel geral do ELO. Usa a mesma chave da página de pedidos (fica só neste aparelho). */
const KEY = 'elo.adminKey';
const stored = () => { try { return localStorage.getItem(KEY) ?? ''; } catch { return ''; } };
type Van = FleetVan & { code: string; children: number; org: string | null };
type OrgRow = { id: number; kind: string; name: string; code: string; contactName: string; email: string; phone: string; city: string; active: boolean; createdAt: string; children: number; vans: number };
type Geral = { time: string; vans: Van[]; orgs: OrgRow[]; families: { id: number; name: string; email: string; phone: string; createdAt: string; people: number; children: number }[]; children: { id: number; name: string; family: string; school: string | null; van: string | null; phone: string; plan: string; status: string; paidUntil: string | null; active: boolean }[]; events: { id: string; at: string; title: string; who: string; note: string }[] };
const day = (iso: string) => new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit', timeZone: 'America/Bahia' }).format(new Date(iso));
const clock = (iso: string) => new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'America/Bahia' }).format(new Date(iso));
const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export default function AdminPage() {
  const { tab = 'resumo' } = useParams<{ tab?: string }>();
  const [key, setKey] = useState(stored);
  const [typed, setTyped] = useState(''); const [error, setError] = useState('');
  const out = () => { try { localStorage.removeItem(KEY); } catch { /* modo privado */ } setKey(''); };
  if (key) return <Panel k={key} tab={tab} onOut={out} onDenied={() => { out(); setError('Chave inválida.'); }} />;
  return <div className="pn grid place-items-center px-5"><form className="pn-card grid w-full max-w-[400px] gap-4" onSubmit={async e => { e.preventDefault(); setError(''); const k = typed.trim(); try { await call('/admin/comissao', { headers: { 'x-admin-key': k } }); try { localStorage.setItem(KEY, k); } catch { /* modo privado */ } setKey(k); } catch (err) { setError((err as Error).message); } }}><Logo label="Administrador" href="/admin" /><label><span className="mb-1.5 block text-[13.5px] font-semibold">Chave de acesso</span><input className="pn-in w-full" type="password" autoComplete="current-password" value={typed} onChange={e => setTyped(e.target.value)} data-testid="admin-key" /></label>{error && <p className="pn-err" role="alert">{error}</p>}<button className="pn-btn" data-testid="admin-enter">Entrar</button></form></div>;
}

function Panel({ k, tab, onOut, onDenied }: { k: string; tab: string; onOut: () => void; onDenied: () => void }) {
  const headers = { 'x-admin-key': k };
  const { data, offline, reload } = useLive(() => call<Geral>('/admin/geral', { headers }), 8000, onDenied);
  const [van, setVan] = useState<number | null>(null);
  const [q, setQ] = useState('');
  useEffect(() => setQ(''), [tab]);
  const [, go] = useLocation();
  const tabs: Tab[] = [{ id: 'resumo', label: 'Resumo', icon: LayoutDashboard }, { id: 'agora', label: 'Ao vivo', icon: MapIcon }, { id: 'criancas', label: 'Crianças', icon: GraduationCap }, { id: 'familias', label: 'Famílias', icon: Users }, { id: 'contas', label: 'Contas', icon: Building2 }, { id: 'identidade', label: 'Verificações', icon: BadgeCheck }, { id: 'cenarios', label: 'Dinheiro', icon: Wallet }, { id: 'brindes', label: 'Brindes', icon: Gift }, { id: 'negocio', label: 'Negócio', icon: Briefcase }, { id: 'ajustes', label: 'Ajustes', icon: Settings }];
  const MONEY: [string, string][] = [['cenarios', 'Cenários'], ['custos', 'Custos'], ['comissao', 'Comissão']];
  const has = (...v: (string | null)[]) => !q || v.some(x => x && norm(x).includes(norm(q)));
  const search = <div className="pn-bar"><input className="pn-in flex-1" placeholder="Buscar" aria-label="Buscar" value={q} onChange={e => setQ(e.target.value)} data-testid="admin-search" /></div>;
  const body = () => {
    if (tab === 'resumo') return <ResumoTab headers={headers} onDenied={onDenied} />;
    if (MONEY.some(([id]) => id === tab)) return <><div className="pn-opts mb-5" role="group" aria-label="Dinheiro">{MONEY.map(([id, l]) => <button key={id} className={tab === id ? 'on' : ''} aria-pressed={tab === id} onClick={() => go(`/admin/${id}`)} data-testid={`money-${id}`}>{l}</button>)}</div>{tab === 'comissao' ? <Rules headers={headers} /> : tab === 'custos' ? <CustosTab headers={headers} /> : <><Head title="Cenários" text="Troque o custo, o preço ou a comissão e veja o que muda." /><CenariosTab headers={headers} goTo={t => go(`/admin/${t}`)} /></>}</>;
    if (tab === 'brindes') return <KitsTab headers={headers} />;
    if (tab === 'negocio') return <NegocioTab headers={headers} />;
    if (tab === 'identidade') return <IdentidadeTab headers={headers} />;
    if (tab === 'ajustes') return <AjustesTab headers={headers} />;
    if (!data) return <div className="skeleton h-[60dvh] rounded-[22px]" />;
    if (tab === 'criancas') { const list = data.children.filter(c => has(c.name, c.family, c.school, c.van)); return <><Head title="Crianças" text={`${data.children.length} cadastradas · ${data.children.filter(c => c.active).length} com plano pago`} />{search}<div className="pn-list">{list.map(c => <div key={c.id} className="pn-row"><span className="tx"><b>{c.name}</b><small>{[c.family, c.school, c.van].filter(Boolean).join(' · ')}</small></span>{(c.plan === 'vencendo' || c.plan === 'vencido') && c.phone && <a className="pn-btn alt !px-3.5 !py-2 !text-[14px]" target="_blank" rel="noreferrer" href={`https://wa.me/55${c.phone.replace(/\D/g, '')}?text=${encodeURIComponent(`Oi! O plano de ${c.name.split(' ')[0]} no ELO ${c.plan === 'vencido' ? 'venceu' : 'vence'} em ${day(c.paidUntil!)}. Você renova pelo app, em Plano.`)}`}>Avisar</a>}<span className={`pn-st max-sm:hidden ${c.plan === 'vencendo' || c.plan === 'vencido' ? 'falta' : ''}`}>{c.paidUntil ? `${c.active ? 'Pago até' : 'Venceu em'} ${day(c.paidUntil)}` : 'Sem plano'}</span><span className={`pn-st ${c.status}`}>{STATUS[c.status]}</span></div>)}{!list.length && <Empty title="Nenhuma criança" text="As crianças aparecem quando as famílias cadastram." />}</div></>; }
    if (tab === 'familias') { const list = data.families.filter(f => has(f.name, f.email, f.phone)); return <><Head title="Famílias" text={`${data.families.length} contas`} />{search}<div className="pn-list">{list.map(f => <div key={f.id} className="pn-row"><span className="tx"><b>{f.name}</b><small>{f.email} · {fmtPhone(f.phone)}</small></span><span className="pn-st">{f.children} {f.children === 1 ? 'criança' : 'crianças'}</span><span className="text-[13px] text-muted-foreground max-sm:hidden">desde {day(f.createdAt)}</span></div>)}{!list.length && <Empty title="Nenhuma família" text="Os cadastros aparecem aqui na hora." />}</div></>; }
    if (tab === 'contas') { const list = data.orgs.filter(o => has(o.name, o.contactName, o.email, o.city)); const flip = async (o: OrgRow) => { if (o.active && !confirm(`Pausar ${o.name}? Ela perde o acesso ao painel até você reativar.`)) return; await call(`/admin/orgs/${o.id}`, { method: 'PATCH', headers, body: JSON.stringify({ active: !o.active }) }); reload(); }; return <><Head title="Escolas e empresas" text={`${data.orgs.filter(o => o.kind === 'escola').length} escolas · ${data.orgs.filter(o => o.kind === 'empresa').length} empresas de transporte`} />{search}<div className="pn-list">{list.map(o => <div key={o.id} className="pn-row flex-wrap"><span className="tx"><b>{o.name}</b><small>{[o.kind === 'escola' ? 'Escola' : 'Transporte', o.city, o.contactName, fmtPhone(o.phone), o.email].filter(Boolean).join(' · ')}</small></span><span className="pn-st">{o.children} alunos{o.kind === 'empresa' ? ` · ${o.vans} veículos` : ''}</span><button className="pn-btn alt !px-3.5 !py-2 !text-[14px]" onClick={() => flip(o)}>{o.active ? 'Pausar' : 'Reativar'}</button></div>)}{!list.length && <Empty title="Nenhuma conta ainda" text="Escolas e empresas que criarem conta no painel aparecem aqui." />}</div></>; }
    const live = data.vans.filter(v => v.live);
    return <><Head title="Ao vivo" text={`Atualizado às ${data.time}`}><a className="pn-btn alt" href="/vendas/admin-pedidos">Pedidos e acertos</a></Head>
      <div className="pn-nums"><div><b>{live.length}</b><small>em rota</small></div><div><b>{live.reduce((n, v) => n + v.onboard, 0)}</b><small>a bordo</small></div><div><b>{data.children.length}</b><small>crianças</small></div><div><b>{data.families.length}</b><small>famílias</small></div><div><b>{data.vans.length}</b><small>veículos</small></div><div><b>{data.orgs.length}</b><small>escolas e empresas</small></div></div>
      <div className="pn-live"><div className="pn-mapbox"><FleetMap vans={data.vans} selected={van} onSelect={setVan} />{!live.length && <p className="pn-empty-map">Nenhum veículo em rota agora</p>}</div><div className="pn-list">{live.map(v => <button key={v.id} className={`pn-row ${van === v.id ? 'on' : ''}`} onClick={() => setVan(v.id)}><span className="tx"><b>{v.driverName}</b><small>{[v.org, v.plate, `${v.children} alunos`].filter(Boolean).join(' · ')}</small></span><span className="pn-st van">{v.onboard} a bordo</span></button>)}{data.events.map(e => <div key={e.id} className="pn-row"><span className="tx"><b>{e.who || 'Registro'}</b><small>{e.title}{e.note ? ` · ${e.note}` : ''}</small></span><span className="text-[13px] text-muted-foreground">{clock(e.at)}</span></div>)}{!live.length && !data.events.length && <Empty title="Nada acontecendo agora" text="Embarques, desembarques e ocorrências aparecem aqui na hora." />}</div></div></>;
  };
  return <PanelFrame base="/admin" tabs={tabs} tab={MONEY.some(([id]) => id === tab) ? 'cenarios' : tab} title="Administrador" name="ELO" detail="Administrador" onLogout={onOut}>{offline && <p className="mb-4 rounded-2xl bg-[#fff4dc] px-4 py-3 text-[14.5px] font-semibold text-[#7a4b00]" role="status">Sem conexão. Mostrando a última atualização.</p>}{body()}</PanelFrame>;
}

function Rules({ headers }: { headers: Record<string, string> }) {
  type R = { motorista: number; escola: number; pai: number; escolaMotorista: number | null }; type Teto = { familia: number; motorista: number };
  const [f, setF] = useState<Record<keyof R, string> | null>(null); const [teto, setTeto] = useState<Teto | null>(null);
  const [all, setAll] = useState(false); const [msg, setMsg] = useState(''); const [error, setError] = useState('');
  const put = (r: R & { teto?: Teto }) => { if (r.teto) setTeto(r.teto); setF({ motorista: String(r.motorista), escola: String(r.escola), pai: String(r.pai), escolaMotorista: r.escolaMotorista === null ? '' : String(r.escolaMotorista) }); };
  useEffect(() => { call<R & { teto?: Teto }>('/admin/comissao', { headers }).then(put).catch(e => setError((e as Error).message)); }, []);
  if (!f) return error ? <p className="pn-err">{error}</p> : <div className="skeleton h-72 rounded-[22px]" />;
  const row = (k: keyof R, label: string, detail: string) => <label className="flex items-center gap-4 border-b border-border py-4"><span className="min-w-0 flex-1"><b className="block text-[16px]">{label}</b><small className="text-[13.5px] text-muted-foreground">{detail}{teto && <>. <b className="font-semibold">Até {k === 'escolaMotorista' ? teto.motorista : teto.familia}% sem prejuízo</b></>}</small></span><span className="flex items-center gap-2"><input className="pn-in w-[84px] text-right font-bold" inputMode="numeric" value={f[k]} onChange={e => { setMsg(''); setF({ ...f, [k]: e.target.value.replace(/\D/g, '').slice(0, 3) }); }} data-testid={`rule-${k}`} /><b>%</b></span></label>;
  return <><Head title="Comissão" text="Só é pago enquanto quem foi indicado está ativo e com o mês pago." /><form className="pn-card max-w-[720px]" onSubmit={async e => { e.preventDefault(); setMsg(''); setError(''); try { put(await call<R & { teto?: Teto }>('/admin/comissao', { method: 'PUT', headers, body: JSON.stringify({ ...f, escolaMotorista: f.escolaMotorista || null, aplicarAtuais: all }) })); setMsg('Comissão salva.'); } catch (err) { setError((err as Error).message); } }}>
    {row('escolaMotorista', 'Escola, pelo motorista', 'Parte da mensalidade do motorista que a escola trouxe')}{row('motorista', 'Motorista, pela família', 'Parte da mensalidade da família que entrou pelo código dele')}{row('escola', 'Escola, pela família', 'Quando a família entra direto pelo código da escola')}{row('pai', 'Família, por outra família', 'Vira desconto no plano de quem indicou')}
    <label className="flex items-center gap-2.5 py-4 text-[14.5px]"><input type="checkbox" className="h-4 w-4 accent-[#0f8f80]" checked={all} onChange={e => setAll(e.target.checked)} />Aplicar também em quem já é parceiro (muda os meses ainda não acertados)</label>{error && <p className="pn-err mb-3" role="alert">{error}</p>}{msg && <p className="mb-3 text-[14.5px] font-semibold text-primary" role="status">{msg}</p>}<button className="pn-btn" data-testid="rule-save">Salvar comissão</button></form></>;
}
