import { useState } from 'react';
import { call, CopyButton, Empty, Head, HttpError, money, useLive } from '@/painel-ui';
import { acha, Busca, Dados, dia, Espera, Folha, zap, type H } from '@/gestao';
import { fmtPhone } from '@/ficha';

type Item = { childName: string; bandCode: string; onlyCard?: boolean; renew?: boolean };
type Pedido = { code: string; status: string; customerName: string; phone: string; email: string; items: Item[]; totalCents: number; origem: string | null; createdAt: string; paidAt: string | null };
type Loja = { orders: Pedido[]; kiwify: boolean; notices: { at: string; ok: boolean; text: string }[] };
/** Pagou, o plano está ativo. `paid`, `production` e `shipped` só existem em pedidos de 2026. */
const ST: Record<string, [string, string]> = { pending: ['Aguardando pagamento', 'at'], delivered: ['Pago', 'ok'], canceled: ['Cancelado', 'al'] };
const sit = (o: Pedido) => ST[o.status] ?? ST.delivered!, nova = (o: Pedido) => o.items.some(i => !i.renew), pago = (o: Pedido) => o.status !== 'pending' && o.status !== 'canceled';

export function PedidosTab({ headers, onDenied }: H) {
  const { data: d, reload } = useLive(() => call<Loja>('/loja/admin/pedidos', { headers }), 30_000, onDenied);
  const [f, setF] = useState('novos'), [q, setQ] = useState(''), [max, setMax] = useState(60), [cod, setCod] = useState<string | null>(null);
  if (!d) return <Espera />;
  const F: Record<string, [string, (o: Pedido) => boolean]> = { novos: ['planos novos', o => pago(o) && nova(o)], renova: ['renovações pagas', o => pago(o) && !nova(o)], pending: ['aguardando pagamento', o => o.status === 'pending'], canceled: ['cancelados', o => o.status === 'canceled'] };
  const lista = d.orders.filter(o => (q ? true : F[f][1](o)) && acha(q, o.code, o.customerName, o.email, o.phone, ...o.items.map(i => i.bandCode), ...o.items.map(i => i.childName))), ver = d.orders.find(o => o.code === cod);
  return <><Head title="Pedidos" text="Planos vendidos pelo site e pelo app." />
    <div className="pg-num">{Object.entries(F).map(([id, [t, fn]]) => <button type="button" key={id} className={f === id && !q ? 'on' : ''} aria-pressed={f === id} onClick={() => { setF(id); setQ(''); setMax(60); }} data-testid={`ped-${id}`}><b>{d.orders.filter(fn).length}</b><small>{t}</small></button>)}</div><Busca q={q} setQ={setQ} />
    <div className="pn-list">{lista.slice(0, max).map(o => <button type="button" key={o.code} className="pn-row" onClick={() => setCod(o.code)} data-testid="ped-linha"><span className="tx"><b>{o.customerName}</b><small>{[o.items.map(i => i.childName).filter(Boolean).join(', '), nova(o) ? null : 'Renovação', dia(o.paidAt ?? o.createdAt)].filter(Boolean).join(' · ')}</small></span><span className="rt max-sm:hidden"><b>{money(o.totalCents)}</b></span><span className={`pg-sit ${sit(o)[1]}`}>{sit(o)[0]}</span></button>)}{lista.length > max && <button className="pn-row justify-center font-semibold" onClick={() => setMax(max + 100)}>Mostrar mais ({lista.length - max})</button>}{!lista.length && <Empty title="Nenhum pedido aqui" text="Os pedidos aparecem aqui sozinhos." />}</div>
    {ver && <Detalhe key={ver.code} o={ver} headers={headers} onClose={() => setCod(null)} reload={reload} />}</>;
}

function Detalhe({ o, headers, onClose, reload }: { o: Pedido; headers: Record<string, string>; onClose: () => void; reload: () => unknown }) {
  const agora = ST[o.status] ? o.status : 'delivered', [st, setSt] = useState(agora), [erro, setErro] = useState(''), [busy, setBusy] = useState(false);
  const salva = async () => { if (st === 'delivered' && !confirm(`Marcar ${money(o.totalCents)} de ${o.customerName} como pago? O plano fica ativo na hora.`)) return; setBusy(true); setErro(''); try { await call(`/loja/admin/pedidos/${o.code}`, { method: 'PATCH', headers, body: JSON.stringify({ status: st }) }); await reload(); } catch (x) { setErro((x as Error).message); if (x instanceof HttpError && x.status === 409) await reload(); } finally { setBusy(false); } };
  return <Folha titulo={o.customerName} onClose={onClose}><p className="mt-2 flex flex-wrap items-center gap-3"><span className={`pg-sit ${sit(o)[1]}`}>{sit(o)[0]}</span><span className="text-[14px] text-muted-foreground">{o.code}</span></p>
    <Dados l={[['Valor', money(o.totalCents)], ['Pago em', dia(o.paidAt)], ['Celular', o.phone && fmtPhone(o.phone)], ['E-mail', o.email], ['Veio de', o.origem]]} />
    <h3>Crianças</h3>{o.items.filter(i => !i.onlyCard).map((i, n) => <div key={n} className="flex justify-between gap-3 border-t border-border py-2.5 text-[15px]"><b>{i.childName || 'Sem nome'}</b><span className="text-muted-foreground">{i.renew ? 'Renovação' : 'Plano novo'}</span></div>)}
    <h3>Mudar na mão</h3><div className="grid gap-2.5"><select className="pn-in w-full" value={st} onChange={x => setSt(x.target.value)} aria-label="Situação">{Object.entries(ST).map(([v, [l]]) => <option key={v} value={v}>{l}</option>)}</select><button className="pn-btn alt" disabled={busy || st === agora} onClick={() => void salva()} data-testid="ped-salvar">{busy ? 'Salvando…' : 'Salvar'}</button></div>{erro && <p className="pn-err mt-3" role="alert">{erro}</p>}
    <div className="mt-4 flex flex-wrap gap-2">{o.phone && <a className="pn-btn alt" target="_blank" rel="noreferrer" href={zap(o.phone)}>WhatsApp</a>}<CopyButton text={`${location.origin}/vendas/pedido?c=${o.code}`} label="Copiar link do pedido" /></div></Folha>;
}

/* ---------- Conexões ---------- */
const Selo = ({ ok, t }: { ok: boolean; t: string }) => <span className={`pg-sit ${ok ? 'ok' : ''}`}>{t}</span>;
export function ConexoesTab({ headers }: H) {
  return <><Head title="Conexões" text="O serviço que cobra as famílias. A chave fica guardada no servidor." /><div className="pn-grid items-start"><Kiwify headers={headers} /></div></>;
}
function Kiwify({ headers }: { headers: Record<string, string> }) {
  const { data: d, reload } = useLive(() => call<Loja>('/loja/admin/pedidos', { headers }), 60_000), [t, setT] = useState(''), [erro, setErro] = useState('');
  return <section className="pn-card w6"><div className="flex items-center justify-between gap-3"><h2>Kiwify</h2>{d && <Selo ok={d.kiwify} t={d.kiwify ? 'Ligada' : 'Desligada'} />}</div><p className="sub">Recebe os pagamentos e as renovações</p><form className="mt-3 grid gap-3" onSubmit={async e => { e.preventDefault(); setErro(''); try { await call('/loja/admin/kiwify', { method: 'PUT', headers, body: JSON.stringify({ token: t.trim() }) }); setT(''); await reload(); } catch (x) { setErro((x as Error).message); } }}><p className="text-[14.5px]">Na Kiwify, abra Apps, Webhooks, Criar webhook. Escolha o produto ELO Criança, marque todos os eventos e use este endereço:</p><div className="flex gap-2"><input className="pn-in min-w-0 flex-1 text-[13.5px]" readOnly value={`${location.origin}/api/loja/kiwify/webhook`} aria-label="Endereço do webhook" /><CopyButton text={`${location.origin}/api/loja/kiwify/webhook`} /></div><input className="pn-in w-full" type="password" autoComplete="off" placeholder={d?.kiwify ? 'Colar outro token' : 'Cole aqui o token do webhook'} aria-label="Token do webhook" value={t} onChange={e => setT(e.target.value)} />{erro && <p className="pn-err" role="alert">{erro}</p>}<button className="pn-btn" disabled={!t.trim()}>Salvar token</button></form>{!!d?.notices.length && <div className="mt-4">{d.notices.slice(0, 4).map((n, i) => <p key={i} className="border-t border-border py-2 text-[14px]">{dia(n.at)} · {!n.ok && <b>Conferir: </b>}{n.text}</p>)}</div>}</section>;
}
