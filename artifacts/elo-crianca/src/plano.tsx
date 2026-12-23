import { useEffect, useState } from 'react';
import { Check, Receipt } from 'lucide-react';
import { Button, Card, PageHeader } from '@/components/elo-ui';
import { api, Face, type Kid } from '@/trajeto';

type State = 'ativo' | 'vencendo' | 'vencido' | 'sem';
type Plano = { prices: { primeiro: number; mensal: number }; children: { id: number; name: string; photoUrl: string | null; state: State; auto: boolean; plan: string | null; until: string | null; days: number | null }[]; payments: { code: string; at: string; cents: number; method: string | null; receiptUrl: string | null }[] };
export const real = (cents: number) => `R$\u00a0${(cents / 100).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;
const day = (iso: string) => new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'America/Bahia' }).format(new Date(iso));
const CHIP: Record<State, [string, string]> = { ativo: ['Em dia', 'bg-[#dff6f1] text-[#0b5f57]'], vencendo: ['Vence logo', 'bg-[#fff0cf] text-[#7a4b00]'], vencido: ['Venceu', 'bg-[#fde4e1] text-[#8f1d13]'], sem: ['Sem plano', 'bg-foreground/[.07]'] };
/** Cobrança automática: se a data passou e o aviso da Kiwify ainda não chegou, o pagamento está em confirmação. */
const chip = (c: { auto: boolean; state: State }) => (!c.auto ? CHIP[c.state] : c.state === 'vencido' ? ['Confirmando', CHIP.vencendo[1]] : CHIP.ativo);
const METHOD: Record<string, string> = { pix: 'Pix', credit_card: 'Cartão' };

export function PlanoPage({ AppShell }: { AppShell: React.ComponentType<{ children: React.ReactNode }> }) {
  const [d, setD] = useState<Plano | null>(null); const [pick, setPick] = useState<number[]>([]);
  const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [wait, setWait] = useState('');
  useEffect(() => { api<Plano>('/plano').then(r => { setD(r); const due = r.children.filter(c => !c.auto && (c.state === 'vencendo' || c.state === 'vencido')); setPick(due.map(c => c.id)); }).catch(e => setError((e as Error).message)); }, []);
  const pay = async () => { setBusy(true); setError(''); try { const r = await api<{ code: string; checkoutUrl: string | null }>('/plano/renovar', { method: 'POST', body: JSON.stringify({ childIds: pick }) }); if (r.checkoutUrl) window.location.href = r.checkoutUrl; else setWait(r.code); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } };
  const autoOnly = !!d?.children.some(c => c.auto) && !d.children.some(c => c.state !== 'sem' && !c.auto);
  const total = d ? d.prices.mensal * pick.length : 0;
  return <AppShell><div className="stagger"><PageHeader title="Plano" description="Situação de cada criança, renovação e pagamentos." />
    {!d ? (error ? <p className="font-semibold text-destructive">{error}</p> : <div className="skeleton h-72 rounded-[22px]" />) : <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_400px]">
      <div className="space-y-5">
        <div className="group-ios">{d.children.map(c => { const can = c.state !== 'sem' && !c.auto, on = pick.includes(c.id); return <div key={c.id} className="flex items-center gap-3.5 px-4 py-3.5" data-testid={`plano-${c.id}`}><Face kid={{ id: c.id, name: c.name, photoUrl: c.photoUrl } as Kid} size={46} /><span className="min-w-0 flex-1"><b className="block truncate text-[16.5px]">{c.name}</b><small className="block text-[14px] text-muted-foreground">{c.until ? `${c.auto ? (c.state === 'vencido' ? 'Cobrança de' : 'Renova sozinho em') : c.state === 'vencido' ? 'Venceu em' : 'Até'} ${day(c.until)}` : `${real(d.prices.primeiro)} no 1º mês, com a pulseira`}</small></span><span className={`shrink-0 rounded-full px-3 py-1.5 text-[13px] font-semibold ${chip(c)[1]}`}>{chip(c)[0]}</span>{can ? <button role="checkbox" aria-checked={on} aria-label={`Renovar ${c.name}`} onClick={() => setPick(on ? pick.filter(x => x !== c.id) : [...pick, c.id])} className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg border-2 ${on ? 'border-[#12a392] bg-[#12a392] text-white' : 'border-foreground/25'}`}>{on && <Check size={17} strokeWidth={3} />}</button> : c.auto ? null : <a href="/vendas/carrinho" className="shrink-0 text-[14.5px] font-semibold underline">Pedir</a>}</div>; })}{!d.children.length && <p className="px-4 py-6 text-[15.5px] text-muted-foreground">Cadastre a criança para ver o plano dela aqui.</p>}</div>
        <Card><h2 className="mb-1 text-[19px] font-bold tracking-[-.02em]">Pagamentos</h2>{d.payments.map(p => <div key={p.code} className="flex items-center gap-3 border-b border-foreground/10 py-3 last:border-0"><Receipt size={19} className="shrink-0 text-muted-foreground" /><span className="min-w-0 flex-1 text-[15px]"><b>{real(p.cents)}</b> <span className="text-muted-foreground">{day(p.at)}{p.method && METHOD[p.method] ? ` · ${METHOD[p.method]}` : ''}</span></span>{p.receiptUrl && <a href={p.receiptUrl} target="_blank" rel="noreferrer" className="text-[14.5px] font-semibold underline">Recibo</a>}</div>)}{!d.payments.length && <p className="py-2 text-[15px] text-muted-foreground">Nenhum pagamento ainda.</p>}</Card>
      </div>
      <Card><h2 className="text-[19px] font-bold tracking-[-.02em]">{autoOnly ? 'Cobrança automática' : 'Renovar'}</h2>{autoOnly ? <p className="mt-3 text-[15.5px] text-muted-foreground" data-testid="plano-auto">A Kiwify cobra na data e o plano continua. Você não precisa fazer nada. Para trocar o cartão ou cancelar, use o e-mail da compra.</p> : wait ? <p className="mt-3 text-[15.5px]" role="status" data-testid="plano-pedido">Pedido <b>{wait}</b> criado. O ELO entra em contato para combinar o pagamento.</p> : <>
        <div className="mt-3 flex items-baseline justify-between gap-3 rounded-2xl bg-foreground/[.06] px-4 py-3.5"><span className="text-[15.5px]">Por criança, todo mês</span><b className="whitespace-nowrap text-[19px] tracking-[-.02em]">{real(d.prices.mensal)}</b></div>
        <p className="mt-4 text-[14.5px] text-muted-foreground">{pick.length ? 'O novo período começa quando o atual termina. Você não perde nenhum dia.' : 'Escolha quem vai renovar. Depois a cobrança é automática.'}</p>
        {error && <p className="mt-3 text-[15px] font-semibold text-destructive" role="alert">{error}</p>}
        <Button className="mt-4 w-full !py-3.5 !text-[16px]" disabled={!pick.length || busy} onClick={pay} data-testid="plano-pagar">{busy ? 'Aguarde…' : pick.length ? `Pagar ${real(total)}` : 'Pagar'}</Button></>}</Card>
    </div>}
  </div></AppShell>;
}
