import { useState } from 'react';
import { Columns, Rows } from '@/graficos';
import { money, monthLabel } from '@/painel-ui';

/** Carteira: o que já rendeu, o que falta liberar e o que já foi pago. Só dinheiro de pagamento confirmado. */
type Month = { month: string; earnedCents: number; runningCents: number; waitingCents: number; lostCents: number; feeCents: number; netCents: number; closed: boolean; settledCents: number | null };
export type Statement = {
  balanceCents: number; perChildCents: number; children: number; families: number; activeThisMonth: number; driverSharePct: number | null;
  partner: { sharePct: number; monthlyFeeCents: number }; thisMonth: { month: string; runningCents: number; feeCents: number };
  drivers: { name: string; active: boolean; since: string; monthlyCents: number; totalCents: number }[];
  people: { name: string; family: string; plan: string; linked: boolean; bippedThisMonth: boolean; thisMonthCents: number; totalCents: number }[];
  months: Month[];
};
export type Due = { dueCents: number; payOn: boolean };
const signed = (c: number) => (c < 0 ? `− ${money(-c)}` : money(c));
const sum = <T,>(list: T[], f: (x: T) => number) => list.reduce((n, x) => n + f(x), 0);

/** Soma os extratos de todos os veículos da empresa, mês a mês. */
export function joinMonths(list: Statement[]): Month[] {
  const all = new Map<string, Month>();
  for (const m of list.flatMap(s => s.months)) {
    const had = all.get(m.month);
    all.set(m.month, had ? { ...had, earnedCents: had.earnedCents + m.earnedCents, runningCents: had.runningCents + m.runningCents, waitingCents: had.waitingCents + m.waitingCents, lostCents: had.lostCents + m.lostCents, feeCents: had.feeCents + m.feeCents, netCents: had.netCents + m.netCents, settledCents: had.settledCents === null || m.settledCents === null ? null : had.settledCents + m.settledCents } : m);
  }
  return [...all.values()].sort((a, b) => b.month.localeCompare(a.month));
}

export function Pix({ value, onSave, note }: { value: string | null; onSave?: (v: string) => Promise<void>; note?: string }) {
  const [edit, setEdit] = useState(false), [v, setV] = useState(value ?? ''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const save = async (e: React.FormEvent) => { e.preventDefault(); setBusy(true); setErr(''); try { await onSave?.(v.trim()); setEdit(false); } catch (x) { setErr((x as Error).message); } setBusy(false); };
  return <div><h2>Chave Pix</h2>
    {edit ? <form onSubmit={save} className="mt-3 flex gap-2"><input className="pn-in min-w-0 flex-1" value={v} onChange={e => setV(e.target.value)} aria-label="Chave Pix para receber" placeholder="CPF, celular, e-mail ou aleatória" autoFocus data-testid="pix-in" /><button className="pn-btn" disabled={busy || v.trim().length < 5} data-testid="pix-save">Salvar</button></form>
      : <div className="mt-2 flex items-center gap-3"><b className="min-w-0 flex-1 truncate text-[16px]" data-testid="pix-now">{value || 'Nenhuma chave ainda'}</b>{onSave && <button className="pn-btn alt !px-3.5 !py-2 !text-[14px]" onClick={() => { setV(value ?? ''); setEdit(true); }} data-testid="pix-edit">{value ? 'Trocar' : 'Cadastrar'}</button>}</div>}
    {note && <p className="mt-2 text-[14px] text-muted-foreground">{note}</p>}{err && <p className="pn-err mt-2" role="alert">{err}</p>}</div>;
}

export function Carteira({ list, kind, pix, due, onPay, children }: { list: Statement[]; kind: 'motorista' | 'escola' | 'empresa'; pix: React.ReactNode; due?: Due | null; onPay?: () => Promise<void>; children?: React.ReactNode }) {
  const [busy, setBusy] = useState(false), [err, setErr] = useState(''), [all, setAll] = useState(false);
  const months = joinMonths(list), balance = sum(list, s => s.balanceCents), running = sum(list, s => s.thisMonth.runningCents);
  const waiting = sum(months, m => m.waitingCents), got = sum(list.flatMap(s => s.months), m => Math.max(0, m.settledCents ?? 0));
  const fee = kind === 'escola' ? 0 : sum(list, s => s.partner.monthlyFeeCents), one = list[0]?.perChildCents ?? 0;
  const missing = fee > running && one > 0 ? Math.ceil((fee - running) / one) : 0;
  const owes = !!due && due.dueCents > 0, chart = [...months].reverse().slice(-12);
  const pay = async () => { setBusy(true); setErr(''); try { await onPay?.(); } catch (e) { setErr((e as Error).message); setBusy(false); } };
  const people = list.flatMap(s => s.people).sort((a, b) => b.thisMonthCents - a.thisMonthCents), drivers = list.flatMap(s => (kind === 'escola' ? s.drivers : []));
  const state = (m: Month) => (m.month === months[0]?.month ? 'Em andamento' : m.settledCents !== null ? (m.settledCents < 0 ? 'Mensalidade paga' : m.settledCents > 0 ? 'Pago no Pix' : 'Acertado') : m.waitingCents ? (m.earnedCents ? 'Parte aguardando' : 'Aguardando') : m.netCents < 0 ? 'A pagar' : m.netCents > 0 ? 'A receber' : 'Sem valor');
  return <div className="pn-grid" data-testid="carteira">
    <section className="pn-hero w7"><small>{balance < 0 ? 'A pagar' : 'A receber'}</small><b className="big" data-testid="saldo">{money(Math.abs(balance))}</b>
      <small>{balance < 0 ? 'A mensalidade do app passou dos ganhos nos meses fechados.' : balance > 0 ? 'Meses fechados que ainda vão para o seu Pix.' : 'Nenhum mês fechado com valor a receber.'}</small>
      {owes && onPay && <div className="mb-6"><button className="pn-btn !bg-white !text-[#0b1f1e]" onClick={pay} disabled={busy || !due.payOn} data-testid="pay-fee">{busy ? 'Abrindo o pagamento…' : `Pagar ${money(due.dueCents)}`}</button>{!due.payOn && <p className="mt-2 text-[14px] text-white/85">O pagamento pelo app ainda não está ligado. O ELO avisa você.</p>}{err && <p className="mt-2 text-[14px] font-semibold text-[#ffd0ca]" role="alert">{err}</p>}</div>}
      <dl><div><dt>Este mês, até agora</dt><dd>{money(running)}</dd></div><div><dt>{kind === 'escola' ? 'Aguardando' : 'Aguardando 30 dias'}</dt><dd>{money(waiting)}</dd></div><div><dt>Já recebido</dt><dd>{money(got)}</dd></div></dl></section>
    <section className="pn-card w5 grid content-start gap-5">{pix}
      {fee > 0 ? <div className="border-t border-border pt-5"><h2>{kind === 'empresa' ? 'Mensalidade da frota' : 'Mensalidade do app'}</h2><Rows max={fee} data={[{ label: 'Ganhos deste mês', value: Math.min(running, fee), detail: `de ${money(fee)}` }]} format={() => money(running)} />
        <p className="mt-3 text-[14.5px] text-muted-foreground" data-testid="fee-note">{missing ? `Com mais ${missing} ${missing === 1 ? 'criança' : 'crianças'} no plano anual, os ganhos do mês cobrem a mensalidade.` : 'Os ganhos deste mês já cobrem a mensalidade.'}</p></div>
        : <div className="border-t border-border pt-5"><h2>Como o dinheiro anda</h2><ol className="mt-2 grid list-decimal gap-1.5 pl-5 text-[14.5px] text-muted-foreground"><li>A família ou o motorista paga.</li><li>O valor da família espera 30 dias, caso haja desistência.</li><li>O mês fecha e vai para o seu Pix.</li></ol></div>}</section>
    {children}
    <section className="pn-card w7"><h2>Ganhos por mês</h2><Columns name="Ganhos por mês" height={180} format={money} data={chart.map(m => ({ label: monthLabel(m.month).slice(0, 3), title: monthLabel(m.month), value: m.earnedCents + m.waitingCents + m.runningCents }))} /></section>
    <section className="pn-card w5"><h2>De onde vem</h2>
      {drivers.length + people.length ? <div className="mt-2">{drivers.map((d, i) => <div key={`d${i}`} className="flex items-center gap-3 border-b border-border py-2.5 text-[15px] last:border-0"><span className="min-w-0 flex-1"><b className="block truncate">{d.name}</b><small className="text-[13px] text-muted-foreground">Motorista · {d.active ? `desde ${monthLabel(d.since)}` : 'pausado'}</small></span><b className="shrink-0">{list[0].driverSharePct === null ? 'A definir' : money(d.monthlyCents)}</b></div>)}
        {people.slice(0, all ? undefined : 5).map((p, i) => <div key={i} className="flex items-center gap-3 border-b border-border py-2.5 text-[15px] last:border-0"><span className="min-w-0 flex-1"><b className="block truncate">{p.name}</b><small className="text-[13px] text-muted-foreground">Família de {p.family} · {p.plan}{kind !== 'escola' && !p.bippedThisMonth ? ' · sem leitura no mês' : ''}</small></span><b className="shrink-0">{money(p.thisMonthCents)}</b></div>)}
        {people.length > 5 && <button className="pt-3 text-[14.5px] font-semibold text-primary" onClick={() => setAll(!all)} data-testid="all-people">{all ? 'Mostrar menos' : `Ver todas as ${people.length} crianças`}</button>}</div>
        : <p className="mt-2 text-[14.5px] text-muted-foreground">{kind === 'escola' ? 'Nenhum motorista ou família entrou pelo seu código ainda.' : 'Nenhuma família entrou pelo seu código ainda.'}</p>}</section>
    <section className="pn-card"><h2>Extrato</h2><div className="pn-scroll mt-2"><table className="pn-tb pn-stack"><thead><tr><th>Mês</th><th>Ganhos</th>{fee > 0 && <><th>Não rendeu</th><th>Mensalidade</th></>}<th>Resultado</th><th>Situação</th></tr></thead>
      <tbody>{months.filter((m, i) => !i || m.earnedCents || m.waitingCents || m.lostCents || m.feeCents || m.settledCents).slice(0, 24).map(m => { const gross = m.earnedCents + m.waitingCents + m.runningCents; return <tr key={m.month}><th scope="row">{monthLabel(m.month)}</th><td data-l="Ganhos">{money(gross)}</td>{fee > 0 && <><td data-l="Não rendeu">{money(m.lostCents)}</td><td data-l="Mensalidade">{m.feeCents ? `− ${money(m.feeCents)}` : money(0)}</td></>}<td data-l="Resultado"><b className={gross < m.feeCents ? 'text-destructive' : ''}>{signed(gross - m.feeCents)}</b></td><td data-l="Situação">{state(m)}</td></tr>; })}</tbody></table></div>
      {fee > 0 && <p className="mt-3 text-[14px] text-muted-foreground">“Não rendeu” é o mês em que a criança não embarcou com a pulseira no seu veículo.</p>}</section>
  </div>;
}
