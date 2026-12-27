import { useCallback, useEffect, useState } from 'react';
import { Check, ChevronRight, Clock3, Eye, EyeOff } from 'lucide-react';
import { useLocation } from 'wouter';
import { type Due, type Statement as Extrato } from '@/carteira';
import { Desempenho } from '@/desempenho';
import { proximoBrinde, type Equipe } from '@/equipe';
import { Folha } from '@/folha';
import { fmtPhone } from '@/ficha';
import { Columns } from '@/graficos';
import { type Statement } from '@/indique';
import { EnviarConvite } from '@/convite-envio';
import { Field } from '@/components/elo-ui';
import { Titulo } from '@/motorista-telas';
import { Obj } from '@/objetos';
import { money, monthLabel } from '@/painel-ui';
import { CartaoConta, Comprovante, useConta } from '@/receber';
import { tocar } from '@/som';
import { api } from '@/trajeto';

type Mes = Extrato['months'][number];
/** Números e carteira do motorista. Ficam em arquivo próprio para a tela da van abrir rápido no celular. */
type Sem = { partner: null; feeCents: number; sharePct: number; perChildCents: number };
type Wallet = { s: (Extrato & Statement) | null; sem: Sem | null; company: string | null; due: Due | null };

export function DriverSummary({ code }: { code: string }) { return <Desempenho who="motorista" load={d => api(`/driver/${code}/analise?dias=${d}`)} />; }

export function DriverWallet({ code, driverName, fone, oculto, onOculto, equipe }: { code: string; driverName: string; fone?: string | null; oculto: boolean; onOculto: () => void; equipe: Equipe }) {
  const [w, setW] = useState<Wallet | null>(null), [err, setErr] = useState(''), [ativar, setAtivar] = useState(() => new URLSearchParams(window.location.search).has('ligar')), [todas, setTodas] = useState(false), [prova, setProva] = useState<Mes | null>(null);
  const load = useCallback(() => Promise.all([api<(Extrato & Statement) | Sem>(`/driver/${code}/parceiro`), api<{ company: string | null }>(`/driver/${code}/recebimento`), api<Due>(`/driver/${code}/mensalidade`)])
    .then(([s, r, due]) => { setW({ s: s.partner ? s as Extrato & Statement : null, sem: s.partner ? null : s as Sem, ...r, due }); setErr(''); }).catch(e => setErr((e as Error).message)), [code]);
  useEffect(() => { load(); equipe.load(); }, [load]); // eslint-disable-line react-hooks/exhaustive-deps
  const { c: conta } = useConta(api, `/driver/${code}`, !!w && !w.company), [, vai] = useLocation();
  if (!w) return <div className="dv-col larga"><Titulo t="Carteira" />{err ? <p className="dv-nota" role="alert">{err}</p> : <div className="skeleton h-[50dvh] rounded-[28px]" />}</div>;
  const s = w.s, fee = s?.partner.monthlyFeeCents ?? w.sem?.feeCents ?? 0, cada = s?.perChildCents ?? w.sem?.perChildCents ?? 0, pct = s?.partner.sharePct ?? w.sem?.sharePct ?? 0;
  const mes = s?.thisMonth.runningCents ?? 0, meses = s?.months ?? [], espera = meses.reduce((n, m) => n + m.waitingCents, 0), pago = meses.reduce((n, m) => n + Math.max(0, m.settledCents ?? 0), 0);
  const falta = cada && fee > mes ? Math.ceil((fee - mes) / cada) : 0, brinde = proximoBrinde(equipe.kit), ver = (c: number) => (oculto ? 'R$\u00a0••••' : money(c)), saldo = s?.balanceCents ?? 0;
  const gente = [...(s?.people ?? [])].sort((a, b) => b.thisMonthCents - a.thisMonthCents), extrato = meses.filter((m, i) => !i || m.earnedCents || m.waitingCents || m.lostCents || m.feeCents || m.settledCents).slice(0, 12);
  const dia = (d?: string | null) => d ? d.slice(8) + '/' + d.slice(5, 7) : '', fecha = meses[0]?.fechaEm, semTaxa = !!s && fee > 0 && !s.thisMonth.feeCents;
  const estado = (m: Extrato['months'][number]) => (m.month === meses[0]?.month ? 'Em andamento' : m.settledCents !== null && m.pendingCents ? (m.pendingCents > 0 ? 'Ajuste a receber' : 'Ajuste a descontar') : m.settledCents !== null ? (m.settledCents < 0 ? 'Mensalidade paga' : m.settledCents > 0 ? 'Pago no Pix' : 'Acertado') : m.waitingCents ? `Livre a partir de ${dia(m.fechaEm)}` : m.netCents < 0 ? 'A pagar' : m.netCents > 0 ? 'A receber' : 'Sem valor');
  return <div className="dv-col larga" data-testid="carteira"><Titulo t="Carteira" />
    <section className="dv-saldo"><div className="flex items-center justify-between gap-3"><small>{saldo < 0 ? 'Mensalidade em aberto' : 'Ganhos deste mês'}</small><button onClick={onOculto} aria-label={oculto ? 'Mostrar valores' : 'Esconder valores'} data-testid="saldo-olho">{oculto ? <EyeOff size={20} /> : <Eye size={20} />}</button></div>
      <strong data-testid="saldo">{saldo < 0 ? ver(-saldo) : ver(mes)}</strong>
      <p>{!s ? (w.company ? `Cada criança que entrar pelo código deste veículo rende ${pct}% da mensalidade para ${w.company}.` : `Você ganha ${pct}% da mensalidade de cada criança que entrar pelo seu código.`) : saldo < 0 ? (w.company ? 'Sai dos próximos ganhos deste veículo.' : 'Sai dos seus próximos ganhos. Você não precisa pagar agora.') : saldo > 0 ? <>Mais <b>{ver(saldo)}</b> de meses fechados vão para {w.company ?? 'o seu Pix'}.</> : mes > 0 && fecha ? <>Vai para {w.company ?? 'o seu Pix'} a partir de <b>{dia(fecha)}</b>.</> : `Quando o mês fecha, o valor vai para ${w.company ?? 'o seu Pix'}.`}</p>
      {!s ? <button className="dv-saldo-b" onClick={() => setAtivar(true)} data-testid="button-referral-open">{w.company ? 'Ativar o código' : 'Quero meu código'}<ChevronRight size={19} /></button>
        : <dl><div><dt>Esperando, meses anteriores</dt><dd>{ver(espera)}</dd></div><div><dt>Já recebido</dt><dd>{ver(pago)}</dd></div></dl>}</section>
    <div className="dv-nums"><div><b>{s?.families ?? 0}</b><small>{s?.families === 1 ? 'família sua' : 'famílias suas'}</small></div><div><b>{s?.activeThisMonth ?? 0}</b><small>{s?.activeThisMonth === 1 ? 'rendeu' : 'renderam'} neste mês</small></div><div><b>{money(cada)}</b><small>por criança, todo mês</small></div></div>
    {!w.company && <CartaoConta c={conta} onAbre={() => vai(`/motorista/${code}/receber`)} />}
    <div className="dv-metas">{fee > 0 && (semTaxa ? <Meta obj="plano" t="Neste mês você não paga o app" s={`A mensalidade de ${money(fee)} começa no mês que vem e sai dos seus ganhos. Se faltar, a diferença passa para o mês seguinte`} parte={mes} de={fee} /> : <Meta obj="plano" t={falta ? `Faltam ${falta} ${falta === 1 ? 'criança' : 'crianças'} para o app se pagar` : 'O app já se pagou neste mês'} s={`${money(Math.min(mes, fee))} de ${money(fee)} da mensalidade do app`} parte={mes} de={fee} />)}
      {brinde && <Meta obj="indique" t={brinde.nome} s={brinde.texto} parte={brinde.conta} de={brinde.meta} passos />}</div>
    {s && <section className="dv-codigo" data-testid="driver-share"><h2 className="dv-h !mb-4 !mt-0">Convide as famílias</h2><EnviarConvite code={code} /></section>}
    {s && meses.some(m => m.earnedCents + m.waitingCents + m.runningCents > 0) && <section className="dv-codigo"><h2 className="dv-h !mb-3 !mt-0">Mês a mês</h2><Columns name="Ganhos por mês" height={170} format={money} data={[...meses].reverse().slice(-12).map(m => ({ label: monthLabel(m.month).slice(0, 3), title: monthLabel(m.month), value: m.earnedCents + m.waitingCents + m.runningCents }))} /></section>}
    {s && <section><h2 className="dv-h">Famílias</h2>{gente.length ? <div className="dv-seg">{gente.slice(0, todas ? undefined : 6).map((p, i) => <div key={i} className="dv-seg-i"><span className="dv-letra">{p.name.slice(0, 1)}</span><span className="min-w-0 flex-1"><b className="truncate">{p.name}</b><small className="truncate">Família de {p.family}{p.bippedThisMonth ? '' : ' · sem embarque no mês'}</small></span><strong>{ver(p.thisMonthCents)}</strong></div>)}</div> : <div className="dv-vazio curto"><img src="/objetos/indique.webp" alt="" /><p>Quem assinar pelo seu convite aparece aqui, com quanto rende por mês.</p></div>}
      {gente.length > 6 && <button className="pil mt-3" onClick={() => setTodas(!todas)} data-testid="all-people">{todas ? 'Mostrar menos' : `Ver as ${gente.length} crianças`}</button>}</section>}
    {s && <section><h2 className="dv-h">Extrato</h2><div className="dv-seg">{extrato.map(m => { const bruto = m.earnedCents + m.waitingCents + m.runningCents, liq = bruto - m.feeCents; const pg = !!m.pago && (m.settledCents ?? 0) > 0; return <button type="button" key={m.month} className={`rc-l ${pg ? 'pago' : ''}`} disabled={!pg} onClick={() => setProva(m)} data-testid={`extrato-${m.month}`}><i>{pg ? <Check size={17} strokeWidth={3} /> : <Clock3 size={17} />}</i><span className="min-w-0 flex-1"><b className="block text-[16px] capitalize tracking-tight">{monthLabel(m.month)}</b><small>{estado(m)}{m.feeCents ? ` · app ${money(m.feeCents)}` : ''}</small></span><strong className={`text-[16px] tabular-nums ${liq < 0 ? 'text-destructive' : ''}`}>{oculto ? ver(0) : liq < 0 ? `− ${money(-liq)}` : money(liq)}</strong>{pg && <ChevronRight size={18} className="-ml-1.5 opacity-45" />}</button>; })}</div></section>}
    {w.company && <section className="dv-codigo">{<><h2 className="dv-h !mb-1 !mt-0">Quem recebe</h2><p className="dv-nota">Os ganhos deste veículo vão para {w.company}.</p></>}</section>}
    <section><h2 className="dv-h">{w.company ? 'Como funciona' : 'Como você recebe'}</h2><ol className="dv-passos"><li><b>A família entra pelo seu convite</b><small>Ela paga a mensalidade direto para o ELO.</small></li><li><b>A criança embarca com você</b><small>Com o trajeto iniciado. Um embarque no mês já conta.</small></li><li><b>{w.company ? `O mês fecha e vai para ${w.company}` : 'O mês fecha e cai no Pix'}</b><small>Cada pagamento espera 30 dias, caso a família desista. A data aparece no alto desta tela.</small></li></ol></section>
    {prova?.pago && <Comprovante mes={prova.month} cents={prova.settledCents ?? 0} pago={prova.pago} onClose={() => setProva(null)} />}
    {ativar && <Ativar code={code} nome={driverName} fone={fone ?? ''} fee={fee} empresa={w.company} onClose={() => setAtivar(false)} onFeito={() => { void load(); equipe.load(); if (!w.company) vai(`/motorista/${code}/convidar`); }} />}
  </div>;
}
const guardado = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
function Meta({ obj, t, s, parte, de, passos }: { obj: 'plano' | 'indique'; t: string; s: string; parte: number; de: number; passos?: boolean }) {
  return <section className="dv-meta"><span className="dv-peca-i"><Obj nome={obj} /></span><div className="min-w-0 flex-1"><b>{t}</b><small>{s}</small>{passos && de <= 12 ? <span className="dv-passo" aria-hidden="true">{Array.from({ length: de }, (_, i) => <i key={i} className={i < parte ? 'on' : ''} />)}</span> : <span className="dv-barra" aria-hidden="true"><i style={{ width: `${de ? Math.min(100, (parte / de) * 100) : 0}%` }} /></span>}</div></section>;
}
function Ativar({ code, nome, fone, fee, empresa, onClose, onFeito }: { code: string; nome: string; fone: string; fee: number; empresa: string | null; onClose: () => void; onFeito: () => void }) {
  const [f, setF] = useState({ name: nome, phone: fmtPhone(fone) }), [erro, setErro] = useState(''), [busy, setBusy] = useState(false);
  // Veio da página de vendas com o código já gerado, ou pelo convite de uma escola.
  const [veio, setVeio] = useState(() => (empresa ? null : guardado('elo.ganhos')?.includes('.') ? guardado('elo.ganhos') : null)), pede = !empresa && !veio;
  return <Folha titulo="Seu código de ganhos" onClose={onClose} test="folha-ganhos">{fechar => <form className="space-y-4" onSubmit={async e => { e.preventDefault(); setBusy(true); setErro(''); try { await api(`/driver/${code}/parceiro`, { method: 'POST', body: JSON.stringify(veio ? { ganhos: veio } : { ...f, escola: guardado('elo.escola') ?? undefined }) }); try { localStorage.removeItem('elo.ganhos'); localStorage.removeItem('elo.escola'); } catch { /* bloqueado */ } tocar('sucesso'); onFeito(); fechar(); } catch (x) { setErro((x as Error).message); setBusy(false); } }}>
    {pede ? <><Field label="Nome completo" autoComplete="name" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} data-testid="input-referral-name" /><Field label="Celular com DDD" type="tel" inputMode="tel" autoComplete="tel" value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} data-testid="input-referral-phone" /></> : empresa ? <p className="text-[16.5px]">Os ganhos deste veículo vão para <b>{empresa}</b>.</p> : <div><p className="text-[16.5px]">Você já tem o código <b>{veio!.split('.')[0]}</b>. Ele passa a valer neste veículo.</p><button type="button" className="mt-3 text-[15px] font-semibold underline underline-offset-4" onClick={() => setVeio(null)}>Gerar outro</button></div>}
    <p className="dv-nota">O app custa {money(fee)} por mês, a partir do mês que vem, e sai dos seus ganhos. Se eles não cobrirem, a diferença fica para os próximos: você não paga nada agora.</p>{erro && <p className="text-[15px] font-semibold text-destructive" role="alert">{erro}</p>}
    <button className="fol-b" disabled={busy} data-testid="button-referral-activate">{busy ? 'Aguarde…' : veio ? 'Usar este código' : empresa ? 'Ativar o código' : 'Gerar meu código'}</button></form>}</Folha>;
}
