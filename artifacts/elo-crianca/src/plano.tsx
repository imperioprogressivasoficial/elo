import { useEffect, useState } from 'react';
import { Check, Receipt } from 'lucide-react';
import { Button, Card, PageHeader } from '@/components/elo-ui';
import { tocar } from '@/som';
import { api, Face, type Kid } from '@/trajeto';

type State = 'ativo' | 'vencendo' | 'vencido' | 'sem';
export type Plano = { /** Planos pagos no site que ainda não foram para nenhuma criança. */ sobrando: number; prices: { mensal: number }; children: { id: number; name: string; photoUrl: string | null; state: State; auto: boolean; late?: boolean; plan: string | null; until: string | null; days: number | null }[]; payments: { code: string; at: string; cents: number; method: string | null; receiptUrl: string | null }[] };
export const real = (cents: number) => `R$\u00a0${(cents / 100).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;
const day = (iso: string) => new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'America/Bahia' }).format(new Date(iso));
const CHIP: Record<State, [string, string]> = { ativo: ['Em dia', 'bg-[#dff6f1] text-[#0b5f57]'], vencendo: ['Vence logo', 'bg-[#fff0cf] text-[#7a4b00]'], vencido: ['Venceu', 'bg-[#fde4e1] text-[#8f1d13]'], sem: ['Sem plano', 'bg-foreground/[.07]'] };
/** Cobrança automática: se a data passou e o aviso da Kiwify ainda não chegou, o pagamento está em confirmação. */
const chip = (c: { auto: boolean; late?: boolean; state: State }) => (c.late ? ['Em aberto', CHIP.vencendo[1]] : !c.auto ? CHIP[c.state] : c.state === 'vencido' ? ['Confirmando', CHIP.vencendo[1]] : CHIP.ativo);
const METHOD: Record<string, string> = { pix: 'Pix', credit_card: 'Cartão' };

/** Quem indicou: o convite que a família abriu ou o endereço desta página. */
const indicou = () => new URLSearchParams(window.location.search).get('ref') ?? (() => { try { return localStorage.getItem('elo.ref'); } catch { return null; } })() ?? undefined;
/** Abre o pagamento das crianças escolhidas. Devolve o código do pedido quando o pagamento é combinado depois. */
export async function assina(childIds: number[]) {
  const r = await api<{ code: string; checkoutUrl: string | null }>('/plano/renovar', { method: 'POST', body: JSON.stringify({ childIds, ref: indicou() }) });
  if (r.checkoutUrl) window.location.href = r.checkoutUrl;
  return r.checkoutUrl ? null : r.code;
}
/** Plano pago no site com um nome que não bate com nenhuma criança: a família diz de quem é. */
export function DeQuem({ d, onFeito }: { d: Plano; onFeito: () => void }) {
  const sem = d.children.filter(c => c.state === 'sem' || c.state === 'vencido'), [erro, setErro] = useState('');
  if (!d.sobrando || !sem.length) return null;
  return <div className="rounded-[22px] bg-[#04C6BF]/14 p-4" data-testid="plano-de-quem"><b className="block text-[17px] tracking-[-.015em]">{d.sobrando === 1 ? 'Você já pagou um plano. De quem ele é?' : `Você já pagou ${d.sobrando} planos. De quem é o próximo?`}</b><div className="mt-3 flex flex-wrap gap-2">{sem.map(c => <button key={c.id} type="button" className="flex min-h-[48px] items-center gap-2.5 rounded-full bg-card py-1.5 pl-1.5 pr-4 text-[16px] font-semibold" onClick={() => { setErro(''); api('/plano/usar', { method: 'POST', body: JSON.stringify({ childId: c.id }) }).then(() => { tocar('sucesso'); onFeito(); }).catch(e => setErro((e as Error).message)); }} data-testid={`plano-usar-${c.id}`}><Face kid={{ id: c.id, name: c.name, photoUrl: c.photoUrl } as Kid} size={36} />{c.name}</button>)}</div>{erro && <p className="mt-3 text-[15px] font-semibold text-destructive" role="alert">{erro}</p>}</div>;
}

export function PlanoPage({ AppShell }: { AppShell: React.ComponentType<{ children: React.ReactNode }> }) {
  const [d, setD] = useState<Plano | null>(null); const [pick, setPick] = useState<number[]>([]);
  const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [wait, setWait] = useState('');
  const carrega = () => { api<Plano>('/plano').then(r => { setD(r); setPick(r.children.filter(c => !c.auto && !c.late && c.state !== 'ativo').slice(0, 3).map(c => c.id)); }).catch(e => setError((e as Error).message)); };
  useEffect(carrega, []);
  const pay = async () => { setBusy(true); setError(''); try { const r = await assina(pick); if (r) setWait(r); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } };
  const aberto = !!d?.children.some(c => c.late), nova = !!d?.children.some(c => pick.includes(c.id) && c.state === 'sem');
  const autoOnly = !!d?.children.some(c => c.auto) && !d.children.some(c => !c.auto && !c.late);
  // Próxima cobrança automática: a data mais perto e a soma das crianças dela.
  const datas = (d?.children ?? []).filter(c => c.auto && c.until).map(c => c.until!.slice(0, 10)).sort(), proxima = d && datas.length ? { em: d.children.find(c => c.auto && c.until?.startsWith(datas[0]))!.until!, cents: d.prices.mensal * datas.filter(x => x === datas[0]).length } : null;
  const total = d ? d.prices.mensal * pick.length : 0;
  return <AppShell><div className="stagger"><PageHeader title="Plano" description="Um plano por criança. Você não compra nenhum aparelho." />
    {!d ? (error ? <p className="font-semibold text-destructive">{error}</p> : <div className="skeleton h-72 rounded-[22px]" />) : <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_400px]">
      <div className="space-y-5"><DeQuem d={d} onFeito={carrega} />
        <div className="group-ios">{d.children.map(c => { const can = !c.auto && !c.late, on = pick.includes(c.id); return <div key={c.id} className="flex items-center gap-3.5 px-4 py-3.5" data-testid={`plano-${c.id}`}><Face kid={{ id: c.id, name: c.name, photoUrl: c.photoUrl } as Kid} size={46} /><span className="min-w-0 flex-1"><b className="block truncate text-[16.5px]">{c.name}</b><small className="block text-[14px] text-muted-foreground">{c.until ? `${c.auto ? (c.state === 'vencido' ? 'Cobrança de' : 'Renova sozinho em') : c.late ? 'Pagamento em aberto desde' : c.state === 'vencido' ? 'Venceu em' : 'Até'} ${day(c.until)}` : `${real(d.prices.mensal)} por mês`}</small></span><span className={`shrink-0 rounded-full px-3 py-1.5 text-[13px] font-semibold ${chip(c)[1]}`}>{chip(c)[0]}</span>{can ? <button role="checkbox" aria-checked={on} aria-label={`${c.state === 'sem' ? 'Ativar' : 'Renovar'} ${c.name}`} onClick={() => setPick(on ? pick.filter(x => x !== c.id) : [...pick, c.id])} className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg border-2 ${on ? 'border-[#12a392] bg-[#12a392] text-white' : 'border-foreground/25'}`}>{on && <Check size={17} strokeWidth={3} />}</button> : null}</div>; })}{!d.children.length && <p className="px-4 py-6 text-[15.5px] text-muted-foreground">Cadastre a criança para ver o plano dela aqui.</p>}</div>
        <Card><h2 className="mb-1 text-[19px] font-bold tracking-[-.02em]">Pagamentos</h2>{d.payments.map(p => <div key={p.code} className="flex items-center gap-3 border-b border-foreground/10 py-3 last:border-0"><Receipt size={19} className="shrink-0 text-muted-foreground" /><span className="min-w-0 flex-1 text-[15px]"><b>{real(p.cents)}</b> <span className="text-muted-foreground">{day(p.at)}{p.method && METHOD[p.method] ? ` · ${METHOD[p.method]}` : ''}</span></span>{p.receiptUrl && <a href={p.receiptUrl} target="_blank" rel="noreferrer" className="text-[14.5px] font-semibold underline">Recibo</a>}</div>)}{!d.payments.length && <p className="py-2 text-[15px] text-muted-foreground">Nenhum pagamento ainda.</p>}</Card>
      </div>
      <Card>{aberto && <div className="mb-5 rounded-2xl bg-[#fff0cf] px-4 py-3.5 text-[15px] text-[#5e3a00]" role="status" data-testid="plano-atrasado"><b className="block text-[16px]">O pagamento deste mês não passou</b>Abra o e-mail da Kiwify e pague pelo link. O plano volta sozinho.</div>}<h2 className="text-[19px] font-bold tracking-[-.02em]">{autoOnly ? 'Cobrança automática' : nova ? 'Ativar o plano' : 'Renovar'}</h2>{autoOnly ? <p className="mt-3 text-[15.5px] text-muted-foreground" data-testid="plano-auto">{proxima && <><b className="block text-[17px] text-foreground">{real(proxima.cents)} em {day(proxima.em)}</b></>}No cartão, a cobrança acontece sozinha. Pagou no Pix? Perto da data, veja o e-mail da Kiwify. <a href="/ajuda" className="font-semibold text-foreground underline" data-testid="plano-cancelar">Trocar o cartão ou cancelar</a></p> : wait ? <p className="mt-3 text-[15.5px]" role="status" data-testid="plano-pedido">Pedido <b>{wait}</b> criado. O ELO entra em contato para combinar o pagamento.</p> : <>
        <div className="mt-3 flex items-baseline justify-between gap-3 rounded-2xl bg-foreground/[.06] px-4 py-3.5"><span className="text-[15.5px]">Por criança, todo mês</span><b className="whitespace-nowrap text-[19px] tracking-[-.02em]">{real(d.prices.mensal)}</b></div>
        <p className="mt-4 text-[14.5px] text-muted-foreground">{!pick.length ? 'Marque a criança na lista.' : nova ? 'Com o plano ativo, você recebe os avisos e vê o transporte no mapa. Cancele quando quiser.' : 'O novo período começa quando o atual termina. Você não perde nenhum dia.'}</p>
        {error && <p className="mt-3 text-[15px] font-semibold text-destructive" role="alert">{error}</p>}
        <Button className="mt-4 w-full !py-3.5 !text-[16px]" disabled={!pick.length || busy} onClick={pay} data-testid="plano-pagar">{busy ? 'Aguarde…' : pick.length ? `Pagar ${real(total)}` : 'Pagar'}</Button></>}</Card>
    </div>}
  </div></AppShell>;
}
