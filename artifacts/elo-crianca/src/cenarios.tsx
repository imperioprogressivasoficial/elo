import { useEffect, useMemo, useState } from 'react';
import { calc, CARTAO, type Cenario } from '@/cenario';
import { Balance, Split } from '@/graficos';
import { LOTE, PLANO, plano, PRECO } from '@/precos';
import { call, money } from '@/painel-ui';

type Rules = { motorista: number; escola: number; pai: number; escolaMotorista: number | null };
type Kit = { rules: { adesivoMeta: number; kitMeta: number | null; itens: string[] } };
type Source = 'seu' | 'plano' | 'exemplo';
type K = keyof Cenario;
const PCT: K[] = ['taxaFamilia', 'taxaMotorista', 'imposto'];
/** Ponto de partida: o modelo do ELO com os custos planejados. O que ainda não é nota fiscal aparece marcado na tela. */
const BASE: Cenario = { anual: PRECO.anual, mensal: PRECO.mensal, adesao: PRECO.adesao, motorista: PRECO.motorista, pctAnual: 70, taxaFamilia: 15, taxaMotorista: 15, imposto: PLANO.imposto!.v / 100, pulseira: plano('pulseira', 'embalagem', 'freteFamilia'), adesivo: plano('adesivo', 'freteAdesivo'), kit: plano('cracha', 'blusa', 'pulseiraKit', 'caneta', 'caderno', 'caixa', 'freteKit'), fixo: plano('servidor', 'sms', 'lojas', 'equipe', 'outros'), comMotorista: 30, comEscola: 20, escolas: 50, motoristas: 10, familias: 15, meta: 10 };
const EXAMPLE: K[] = ['pctAnual', 'escolas', 'motoristas', 'familias', 'meta'], PLANNED: K[] = ['imposto', 'pulseira', 'adesivo', 'kit', 'fixo'];
/** Mesma base do cenário, para a página do modelo de negócio. */
export { BASE as MODELO };
const CHANNEL: [number, string][] = [[0, 'Pix no site'], [CARTAO, 'Cartão no site'], [15, 'Apple e Google']];
const MODELS: { id: string; name: string; text: string; set: Partial<Cenario> }[] = [
  { id: 'elo', name: 'Modelo do ELO', text: 'Família R$\u00a0239,90, motorista 30%', set: { anual: PRECO.anual, mensal: PRECO.mensal, motorista: PRECO.motorista, comMotorista: 30, comEscola: 20 } },
  { id: 'hoje', name: 'Preço antigo', text: 'Família R$\u00a0179,90, motorista 50%', set: { anual: 17990, mensal: 1990, motorista: 9700, comMotorista: 50, comEscola: 0 } },
  { id: 'entrada', name: 'App grátis ao motorista', text: 'Sem mensalidade, comissão de 20%', set: { anual: PRECO.anual, mensal: PRECO.mensal, motorista: 0, comMotorista: 20, comEscola: 0 } },
  { id: 'maior', name: 'Família paga mais', text: 'Anual de R$\u00a0299,90, motorista 40%', set: { anual: 29990, mensal: 3490, motorista: PRECO.motorista, comMotorista: 40, comEscola: 20 } },
];
const signed = (n: number) => { const v = Math.round(n); return v < 0 ? `− ${money(-v)}` : money(v); };
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const num = (n: number) => String(Math.round(n * 10) / 10).replace('.', ',');

export function CenariosTab({ headers, goTo }: { headers: Record<string, string>; goTo: (t: 'custos') => void }) {
  const [c, setC] = useState<Cenario | null>(null); const [src, setSrc] = useState<Partial<Record<K, Source>>>({}); const [rules, setRules] = useState<Rules | null>(null); const [msg, setMsg] = useState(''); const [error, setError] = useState('');
  useEffect(() => { (async () => { try {
    const [costs, r, saved] = await Promise.all([call<Record<string, number>>('/admin/custos', { headers }), call<Rules>('/admin/comissao', { headers }), call<Partial<Record<K, number>>>('/admin/cenario', { headers })]);
    const next: Cenario = { ...BASE, comMotorista: r.motorista, comEscola: r.escolaMotorista ?? 0 }; const from: Partial<Record<K, Source>> = { ...Object.fromEntries(EXAMPLE.map(k => [k, 'exemplo'])), ...Object.fromEntries(PLANNED.map(k => [k, 'plano'])) };
    for (const k of Object.keys(saved) as K[]) if (k in next) { next[k] = PCT.includes(k) ? saved[k]! / 100 : saved[k]!; from[k] = 'seu'; }
    const sum = (...keys: string[]) => (keys.some(k => costs[k] !== undefined) ? keys.reduce((n, k) => n + (costs[k] ?? PLANO[k]!.v), 0) : null);
    const put = (k: K, v: number | null) => { if (v !== null) { next[k] = v; from[k] = 'seu'; } };
    put('pulseira', sum('pulseira', 'embalagem', 'freteFamilia')); put('adesivo', sum('adesivo', 'freteAdesivo')); put('kit', sum('cracha', 'blusa', 'pulseiraKit', 'caneta', 'caderno', 'caixa', 'freteKit')); put('fixo', sum('servidor', 'sms', 'lojas', 'equipe', 'outros')); if (costs.imposto !== undefined) put('imposto', costs.imposto / 100);
    setRules(r); setC(next); setSrc(from);
  } catch (e) { setError((e as Error).message); } })(); }, []);
  const r = useMemo(() => (c ? calc(c) : null), [c]);
  if (!c || !r || !rules) return error ? <p className="pn-err">{error}</p> : <div className="skeleton h-[60dvh] rounded-[22px]" />;
  const set = (k: K, v: number) => { setMsg(''); setC({ ...c, [k]: v }); setSrc({ ...src, [k]: 'seu' }); };
  const act = async (fn: () => Promise<unknown>, done: string) => { setMsg(''); setError(''); try { await fn(); setMsg(done); } catch (e) { setError((e as Error).message); } };
  const save = () => act(() => call('/admin/cenario', { method: 'PUT', headers, body: JSON.stringify(Object.fromEntries((Object.keys(c) as K[]).filter(k => src[k] === 'seu').map(k => [k, Math.round(PCT.includes(k) ? c[k] * 100 : c[k])]))) }), 'Cenário salvo.');
  const apply = () => { if (!confirm(`Valer para novos parceiros: motorista ${c.comMotorista}% da família e escola ${c.comEscola}% do motorista?`)) return; act(async () => { const next = await call<Rules>('/admin/comissao', { method: 'PUT', headers, body: JSON.stringify({ ...rules, motorista: c.comMotorista, escolaMotorista: c.comEscola || null, aplicarAtuais: false }) }); setRules(next); }, 'Porcentagens salvas para novos parceiros.'); };
  const kitMin = Math.max(LOTE.metaKit, r.kitGoal ?? LOTE.metaKit);
  const goal = () => act(async () => { const k = await call<Kit>('/admin/kits', { headers }); await call('/admin/kit-regras', { method: 'PUT', headers, body: JSON.stringify({ ...k.rules, kitMeta: kitMin }) }); }, `Meta do kit salva: ${plural(kitMin, 'família', 'famílias')}.`);
  const tag = (k: K) => (src[k] === 'exemplo' ? <small className="block text-[12.5px] text-[#9a5b00] dark:text-[#ffcf7d]">Exemplo, troque pelo seu</small> : src[k] === 'plano' ? <small className="block text-[12.5px] text-muted-foreground">Planejado, troque pela nota fiscal</small> : null);
  const coin = (k: K, label: string) => <Field key={k} label={label} tag={tag(k)} value={c[k]} onChange={v => set(k, v)} id={k} />;
  const slide = (k: K, label: string, max: number, unit: string, min = 0) => <label key={k} className="block py-2.5"><span className="flex items-baseline justify-between gap-3 text-[15px]"><span>{label}{tag(k)}</span><b className="whitespace-nowrap">{c[k]}{unit}</b></span><input type="range" className="mt-1 w-full" style={{ '--at': `${(c[k] - min) / (max - min) * 100}%` } as React.CSSProperties} min={min} max={max} value={c[k]} onChange={e => set(k, Number(e.target.value))} data-testid={`sc-${k}`} /></label>;
  const channel = (k: 'taxaFamilia' | 'taxaMotorista', label: string) => <label className="flex items-center justify-between gap-3 py-2.5 text-[15px]"><span>{label}</span><select className="pn-in !py-2 !text-[14.5px]" value={c[k]} onChange={e => set(k, Number(e.target.value))} data-testid={`sc-${k}`}>{CHANNEL.map(([v, l]) => <option key={v} value={v}>{l} ({num(v)}%)</option>)}</select></label>;
  const f = r.family, d = r.driver, examples = (Object.keys(src) as K[]).filter(k => PLANNED.includes(k) && src[k] === 'plano').length;
  const top = Math.max(30, c.motoristas * 2, (r.vansToPay ?? 0) * 2);
  const current = MODELS.find(m => (Object.entries(m.set) as [K, number][]).every(([k, v]) => c[k] === v));
  return <div>
    {error && <p className="pn-err mb-3" role="alert">{error}</p>}{msg && <p className="mb-3 text-[14.5px] font-semibold text-primary" role="status">{msg}</p>}
    {examples > 0 && <p className="pn-note mb-4" data-testid="sc-note">Simulação, não previsão. {plural(examples, 'custo ainda é planejado', 'custos ainda são planejados')}, sem nota fiscal. <button className="font-semibold underline" onClick={() => goTo('custos')}>Ver custos</button></p>}
    <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{MODELS.map(m => <button key={m.id} className={`opt ${current?.id === m.id ? 'on' : ''}`} aria-pressed={current?.id === m.id} onClick={() => { setMsg(''); setC({ ...c, ...m.set }); setSrc({ ...src, ...Object.fromEntries(Object.keys(m.set).map(k => [k, 'seu'])) }); }} data-testid={`model-${m.id}`}><span className="tx"><b className="block text-[16px]">{m.name}</b><small className="text-[14px] text-muted-foreground">{m.text}</small></span></button>)}</div>
    <div className="mb-4"><section className="pn-hero"><small>{r.month < 0 ? 'Falta por mês' : 'Sobra por mês'} com {plural(c.motoristas, 'motorista', 'motoristas')} e {plural(c.motoristas * c.familias, 'criança', 'crianças')}</small><b className="big" data-testid="sc-month">{signed(r.month)}</b><small>{r.vansToPay === null ? 'Com estes números, cada motorista dá prejuízo.' : r.vansToPay === 0 ? 'Sem gasto fixo digitado.' : `Os gastos fixos se pagam a partir de ${plural(r.vansToPay, 'motorista', 'motoristas')}.`}</small>
          <dl><div><dt>Para sobrar {c.meta}%, cobrar no anual</dt><dd data-testid="sc-need">{r.needYear === null ? 'Não fecha' : money(Math.ceil(r.needYear))}</dd></div><div><dt>Ou pagar ao motorista até</dt><dd data-testid="sc-max">{r.maxDriver === null ? '—' : r.maxDriver > 0 ? `${Math.floor(r.maxDriver)}%` : 'Não fecha'}</dd></div><div><dt>Ou pagar à escola até</dt><dd>{r.maxSchool === null ? '—' : r.maxSchool > 0 ? `${Math.floor(r.maxSchool)}%` : 'Não fecha'}</dd></div></dl></section></div>
    <p className="sc-float" aria-hidden><span>{r.month < 0 ? 'Falta por mês' : 'Sobra por mês'}</span><b>{signed(r.month)}</b></p>
    <div className="pn-grid items-start">
      <div className="w4 grid grid-cols-1 gap-4">
        <section className="pn-card"><h2>Família</h2>{coin('anual', 'Plano anual')}{coin('mensal', 'Plano mensal')}{coin('adesao', 'Adesão do mensal')}{slide('pctAnual', 'Escolhem o anual', 100, '%')}{slide('comMotorista', 'Parte do motorista', 60, '%')}{channel('taxaFamilia', 'Paga por')}</section>
        <section className="pn-card"><h2>Motorista</h2>{coin('motorista', 'Mensalidade')}{slide('comEscola', 'Parte da escola', 50, '%')}{slide('escolas', 'Vieram por escola', 100, '%')}{channel('taxaMotorista', 'Paga por')}</section>
        <section className="pn-card"><h2>Custos</h2>{coin('pulseira', 'Pulseira entregue')}{coin('adesivo', 'Adesivo entregue')}{coin('kit', 'Kit do motorista')}{coin('fixo', 'Gastos fixos do mês')}<label className="flex items-center justify-between gap-3 py-2.5 text-[15px]"><span>Imposto{tag('imposto')}</span><select className="pn-in !py-2" value={c.imposto} onChange={e => set('imposto', Number(e.target.value))}>{[...new Set([0, 4, 6, 8, 11.2, 15.5, c.imposto])].sort((a, b) => a - b).map(v => <option key={v} value={v}>{num(v)}%</option>)}</select></label></section>
        <section className="pn-card"><h2>Tamanho</h2>{slide('motoristas', 'Motoristas ativos', 200, '', 1)}{slide('familias', 'Crianças por motorista', 40, '', 1)}{slide('meta', 'Quero que sobre', 50, '%')}</section>
      </div>
      <div className="w8 grid grid-cols-1 gap-4 min-[1100px]:sticky min-[1100px]:top-4">
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <section className="pn-card"><h2>Cada família, por mês</h2><p className="sub">{money(Math.round(f.price + f.entry))} no primeiro ano, já com a adesão</p><Split name="Família por mês" format={n => money(Math.round(n))} total={f.price + f.entry} parts={[{ label: 'Fica no ELO', value: f.left, color: 'var(--c1)', strong: true }, { label: `Motorista (${c.comMotorista}%)`, value: f.driver, color: 'var(--c2)' }, { label: 'Taxa do pagamento', value: f.fee, color: 'var(--c3)' }, { label: 'Pulseira e entrega', value: f.band, color: 'var(--c4)' }, { label: 'Imposto', value: f.tax, color: 'var(--c5)' }]} /><p className="mt-3 text-[14.5px]">Quando renova, sem pulseira nova: <b>{signed(f.renew)}</b> por mês.</p></section>
          <section className="pn-card"><h2>Cada motorista, por mês</h2><p className="sub">{money(c.motorista)} de mensalidade</p><Split name="Motorista por mês" format={n => money(Math.round(n))} total={c.motorista} parts={[{ label: 'Fica no ELO', value: d.afterGifts, color: 'var(--c1)', strong: true }, { label: `Escola (${c.comEscola}%)`, value: d.school, color: 'var(--c2)' }, { label: 'Taxa do pagamento', value: d.fee, color: 'var(--c3)' }, { label: 'Adesivo e kit, em 12 meses', value: d.gifts, color: 'var(--c4)' }, { label: 'Imposto', value: d.tax, color: 'var(--c5)' }]} />{c.comEscola > 0 && c.escolas < 100 && <p className="mt-3 text-[14px] text-muted-foreground">A escola recebe {money(Math.round(r.schoolPerDriver))} por motorista que trouxe. A barra mostra a média.</p>}</section>
        </div>
        <section className="pn-card"><h2>O que o motorista ganha</h2><p className="mt-2 text-[16px] leading-relaxed">Com {plural(c.familias, 'criança', 'crianças')}, ele recebe <b>{money(Math.round(r.earns))}</b> por mês e paga <b>{money(c.motorista)}</b>. {r.net >= 0 ? <>Ficam <b>{money(Math.round(r.net))}</b> no bolso dele.</> : <>O ELO custa <b>{money(Math.round(-r.net))}</b> por mês para ele.</>} {r.freeAt !== null && c.motorista > 0 && <>A mensalidade sai de graça com <b>{plural(r.freeAt, 'criança', 'crianças')}</b>.</>}</p></section>
        <section className="pn-card"><h2>Quantos motoristas para o mês fechar</h2><Balance f={n => n * r.van - c.fixo} max={top} at={Math.min(c.motoristas, top)} unit={n => plural(n, 'motorista', 'motoristas')} format={n => money(Math.round(n))} mark={r.vansToPay} /></section>
        <section className="pn-card"><h2>Kit do motorista</h2><p className="mt-2 text-[16px] leading-relaxed">O kit com o adesivo custa <b>{money(c.kit + c.adesivo)}</b>. {r.kitGoal === null ? 'Com estes números, a família não deixa sobra para pagar o kit.' : <>Ele se paga em um ano com <b>{plural(r.kitGoal, 'família', 'famílias')}</b> pelo código do motorista</>}{r.kitGoal !== null && r.kitMonths !== null && <>, ou com <b>{plural(r.kitMonths, 'mensalidade', 'mensalidades')}</b> dele</>}{r.kitGoal !== null && '.'}</p>{r.kitGoal !== null && <button className="pn-btn alt mt-4" onClick={goal} data-testid="sc-goal">Usar {plural(kitMin, 'família', 'famílias')} como meta</button>}</section>
      </div>
        <section className="pn-card"><h2>Os quatro modelos, lado a lado</h2><p className="sub">Com os custos e o tamanho escolhidos aqui</p><div className="pn-scroll mt-2"><table className="pn-tb"><thead><tr><th scope="col">Modelo</th><th scope="col">Família paga</th><th scope="col">Motorista ganha</th><th scope="col">Motorista paga</th><th scope="col">Escola ganha</th><th scope="col">Fica no ELO</th><th scope="col">No mês todo</th></tr></thead><tbody>{MODELS.map(m => { const x = { ...c, ...m.set }, y = calc(x); return <tr key={m.id}><th scope="row">{m.name}</th><td>{money(x.anual)}/ano</td><td>{money(Math.round(y.earns))}</td><td>{money(x.motorista)}</td><td>{money(Math.round(y.schoolPerDriver))}</td><td>{signed(y.van)}</td><td className={y.month < 0 ? 'text-destructive' : ''}><b>{signed(y.month)}</b></td></tr>; })}</tbody></table></div><p className="mt-2 text-[14px] text-muted-foreground">“Escola ganha” e “Fica no ELO” são por motorista, por mês, no primeiro ano.</p></section>
        <div className="flex flex-wrap gap-3"><button className="pn-btn" onClick={save} data-testid="sc-save">Salvar cenário</button><button className="pn-btn alt" onClick={apply} data-testid="sc-apply">Usar estas porcentagens</button></div></div></div>;
}

function Field({ label, tag, value, onChange, id }: { label: string; tag: React.ReactNode; value: number; onChange: (v: number) => void; id: string }) {
  const [t, setT] = useState<string | null>(null);
  const read = (s: string) => { const n = Number(s.replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')); return Number.isFinite(n) ? Math.round(n * 100) : 0; };
  return <label className="flex items-center gap-3 border-b border-border py-2.5"><span className="min-w-0 flex-1 text-[15px]">{label}{tag}</span><span className="text-[14px] text-muted-foreground">R$</span><input className="pn-in w-[104px] text-right font-semibold" inputMode="decimal" value={t ?? (value / 100).toFixed(2).replace('.', ',')} onChange={e => { const s = e.target.value.replace(/[^\d.,]/g, ''); setT(s); onChange(read(s)); }} onBlur={() => setT(null)} data-testid={`sc-${id}`} /></label>;
}
