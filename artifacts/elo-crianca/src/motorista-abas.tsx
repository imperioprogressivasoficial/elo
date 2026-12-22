import { useCallback, useEffect, useState } from 'react';
import { Carteira, Pix, type Due, type Statement as Extrato } from '@/carteira';
import { Desempenho } from '@/desempenho';
import { DriverOffer, ShareBox, type Statement } from '@/indique';
import { Head } from '@/painel-ui';
import { api } from '@/trajeto';

/** Resumo e carteira do motorista. Ficam em arquivo próprio para a tela da van abrir rápido no celular. */
type Wallet = { s: (Extrato & Statement) | null; company: string | null; pixKey: string | null; due: Due | null };

export function DriverSummary({ code }: { code: string }) { return <Desempenho who="motorista" load={d => api(`/driver/${code}/analise?dias=${d}`)} />; }

export function DriverWallet({ code, driverName }: { code: string; driverName: string }) {
  const [w, setW] = useState<Wallet | null>(null), [err, setErr] = useState('');
  const load = useCallback(() => Promise.all([api<Extrato & Statement>(`/driver/${code}/parceiro`), api<{ company: string | null; pixKey: string | null }>(`/driver/${code}/recebimento`), api<Due>(`/driver/${code}/mensalidade`)])
    .then(([s, r, due]) => { setW({ s: s.partner ? s : null, ...r, due }); setErr(''); }).catch(e => setErr((e as Error).message)), [code]);
  useEffect(() => { load(); }, [load]);
  const head = <Head title="Carteira" text={w?.s ? `Você recebe ${w.s.partner.sharePct}% da mensalidade de cada família que entrar pelo seu código.` : undefined} />;
  if (!w) return <>{head}{err ? <p className="pn-note" role="alert">{err}</p> : <div className="skeleton h-[50dvh] rounded-[22px]" />}</>;
  if (!w.s) return <>{head}<div className="mx-auto max-w-xl"><DriverOffer code={code} driverName={driverName} onDone={load} /></div></>;
  const pay = async () => { const r = await api<{ checkoutUrl: string | null }>(`/driver/${code}/mensalidade`, { method: 'POST' }); if (!r.checkoutUrl) throw new Error('O pagamento não abriu. Tente de novo em instantes.'); window.location.href = r.checkoutUrl; };
  const pix = w.company ? <div><h2>Quem recebe</h2><p className="mt-2 text-[15px]">Os ganhos deste veículo vão para <b>{w.company}</b>.</p></div>
    : <Pix value={w.pixKey} onSave={async pixKey => { const r = await api<{ pixKey: string }>(`/driver/${code}/recebimento`, { method: 'PUT', body: JSON.stringify({ pixKey }) }); setW(x => x && { ...x, pixKey: r.pixKey }); }} />;
  return <>{head}<Carteira kind="motorista" list={[w.s]} pix={pix} due={w.due} onPay={w.company ? undefined : pay}><section className="pn-card" data-testid="driver-share"><h2 className="mb-3">Convide as famílias</h2><ShareBox s={w.s} /></section></Carteira></>;
}
