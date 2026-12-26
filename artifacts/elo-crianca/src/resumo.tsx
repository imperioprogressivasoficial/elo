import { useEffect, useState } from 'react';
import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import { Columns, Rows, Split } from '@/graficos';
import { call, Empty, Head, money, monthLabel, useLive } from '@/painel-ui';
import { PRECO } from '@/precos';

type Serie = 'familias' | 'criancas' | 'motoristas' | 'leituras';
type Analise = { step: 'dia' | 'semana' | 'mes'; from: string; to: string; series: ({ date: string } & Record<Serie, number>)[]; total: Record<Serie, [number, number]>; people: Record<'familias' | 'responsaveis' | 'criancas' | 'pagantes' | 'motoristas' | 'auxiliares' | 'escolas' | 'empresas' | 'portarias', number>; hours: { hour: number; leituras: number }[]; how: { pulseira: number; manual: number }; drivers: { id: number; name: string; org: string | null; children: number; paying: number; brought: number; days: number }[]; schools: { id: number; name: string; children: number; paying: number; drivers: number }[]; plans: { ativo: number; sem: number }; commission: { motorista: number; escola: number; pai: number } };
type Receita = { active: { mensal: number; soon: number; expired: number }; monthlyCents: number; months: { month: string; cents: number; orders: number; renewals: number }[]; pending: { orders: number; cents: number }; paymentsOn: boolean };
const PERIODS: [string, string][] = [['30', '30 dias'], ['90', '3 meses'], ['365', '12 meses']];
const dm = (d: string) => `${d.slice(8)}/${d.slice(5, 7)}`;
const pct = (n: number, of: number) => (of ? Math.round(n / of * 100) : 0);

/** Painel geral: quem entrou, quem paga, quem usa. Só o que está no banco. */
type Relatos = { seguranca: { id: number; note: string; kid: string; driver: string | null; byName: string; phone: string | null; email: string | null; date: string; time: string }[]; notas: { driver: string; n: number; media: number }[] };
/** O que as famílias mandaram pela tela da viagem: problema de segurança para resolver e a nota de cada transporte. */
function RelatosCard({ headers, onDenied }: { headers: Record<string, string>; onDenied: () => void }) {
  const { data, reload } = useLive(() => call<Relatos>('/admin/relatos', { headers }), 30_000, onDenied);
  if (!data || (!data.seguranca.length && !data.notas.length)) return null;
  return <div className="pn-grid mb-4">{data.seguranca.length > 0 && <section className="pn-card w7" data-testid="relatos"><h2>Problemas de segurança</h2><p className="sub">Relatados pelas famílias na tela da viagem</p>{data.seguranca.map(r => <div key={r.id} className="border-t border-foreground/10 py-3.5 first-of-type:border-0"><p className="text-[16px] font-semibold">{r.note}</p><p className="mt-1 text-[14px] text-muted-foreground">{r.kid}{r.driver ? ` com ${r.driver}` : ''} • {dm(r.date)} às {r.time}</p><p className="mt-0.5 text-[14px]">{[r.byName, r.phone, r.email].filter(Boolean).join(' • ')}</p><button className="pn-btn alt mt-2.5 !px-3.5 !py-2 !text-[14px]" onClick={async () => { await call(`/admin/relatos/${r.id}`, { method: 'POST', headers, body: '{}' }).catch(() => undefined); reload(); }} data-testid={`relato-ok-${r.id}`}>Marcar como resolvido</button></div>)}</section>}
    {data.notas.length > 0 && <section className="pn-card w5"><h2>Nota dos transportes</h2><p className="sub">Média das estrelas dadas pelas famílias</p><Rows max={5} data={data.notas.map(n => ({ label: n.driver, value: n.media, detail: `${n.n} ${n.n === 1 ? 'nota' : 'notas'}` }))} /></section>}</div>;
}

type FunilDados = Record<'familias' | 'motoristas', { nome: string; n: number }[]>;
/** Onde as pessoas param: de quem entrou no período, quantos chegaram a cada passo. */
function Funil({ headers, days }: { headers: Record<string, string>; days: string }) {
  const { data, reload } = useLive(() => call<FunilDados>(`/admin/funil?dias=${days}`, { headers }), 60_000);
  useEffect(() => { reload(); }, [days]);
  if (!data) return null;
  const card = (k: keyof FunilDados, titulo: string, quem: string) => { const l = data[k], total = l[0].n; return <section className="pn-card w6" data-testid={`funil-${k}`}><h2>{titulo}</h2><p className="sub">{total ? `De ${total} ${quem} no período, quantos chegaram a cada passo` : 'Ninguém entrou neste período'}</p>{total > 0 && <Rows max={total} data={l.map(f => ({ label: f.nome, value: f.n, detail: `${pct(f.n, total)}%` }))} />}</section>; };
  return <>{card('familias', 'Famílias: do cadastro ao uso', 'famílias que entraram')}{card('motoristas', 'Motoristas: do cadastro ao uso', 'motoristas que entraram')}</>;
}

export function ResumoTab({ headers, onDenied, topo }: { headers: Record<string, string>; onDenied: () => void; topo?: React.ReactNode }) {
  const [days, setDays] = useState('30');
  const { data: a, reload } = useLive(() => call<Analise>(`/admin/analise?dias=${days}`, { headers }), 60_000, onDenied);
  const { data: r } = useLive(() => call<Receita>('/admin/receita', { headers }), 60_000, onDenied);
  useEffect(() => { reload(); }, [days]);
  if (!a || !r) return <><Head title="Resumo" /><div className="skeleton h-[60dvh] rounded-[22px]" /></>;
  const p = a.people, m = [...r.months].sort((x, y) => x.month.localeCompare(y.month)), now = r.months[0];
  const title = (d: string) => (a.step === 'dia' ? dm(d) : a.step === 'semana' ? `semana de ${dm(d)}` : monthLabel(d.slice(0, 7)));
  const points = (k: Serie) => a.series.map(s => ({ label: a.step === 'mes' ? monthLabel(s.date.slice(0, 7)).slice(0, 3) : dm(s.date), title: title(s.date), value: s[k] }));
  const chart = (k: Serie, label: string, cls = 'w4') => { const [n, before] = a.total[k], up = n >= before; return <section className={`pn-card ${cls}`}><div className="flex items-start justify-between gap-3"><h2>{label}</h2>{before > 0 && <span className={`flex items-center gap-1 text-[13.5px] font-semibold ${up ? 'text-primary' : 'text-destructive'}`}>{up ? <ArrowUpRight size={16} /> : <ArrowDownRight size={16} />}{up ? '+' : '−'}{Math.abs(n - before)} <span className="sr-only">em relação ao período anterior</span></span>}</div><p className="text-[32px] font-bold leading-tight tracking-tight">{n}</p><Columns name={label} data={points(k)} height={130} /></section>; };
  const who = a.commission.motorista + a.commission.escola + a.commission.pai, reads = a.how.pulseira + a.how.manual;
  return <><Head title="Resumo" text="Números reais do banco, sem estimativa."><div className="pn-opts" role="group" aria-label="Período">{PERIODS.map(([v, l]) => <button key={v} className={days === v ? 'on' : ''} aria-pressed={days === v} onClick={() => setDays(v)} data-testid={`period-${v}`}>{l}</button>)}</div></Head>
    {topo}
    <RelatosCard headers={headers} onDenied={onDenied} />
    <div className="pn-grid">
      <section className="pn-hero w7"><small>Recorrência contratada por mês</small><b className="big" data-testid="mrr">{money(r.monthlyCents)}</b><small>{r.active.mensal} {r.active.mensal === 1 ? 'criança' : 'crianças'} a {money(PRECO.mensal)} por mês</small>
        <dl><div><dt>Crianças com plano</dt><dd>{p.pagantes} de {p.criancas}</dd></div><div><dt>Vencem em 7 dias</dt><dd>{r.active.soon}</dd></div><div><dt>Vencidos</dt><dd>{r.active.expired}</dd></div><div><dt>Comissão do mês</dt><dd>{money(who)}</dd></div></dl></section>
      <section className="pn-card w5"><h2>Recebido por mês</h2><p className="text-[32px] font-bold leading-tight tracking-tight">{money(now?.cents ?? 0)}</p><p className="sub text-[14px] text-muted-foreground">{now ? `${monthLabel(now.month)} · ${now.orders} ${now.orders === 1 ? 'pedido' : 'pedidos'} · ${now.renewals} ${now.renewals === 1 ? 'renovação' : 'renovações'}` : 'Nenhum pagamento ainda'}</p>
        {m.length > 0 && <Columns name="Recebido por mês" data={m.map(x => ({ label: monthLabel(x.month).slice(0, 3), title: monthLabel(x.month), value: x.cents }))} format={money} height={110} />}
        {!r.paymentsOn && <p className="pn-note mt-3">O pagamento pelo site está desligado. Falta o token da Kiwify em Conexões.</p>}{r.pending.orders > 0 && <p className="mt-3 text-[14px] text-muted-foreground">{r.pending.orders} {r.pending.orders === 1 ? 'pedido aguardando' : 'pedidos aguardando'} pagamento: {money(r.pending.cents)}</p>}</section>
      {chart('familias', 'Famílias novas')}{chart('criancas', 'Crianças novas')}{chart('motoristas', 'Motoristas novos')}
      <Funil headers={headers} days={days} />
      <section className="pn-card w7"><h2>Leituras de embarque e desembarque</h2><p className="sub">{reads ? `${reads} no período · ${pct(a.how.pulseira, reads)}% pela pulseira, ${pct(a.how.manual, reads)}% no botão` : 'Aparece quando os motoristas começam a ler as pulseiras'}</p><Columns name="Leituras" data={points('leituras')} height={170} /></section>
      <section className="pn-card w5"><h2>Horário das leituras</h2><p className="sub">Hora em que os motoristas mais usam o app</p><Columns name="Leituras por hora" data={a.hours.slice(4, 23).map(h => ({ label: `${h.hour}h`, title: `${h.hour}h às ${h.hour + 1}h`, value: h.leituras }))} height={130} /></section>
      <section className="pn-card w7"><h2>Crianças por plano</h2><Split name="Crianças por plano" format={String} total={p.criancas} parts={[{ label: 'Com plano', value: a.plans.ativo, color: 'var(--c1)' }, { label: 'Sem plano ou vencido', value: a.plans.sem, color: 'hsl(var(--muted-foreground) / .38)' }]} />
        <h2 className="mt-5">Comissão deste mês</h2><Split name="Comissão deste mês" format={money} total={who} parts={[{ label: 'Motoristas', value: a.commission.motorista, color: 'var(--c1)' }, { label: 'Escolas', value: a.commission.escola, color: 'var(--c2)' }, { label: 'Famílias (desconto)', value: a.commission.pai, color: 'var(--c3)' }]} /></section>
      <section className="pn-card"><h2>Quem está no ELO</h2><div className="mt-3 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4 lg:grid-cols-8">{([['Famílias', p.familias], ['Responsáveis', p.responsaveis], ['Crianças', p.criancas], ['Motoristas', p.motoristas], ['Auxiliares', p.auxiliares], ['Escolas', p.escolas], ['Empresas', p.empresas], ['Portarias', p.portarias]] as [string, number][]).map(([l, n]) => <div key={l}><b className="block text-[24px] tracking-tight">{n}</b><span className="text-[14px] text-muted-foreground">{l}</span></div>)}</div></section>
      <section className="pn-card w6"><h2>Motoristas</h2>{a.drivers.length ? <div className="pn-scroll"><table className="pn-tb"><thead><tr><th scope="col">Nome</th><th scope="col">Crianças</th><th scope="col">Com plano</th><th scope="col">Trouxe</th><th scope="col">Dias em uso</th></tr></thead><tbody>{a.drivers.map(d => <tr key={d.id}><th scope="row">{d.name}{d.org && <small className="block font-normal text-muted-foreground">{d.org}</small>}</th><td>{d.children}</td><td>{d.paying}</td><td>{d.brought}</td><td>{d.days}</td></tr>)}</tbody></table></div> : <Empty title="Nenhum motorista ainda" text="Quando o primeiro motorista entrar, o uso dele aparece aqui." />}</section>
      <section className="pn-card w6"><h2>Escolas</h2>{a.schools.length ? <div className="pn-scroll"><table className="pn-tb"><thead><tr><th scope="col">Nome</th><th scope="col">Alunos</th><th scope="col">Com plano</th><th scope="col">Motoristas</th></tr></thead><tbody>{a.schools.map(s => <tr key={s.id}><th scope="row">{s.name}</th><td>{s.children}</td><td>{s.paying}</td><td>{s.drivers}</td></tr>)}</tbody></table></div> : <Empty title="Nenhuma escola ainda" text="Quando a primeira escola criar a conta, os alunos dela aparecem aqui." />}</section>
    </div></>;
}
