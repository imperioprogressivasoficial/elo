import { useId, useState } from 'react';
import './graficos.css';

export const COLORS = ['var(--c1)', 'var(--c2)', 'var(--c3)', 'var(--c4)', 'var(--c5)'];
const nice = (max: number) => { if (max <= 4) return 4; const p = 10 ** Math.floor(Math.log10(max)); return [1, 1.5, 2, 3, 4, 5, 8, 10].map(k => k * p).find(v => v >= max) ?? max; };
type Point = { label: string; title?: string; value: number };

/** Colunas de uma medida só. Passar o mouse, tocar ou usar o teclado mostra o valor; "Ver tabela" mostra todos. */
export function Columns({ data, format = String, height = 170, name }: { data: Point[]; format?: (n: number) => string; height?: number; name: string }) {
  const [on, setOn] = useState<number | null>(null); const [table, setTable] = useState(false);
  const top = nice(Math.max(0, ...data.map(d => d.value))), empty = data.every(d => d.value === 0);
  const few = data.length <= 12, every = few ? 1 : Math.ceil(data.length / 6), focus = on === null ? null : data[on], peak = data.reduce((a, b) => (b.value > a.value ? b : a), data[0]);
  const room = { '--yw': `${format(top).length * 6.4 + 8}px` } as React.CSSProperties;
  return <div className="gf" style={room}>
    <div className="gf-read" aria-live="polite">{focus ? <><b>{format(focus.value)}</b><span>{focus.title ?? focus.label}</span></> : <span>{empty ? 'Nada registrado neste período' : `Maior: ${format(peak.value)} em ${peak.title ?? peak.label}`}</span>}<button type="button" onClick={() => setTable(!table)} aria-expanded={table}>{table ? 'Ver gráfico' : 'Ver tabela'}</button></div>
    {table ? <div className="gf-table" style={{ maxHeight: height + 26 }}><table><caption className="sr-only">{name}</caption><tbody>{data.map((d, i) => <tr key={i}><th scope="row">{d.title ?? d.label}</th><td>{format(d.value)}</td></tr>)}</tbody></table></div>
      : <div className="gf-plot" style={{ height }} onPointerLeave={() => setOn(null)} role="group" aria-label={name}>
        <span className="gf-line" style={{ bottom: '100%' }}>{!empty && <i>{format(top)}</i>}</span><span className="gf-line" style={{ bottom: '50%' }}>{!empty && <i>{format(top / 2)}</i>}</span>
        <div className="gf-cols">{data.map((d, i) => <button type="button" key={i} className={on === i ? 'on' : ''} onPointerEnter={() => setOn(i)} onFocus={() => setOn(i)} onClick={() => setOn(i)} aria-label={`${d.title ?? d.label}: ${format(d.value)}`}><i style={{ height: `${d.value / top * 100}%`, animationDelay: `${Math.min(i * 14, 300)}ms` }} /></button>)}</div></div>}
    {!table && <div className={`gf-x ${few ? 'few' : ''}`} aria-hidden>{data.map((d, i) => <span key={i}>{i % every === 0 ? d.label : ''}</span>)}</div>}
  </div>;
}

/** Barras deitadas com o nome e o valor sempre à vista. */
export function Rows({ data, format = String, max }: { data: { label: string; detail?: string; value: number }[]; format?: (n: number) => string; max?: number }) {
  const top = Math.max(1, max ?? Math.max(...data.map(d => d.value)));
  return <ul className="gf-rows">{data.map((d, i) => <li key={i}><div><span>{d.label}</span><b>{format(d.value)}{d.detail && <small>{d.detail}</small>}</b></div><p><i style={{ width: `${d.value / top * 100}%` }} /></p></li>)}</ul>;
}

/** Uma barra dividida: para onde vai cada parte. A legenda é a própria tabela, com o valor e a porcentagem. */
export function Split({ parts, format, name, total }: { parts: { label: string; value: number; color: string; strong?: boolean }[]; format: (n: number) => string; name: string; total: number }) {
  const [on, setOn] = useState<string | null>(null); const good = parts.filter(p => p.value > 0);
  const base = Math.max(total, good.reduce((n, p) => n + p.value, 0)) || 1;
  // As porcentagens somam 100: a sobra do arredondamento vai para quem ficou mais perto de subir.
  const bruto = parts.map(p => (total ? p.value / total * 100 : 0)), cheio = parts.every(p => p.value >= 0) && parts.reduce((n, p) => n + p.value, 0) === total && total > 0, pct = bruto.map(cheio ? Math.floor : Math.round);
  if (cheio) bruto.map((v, i) => [v - Math.floor(v), i]).sort((a, b) => b[0] - a[0]).slice(0, 100 - pct.reduce((a, b) => a + b, 0)).forEach(([, i]) => { pct[i]++; });
  return <div className="gf-split"><div className="gf-bar" role="img" aria-label={`${name}: ${good.map(p => `${p.label} ${format(p.value)}`).join(', ')}`}>{good.map(p => <i key={p.label} className={on && on !== p.label ? 'dim' : ''} style={{ width: `${p.value / base * 100}%`, background: p.color }} onPointerEnter={() => setOn(p.label)} onPointerLeave={() => setOn(null)} />)}</div>
    <ul>{parts.map((p, k) => <li key={p.label} className={`${p.strong ? 'strong' : ''} ${p.value < 0 ? 'neg' : ''}`} onPointerEnter={() => setOn(p.label)} onPointerLeave={() => setOn(null)}><i style={{ background: p.value < 0 ? 'hsl(var(--destructive))' : p.color }} /><span>{p.label}</span><b>{p.value < 0 ? `− ${format(-p.value)}` : format(p.value)}</b><small>{pct[k]}%</small></li>)}</ul></div>;
}

/** Linha com o ponto em que o mês deixa de dar prejuízo. */
export function Balance({ f, max, at, unit, format, mark }: { f: (n: number) => number; max: number; at: number; unit: (n: number) => string; format: (n: number) => string; mark: number | null }) {
  const id = useId(); const [on, setOn] = useState<number | null>(null);
  const W = 620, H = 230, L = 8, B = 26, T = 16;
  const lo = Math.min(0, f(0), f(max)), hi = Math.max(1, f(max), f(0)), x = (n: number) => L + n / max * (W - L * 2), y = (v: number) => T + (hi - v) / (hi - lo || 1) * (H - T - B);
  const n = on ?? at, v = f(n), pick = (e: React.PointerEvent<SVGSVGElement>) => { const r = e.currentTarget.getBoundingClientRect(); setOn(Math.max(0, Math.min(max, Math.round(((e.clientX - r.left) / r.width * W - L) / (W - L * 2) * max)))); };
  return <div className="gf"><div className="gf-read" aria-live="polite"><b className={v < 0 ? 'text-destructive' : ''}>{v < 0 ? `− ${format(-v)}` : format(v)}</b><span>por mês com {unit(n)}</span></div>
    <svg viewBox={`0 0 ${W} ${H}`} className="gf-svg" role="img" aria-label={`Resultado do mês conforme o número de motoristas. ${mark === null ? 'Com estes números, nunca cobre os gastos.' : `Cobre os gastos a partir de ${unit(mark)}.`}`} onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setOn(null)}>
      <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--c1)" stopOpacity=".26" /><stop offset="1" stopColor="var(--c1)" stopOpacity="0" /></linearGradient></defs>
      {mark !== null && mark <= max && <path d={`M${x(mark)} ${y(f(mark))}L${x(max)} ${y(f(max))}L${x(max)} ${y(0)}L${x(mark)} ${y(0)}Z`} fill={`url(#${id})`} />}
      <line x1={L} x2={W - L} y1={y(0)} y2={y(0)} className="zero" /><path d={`M${x(0)} ${y(f(0))}L${x(max)} ${y(f(max))}`} className="ln" />
      {mark !== null && mark <= max && mark > 0 && <g><line x1={x(mark)} x2={x(mark)} y1={T} y2={H - B} className="mk" /><text x={x(mark) + (mark > max * .6 ? -8 : 8)} y={T + 12} textAnchor={mark > max * .6 ? 'end' : 'start'}>cobre os gastos: {unit(mark)}</text></g>}
      <line x1={x(n)} x2={x(n)} y1={y(v)} y2={y(0)} className="cur" /><circle cx={x(n)} cy={y(v)} r="6.5" className="dot" />
      <text x={L} y={H - 6}>0</text><text x={W - L} y={H - 6} textAnchor="end">{unit(max)}</text></svg></div>;
}
