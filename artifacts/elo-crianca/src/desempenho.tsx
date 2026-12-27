import { useEffect, useState } from 'react';
import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import { Columns, Rows, Split } from '@/graficos';
import { Head, monthLabel, useLive } from '@/painel-ui';

/** Resumo com gráficos do motorista, da escola e da empresa. Só o que foi registrado no app. */
type Serie = 'embarques' | 'faltas';
type Data = {
  step: 'dia' | 'semana' | 'mes'; series: ({ date: string } & Record<Serie, number>)[];
  total: Record<Serie | 'ocorrencias' | 'dias', [number, number]>;
  how: { pulseira: number; manual: number }; arrival: { mean: string | null; days: number };
  missed: { name: string; days: number }[]; issues: { label: string; n: number }[];
  vans: { id: number; name: string; plate: string | null; children: number; days: number; boards: number; issues: number; arrival: string | null }[];
  children: { total: number; withVan: number; withBand: number };
};
export type Who = 'motorista' | 'escola' | 'empresa';
const PERIODS: [string, string][] = [['30', '30 dias'], ['90', '3 meses'], ['365', '12 meses']];
const dm = (d: string) => `${d.slice(8)}/${d.slice(5, 7)}`;
const many = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;

/** Diferença para o período anterior. Em falta e ocorrência, cair é bom. */
function Change({ now, before, lessIsGood }: { now: number; before: number; lessIsGood?: boolean }) {
  if (!before || now === before) return null;
  const up = now > before, good = lessIsGood ? !up : up;
  return <span className={`flex shrink-0 items-center gap-1 text-[13.5px] font-semibold ${good ? 'text-primary' : 'text-destructive'}`}>{up ? <ArrowUpRight size={16} /> : <ArrowDownRight size={16} />}{up ? '+' : '−'}{Math.abs(now - before)}<span className="sr-only"> em relação ao período anterior</span></span>;
}

export function Desempenho({ load, who }: { load: (dias: string) => Promise<unknown>; who: Who }) {
  const [days, setDays] = useState('30');
  // Cada período tem a própria consulta: resposta atrasada de um não aparece no outro.
  return <Numeros key={days} days={days} setDays={setDays} load={load} who={who} />;
}
function Numeros({ days, setDays, load, who }: { days: string; setDays: (d: string) => void; load: (dias: string) => Promise<unknown>; who: Who }) {
  const { data: a, offline } = useLive(() => load(days) as Promise<Data>, 60_000);
  const kidWord: [string, string] = who === 'motorista' ? ['criança', 'crianças'] : ['aluno', 'alunos'];
  const top = <Head title={who === 'motorista' ? 'Meus números' : 'Resumo'} text={who === 'motorista' ? 'O que aconteceu no seu transporte.' : who === 'escola' ? 'O que aconteceu no transporte dos seus alunos.' : 'O que aconteceu na sua frota.'}><div className="pn-opts" role="group" aria-label="Período">{PERIODS.map(([v, l]) => <button key={v} className={days === v ? 'on' : ''} aria-pressed={days === v} onClick={() => setDays(v)} data-testid={`period-${v}`}>{l}</button>)}</div></Head>;
  if (!a) return <>{top}{offline ? <p className="pn-note">Sem conexão. Assim que voltar, os números aparecem aqui.</p> : <div className="skeleton h-[50dvh] rounded-[22px]" />}</>;
  const title = (d: string) => (a.step === 'dia' ? dm(d) : a.step === 'semana' ? `semana de ${dm(d)}` : monthLabel(d.slice(0, 7)));
  const points = (k: Serie) => a.series.map(s => ({ label: a.step === 'mes' ? monthLabel(s.date.slice(0, 7)).slice(0, 3) : dm(s.date), title: title(s.date), value: s[k] }));
  const [boards] = a.total.embarques, [used] = a.total.dias, reads = a.how.pulseira + a.how.manual;
  const chart = (k: Serie, label: string, lessIsGood = false) => <section className="pn-card w6"><div className="flex items-start justify-between gap-3"><h2>{label}</h2><Change now={a.total[k][0]} before={a.total[k][1]} lessIsGood={lessIsGood} /></div><p className="text-[32px] font-bold leading-tight tracking-tight" data-testid={`total-${k}`}>{a.total[k][0]}</p><Columns name={label} data={points(k)} height={140} /></section>;
  return <>{top}
    <div className="pn-grid" data-testid="desempenho">
      <section className="pn-hero w7"><small>Embarques registrados</small><b className="big">{boards}</b><small>{used ? `Em ${many(used, 'dia', 'dias')} de transporte, média de ${(boards / used).toFixed(1).replace('.', ',')} por dia` : 'Os números aparecem depois do primeiro embarque.'}</small>
        <dl><div><dt>{who === 'motorista' ? 'Crianças com você' : 'Alunos conectados'}</dt><dd>{a.children.total}</dd></div><div><dt>Faltas avisadas</dt><dd>{a.total.faltas[0]}</dd></div><div><dt>Ocorrências</dt><dd>{a.total.ocorrencias[0]}</dd></div><div><dt>Chegada média na escola</dt><dd>{a.arrival.mean ?? 'Ainda não'}</dd></div></dl></section>
      <section className="pn-card w5"><h2>Como foi registrado</h2>
        {reads ? <Split name="Subidas e descidas" total={reads} format={String} parts={[{ label: 'Pela pulseira', value: a.how.pulseira, color: 'var(--c1)' }, { label: 'Pelo botão', value: a.how.manual, color: 'hsl(var(--muted-foreground) / .55)' }]} /> : <p className="mt-2 text-[14.5px] text-muted-foreground">Nenhuma leitura neste período.</p>}
        {a.children.total > 0 && <Rows max={a.children.total} data={[{ label: 'Com pulseira ligada', value: a.children.withBand, detail: `de ${a.children.total}` }, ...(who === 'escola' ? [{ label: 'Com transporte conectado', value: a.children.withVan, detail: `de ${a.children.total}` }] : [])]} />}
        {who === 'motorista' && a.how.manual > 0 && <p className="mt-3 text-[14px] text-muted-foreground">Para receber pela família, a criança precisa embarcar com a pulseira. O botão não conta.</p>}</section>
      {chart('embarques', 'Embarques')}{chart('faltas', 'Faltas avisadas', true)}
      {who !== 'motorista' && a.vans.length > 0 && <section className="pn-card"><h2>Por motorista</h2><div className="pn-scroll mt-2"><table className="pn-tb pn-stack"><thead><tr><th>Motorista</th><th>{kidWord[1][0].toUpperCase() + kidWord[1].slice(1)}</th><th>Dias com registro</th><th>Embarques</th><th>Ocorrências</th><th>Chegada média</th></tr></thead>
        <tbody>{a.vans.map(v => <tr key={v.id}><th scope="row">{v.name}{v.plate && <small className="ml-2 font-medium text-muted-foreground">{v.plate}</small>}</th><td data-l="Alunos">{v.children}</td><td data-l="Dias com registro">{v.days}</td><td data-l="Embarques">{v.boards}</td><td data-l="Ocorrências">{v.issues}</td><td data-l="Chegada média">{v.arrival ?? 'Ainda não'}</td></tr>)}</tbody></table></div></section>}
      <section className="pn-card w6"><h2>Quem mais faltou</h2>{a.missed.length ? <Rows data={a.missed.map(m => ({ label: m.name, value: m.days }))} format={n => many(n, 'dia', 'dias')} /> : <p className="mt-2 text-[14.5px] text-muted-foreground">Nenhuma falta avisada neste período.</p>}</section>
      <section className="pn-card w6"><div className="flex items-start justify-between gap-3"><h2>Ocorrências por tipo</h2><Change now={a.total.ocorrencias[0]} before={a.total.ocorrencias[1]} lessIsGood /></div>{a.issues.length ? <Rows data={a.issues.map(i => ({ label: i.label, value: i.n }))} /> : <p className="mt-2 text-[14.5px] text-muted-foreground">Nenhuma ocorrência neste período.</p>}</section>
    </div></>;
}
