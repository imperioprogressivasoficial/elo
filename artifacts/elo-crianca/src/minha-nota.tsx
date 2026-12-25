import { useEffect, useState } from 'react';
import { Star } from 'lucide-react';
import { Titulo } from '@/motorista-telas';
import { MOTIVOS, notaBR } from '@/nota';
import { api } from '@/trajeto';
import '@/nota.css';

type Minha = { media: number | null; familias: number; faltam: number; barras: { s: number; n: number }[]; elogios: { k: string; n: number }[]; melhorar: { k: string; n: number }[] };
/** A nota do motorista, do lado dele: média, quantas de cada e o que as famílias destacaram. */
export function MinhaNota({ code }: { code: string }) {
  const [m, setM] = useState<Minha | null>(null), [erro, setErro] = useState('');
  useEffect(() => { api<Minha>(`/driver/${code}/avaliacao`).then(setM).catch(e => setErro((e as Error).message)); }, [code]);
  if (!m) return <div className="dv-col"><Titulo t="Minha nota" />{erro ? <p className="dv-nota" role="alert">{erro}</p> : <div className="skeleton h-64 rounded-[28px]" />}</div>;
  const total = m.barras.reduce((a, b) => a + b.n, 0) || 1, grupo = (t: string, l: Minha['elogios']) => l.length > 0 && <><h2 className="dv-h">{t}</h2><div className="nt-g">{l.map(x => <span key={x.k}>{MOTIVOS[x.k]}<b>{x.n}</b></span>)}</div></>;
  return <div className="dv-col" data-testid="minha-nota"><Titulo t="Minha nota" s="Média das famílias nos últimos 6 meses." />
    <section className="mn">{m.media === null ? <div className="mn-v"><span className="mn-e">{[1, 2, 3].map(i => <Star key={i} className={i <= m.familias ? 'on' : ''} />)}</span><b>{m.familias ? `${m.familias} de 3 famílias avaliaram` : 'Nenhuma nota ainda'}</b><p>Sua nota aparece quando 3 famílias avaliarem. Elas dão a nota no app, depois da viagem.</p></div>
      : <><div className="mn-m"><strong>{notaBR(m.media)}</strong><Star /><small>{m.familias} famílias</small></div><div className="mn-b">{m.barras.map(b => <div key={b.s}><i>{b.s}</i><span><em style={{ width: `${(b.n / total) * 100}%` }} /></span><i>{b.n}</i></div>)}</div></>}</section>
    {grupo('O que as famílias elogiam', m.elogios)}{grupo('Para melhorar', m.melhorar)}
    <p className="dv-nota">Você vê a média e os motivos, sem o nome de quem avaliou. Cada família conta uma vez.</p></div>;
}
