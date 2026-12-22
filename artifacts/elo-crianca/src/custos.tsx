import { useEffect, useMemo, useState } from 'react';
import { call, Empty, Head, money } from '@/painel-ui';
import { fmtPhone } from '@/ficha';

/* ---------- Brindes e envios ---------- */
type Address = { name: string; phone: string; cep: string; street: string; number: string; complement: string; neighborhood: string; city: string; state: string; size?: string };
type Kits = { rules: { adesivoMeta: number; kitMeta: number | null; itens: string[] }; kits: { id: number; level: 'adesivo' | 'kit'; status: string; driverName: string; address: Address; trackingCode: string | null; createdAt: string }[]; drivers: { id: number; driverName: string; org: string | null; families: number; badge: string | null }[] };

export function KitsTab({ headers }: { headers: Record<string, string> }) {
  const [d, setD] = useState<Kits | null>(null); const [f, setF] = useState({ adesivoMeta: '', kitMeta: '', itens: '' }); const [msg, setMsg] = useState(''); const [error, setError] = useState('');
  const load = () => call<Kits>('/admin/kits', { headers }).then(r => { setD(r); setF({ adesivoMeta: String(r.rules.adesivoMeta), kitMeta: r.rules.kitMeta === null ? '' : String(r.rules.kitMeta), itens: r.rules.itens.join(', ') }); }).catch(e => setError((e as Error).message));
  useEffect(() => { load(); }, []);
  const save = async (e: React.FormEvent) => { e.preventDefault(); setMsg(''); setError(''); try { await call('/admin/kit-regras', { method: 'PUT', headers, body: JSON.stringify({ adesivoMeta: Number(f.adesivoMeta), kitMeta: f.kitMeta ? Number(f.kitMeta) : null, itens: f.itens.split(',') }) }); setMsg('Metas salvas.'); load(); } catch (err) { setError((err as Error).message); } };
  const send = async (id: number) => { const code = prompt('Código de rastreio (pode deixar em branco)'); if (code === null) return; try { await call(`/admin/kits/${id}`, { method: 'PATCH', headers, body: JSON.stringify({ sent: true, trackingCode: code }) }); load(); } catch (err) { setError((err as Error).message); } };
  if (!d) return error ? <p className="pn-err">{error}</p> : <div className="skeleton h-72 rounded-[22px]" />;
  const wait = d.kits.filter(k => k.status !== 'enviado').length;
  return <><Head title="Brindes" text={wait ? `${wait} para enviar` : 'Nada para enviar agora'} />
    <div className="grid items-start gap-4 lg:grid-cols-[380px_1fr]">
      <form className="pn-card grid gap-3" onSubmit={save}><h2>Metas do motorista</h2>
        <label><span className="mb-1.5 block text-[13.5px] font-semibold">Adesivo: famílias pelo código dele</span><input className="pn-in w-full" inputMode="numeric" value={f.adesivoMeta} onChange={e => setF({ ...f, adesivoMeta: e.target.value.replace(/\D/g, '') })} data-testid="kit-adesivo" /></label>
        <label><span className="mb-1.5 block text-[13.5px] font-semibold">Kit: famílias pelo código dele</span><input className="pn-in w-full" inputMode="numeric" placeholder="Ainda não definida" value={f.kitMeta} onChange={e => setF({ ...f, kitMeta: e.target.value.replace(/\D/g, '') })} data-testid="kit-meta" /></label>
        <label><span className="mb-1.5 block text-[13.5px] font-semibold">O que vem no kit</span><textarea className="pn-in w-full" rows={3} value={f.itens} onChange={e => setF({ ...f, itens: e.target.value })} /></label>
        {f.kitMeta === '' && <p className="text-[13.5px] text-muted-foreground">Sem meta, o motorista vê só o adesivo no app.</p>}
        {error && <p className="pn-err" role="alert">{error}</p>}{msg && <p className="text-[14.5px] font-semibold text-primary" role="status">{msg}</p>}<button className="pn-btn" data-testid="kit-save">Salvar metas</button></form>
      <div className="grid gap-4"><div className="pn-list">{d.kits.map(k => <div key={k.id} className="pn-row flex-wrap"><span className="tx"><b>{k.level === 'kit' ? 'Kit' : 'Adesivo'} · {k.driverName}</b><small>{[k.address.name, fmtPhone(k.address.phone), `${k.address.street}, ${k.address.number}${k.address.complement ? ` ${k.address.complement}` : ''}`, k.address.neighborhood, `${k.address.city}/${k.address.state}`, k.address.cep, k.address.size ? `blusa ${k.address.size}` : ''].filter(Boolean).join(' · ')}</small></span>{k.status === 'enviado' ? <span className="pn-st casa">Enviado{k.trackingCode ? ` · ${k.trackingCode}` : ''}</span> : <button className="pn-btn !px-3.5 !py-2 !text-[14px]" onClick={() => send(k.id)}>Marcar enviado</button>}</div>)}{!d.kits.length && <Empty title="Nenhum pedido ainda" text="Quando o motorista bate a meta e diz onde entregar, o pedido aparece aqui." />}</div>
        <div className="pn-list">{d.drivers.map(v => <div key={v.id} className="pn-row"><span className="tx"><b>{v.driverName}</b><small>{v.org ?? 'Motorista autônomo'}</small></span><span className="pn-st">{v.families} {v.families === 1 ? 'família' : 'famílias'}</span>{v.badge && <a className="pn-btn alt !px-3.5 !py-2 !text-[14px]" href={`/cracha/${v.badge}`} target="_blank" rel="noreferrer">Crachá</a>}</div>)}</div></div></div></>;
}

/* ---------- Custos: só faz conta com o que foi digitado ---------- */
type Key = string;
const BAND: [Key, string][] = [['pulseira', 'Pulseira com chip'], ['embalagem', 'Embalagem'], ['freteFamilia', 'Frete até a família']];
const STICKER: [Key, string][] = [['adesivo', 'Adesivo'], ['freteAdesivo', 'Envio do adesivo']];
const KIT: [Key, string][] = [['cracha', 'Crachá'], ['blusa', 'Blusa'], ['pulseiraKit', 'Pulseira do motorista'], ['caneta', 'Caneta'], ['caderno', 'Caderno'], ['caixa', 'Caixa'], ['freteKit', 'Frete do kit']];
const FIXED: [Key, string][] = [['servidor', 'Servidor'], ['sms', 'SMS e avisos'], ['lojas', 'App Store e Google Play'], ['equipe', 'Equipe'], ['outros', 'Outros']];
const PCT: [Key, string][] = [['taxa', 'Taxa do pagamento'], ['imposto', 'Imposto']];
const VOL: [Key, string][] = [['anuais', 'Famílias no anual'], ['mensais', 'Famílias no mensal'], ['motoristas', 'Motoristas ativos'], ['kitsMes', 'Kits enviados no mês']];
const COUNT = new Set(VOL.map(([k]) => k));
const ANUAL = 17990, MENSAL = 1990, ADESAO = 2990, FEE = 9700;
/** Preços abertos nas páginas dos fornecedores em 22/12/2026, sem frete. Lote de 25, salvo indicação. */
const SUPPLIER: [Key, number, string, string][] = [['cracha', 716, 'Cordão de crachá (falta o cartão impresso)', 'https://www.printi.com.br/cordao-para-cracha/'], ['blusa', 5406, 'Camiseta com silk', 'https://www.printi.com.br/camiseta-unissex-classica/'], ['caneta', 447, 'Caneta (lote de 50)', 'https://www.printi.com.br/caneta-plastica-color/'], ['caderno', 4171, 'Caderneta grande', 'https://www.printi.com.br/caderneta-grande/'], ['caixa', 1298, 'Caixa para envio', 'https://www.printi.com.br/embalagem-correios/']];
type Rules = { motorista: number; escola: number; pai: number; escolaMotorista: number | null };

export function CustosTab({ headers }: { headers: Record<string, string> }) {
  const [v, setV] = useState<Record<Key, string> | null>(null); const [rules, setRules] = useState<Rules | null>(null); const [msg, setMsg] = useState(''); const [error, setError] = useState('');
  const text = (n: number) => (n / 100).toFixed(2).replace('.', ',');
  useEffect(() => { Promise.all([call<Record<Key, number>>('/admin/custos', { headers }), call<Rules>('/admin/comissao', { headers })]).then(([c, r]) => { setV(Object.fromEntries(Object.entries(c).map(([k, n]) => [k, COUNT.has(k) ? String(n) : text(n)]))); setRules(r); }).catch(e => setError((e as Error).message)); }, []);
  const read = (k: Key): number | null => { const raw = v?.[k]?.trim(); if (!raw) return null; const n = Number(COUNT.has(k) ? raw : raw.replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')); return Number.isFinite(n) && n >= 0 ? Math.round(COUNT.has(k) ? n : n * 100) : null; };
  const R = useMemo(() => {
    if (!v || !rules) return null;
    const miss: string[] = [];
    const sum = (list: [Key, string][]) => list.reduce((t, [k, label]) => { const n = read(k); if (n === null) miss.push(label); return t + (n ?? 0); }, 0);
    const band = sum(BAND), sticker = sum(STICKER), kit = sum(KIT), pct = sum(PCT) / 10000, fixed = FIXED.reduce((t, [k]) => t + (read(k) ?? 0), 0);
    const share = rules.motorista / 100;
    const cut = (gross: number, base: number) => ({ gross, fee: Math.round(gross * pct), partner: Math.round(base * share) });
    const an = cut(ANUAL, ANUAL), first = cut(MENSAL + ADESAO, MENSAL), later = cut(MENSAL, MENSAL);
    const anLeft = an.gross - an.fee - an.partner - band, firstLeft = first.gross - first.fee - first.partner - band, laterLeft = later.gross - later.fee - later.partner;
    const school = Math.round(FEE * (rules.escolaMotorista ?? 0) / 100), driver = FEE - Math.round(FEE * pct) - school;
    const n = (k: Key) => read(k) ?? 0;
    const month = Math.round(n('anuais') * anLeft / 12) + n('mensais') * laterLeft + n('motoristas') * driver - n('kitsMes') * kit - fixed;
    return { miss, pct, kitReady: [...KIT, ...STICKER].every(([k]) => read(k) !== null), band, sticker, kit, fixed, share, an, anLeft, first, firstLeft, later, laterLeft, school, driver, month, any: VOL.slice(0, 3).some(([k]) => n(k) > 0) };
  }, [v, rules]);
  if (!v || !rules || !R) return error ? <p className="pn-err">{error}</p> : <div className="skeleton h-72 rounded-[22px]" />;
  const save = async (e: React.FormEvent) => { e.preventDefault(); setMsg(''); setError(''); const out: Record<string, number> = {}; for (const [k] of [...BAND, ...STICKER, ...KIT, ...FIXED, ...PCT, ...VOL]) { const n = read(k); if (n !== null) out[k] = n; } try { await call('/admin/custos', { method: 'PUT', headers, body: JSON.stringify(out) }); setMsg('Custos salvos.'); } catch (err) { setError((err as Error).message); } };
  const block = (title: string, list: [Key, string][], total?: number, unit = 'R$') => <fieldset className="pn-card"><legend className="sr-only">{title}</legend><div className="mb-1 flex items-baseline justify-between gap-3"><h2>{title}</h2>{total !== undefined && total > 0 && <b className="whitespace-nowrap">{money(total)}</b>}</div>{list.map(([k, label]) => <label key={k} className="flex items-center gap-3 border-b border-border py-2.5 last:border-0"><span className="min-w-0 flex-1 text-[15px]">{label}</span>{unit === 'R$' && <span className="text-[14px] text-muted-foreground">R$</span>}<input className="pn-in w-[104px] text-right font-semibold" inputMode={unit === 'n' ? 'numeric' : 'decimal'} value={v[k] ?? ''} placeholder={unit === 'n' ? '0' : '0,00'} onChange={e => { setMsg(''); setV({ ...v, [k]: e.target.value.replace(unit === 'n' ? /\D/g : /[^\d.,]/g, '') }); }} data-testid={`cost-${k}`} />{unit === '%' && <b>%</b>}</label>)}</fieldset>;
  const line = (label: string, cents: number, strong = false) => <div className={`flex justify-between gap-4 py-1.5 text-[15px] ${strong ? 'mt-1 border-t border-border pt-2.5 text-[17px] font-bold' : ''}`}><span className={strong ? '' : 'text-muted-foreground'}>{label}</span><span className={`whitespace-nowrap ${cents < 0 && strong ? 'text-destructive' : ''}`}>{cents < 0 ? `− ${money(-cents)}` : money(cents)}</span></div>;
  return <form onSubmit={save}><Head title="Custos" text="Digite o que você paga. A conta usa só os seus números."><button className="pn-btn" data-testid="cost-save">Salvar custos</button></Head>
    {error && <p className="pn-err mb-3" role="alert">{error}</p>}{msg && <p className="mb-3 text-[14.5px] font-semibold text-primary" role="status">{msg}</p>}
    {R.miss.length > 0 && <p className="mb-4 rounded-2xl bg-[#fff4dc] px-4 py-3 text-[14.5px] text-[#7a4b00]" data-testid="cost-miss"><b>Falta preencher:</b> {R.miss.join(', ')}. Enquanto isso, a sobra aparece maior do que é.</p>}
    <div className="grid items-start gap-4 lg:grid-cols-3">
      <div className="grid gap-4">{block('Por família', BAND, R.band)}{block('Descontos', PCT, undefined, '%')}{block('Adesivo do motorista', STICKER, R.sticker)}</div>
      <div className="grid gap-4">{block('Kit do motorista', KIT, R.kit)}{block('Gastos do mês', FIXED, R.fixed)}<div className="pn-card"><h2>Preços de fornecedor</h2><p className="mt-1 text-[14px] text-muted-foreground">Vistos em 22/12/2026, sem frete.</p><ul className="mt-2">{SUPPLIER.map(([k, n, l, url]) => <li key={k} className="flex justify-between gap-3 border-b border-border py-2 text-[14.5px] last:border-0"><a className="underline underline-offset-2" href={url} target="_blank" rel="noreferrer">{l}</a><b className="whitespace-nowrap">{money(n)}</b></li>)}</ul><button type="button" className="pn-btn alt mt-3 w-full" onClick={() => { setMsg(''); setV({ ...v, ...Object.fromEntries(SUPPLIER.filter(([k]) => !v[k]?.trim()).map(([k, n]) => [k, text(n)])) }); }} data-testid="cost-fill">Preencher os campos vazios</button></div></div>
      <div className="grid gap-4">
        <div className="pn-card"><h2>Plano anual</h2>{line('Família paga no ano', ANUAL)}{line(`Motorista (${rules.motorista}%)`, -R.an.partner)}{line('Taxa e imposto', -R.an.fee)}{line('Pulseira e envio', -R.band)}{line('Sobra no ano', R.anLeft, true)}</div>
        <div className="pn-card"><h2>Plano mensal</h2>{line('Sobra no 1º mês, com adesão', R.firstLeft)}{line('Sobra nos meses seguintes', R.laterLeft, true)}</div>
        <div className="pn-card"><h2>Motorista ativo</h2>{line('Paga no mês', FEE)}{line('Taxa e imposto', -Math.round(FEE * R.pct))}{rules.escolaMotorista !== null ? line(`Escola (${rules.escolaMotorista}%)`, -R.school) : <p className="py-1.5 text-[14px] text-muted-foreground">Parte da escola ainda não definida.</p>}{line('Sobra no mês', R.driver, true)}{R.kitReady && R.kit > 0 && R.driver > 0 && <p className="mt-2 text-[14px] text-muted-foreground">O kit se paga com {Math.ceil((R.kit + R.sticker) / R.driver)} {Math.ceil((R.kit + R.sticker) / R.driver) === 1 ? 'mensalidade' : 'mensalidades'} do motorista.</p>}</div>
        {block('Simular o mês', VOL, undefined, 'n')}
        {R.any && <div className="pn-card"><h2>Resultado do mês</h2>{line('Sobra depois dos gastos', R.month, true)}<p className="mt-2 text-[13.5px] text-muted-foreground">O anual entra dividido em 12 meses. Todas as famílias contam como indicadas por motorista.</p></div>}
      </div></div></form>;
}
