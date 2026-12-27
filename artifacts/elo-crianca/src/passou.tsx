import { useState } from 'react';
import { Desliza } from '@/desliza';

type Tipo = 'entrada' | 'saida';
/** Chegada e saída registradas pela escola: quem leva a criança e o deslizar. `marca` lança o motivo quando não deu certo. */
export function Passou({ nome, quem, chegada, marca }: { nome: string; quem: { nome: string; sub?: string | null }[]; /** Mostra também o registro de chegada. */ chegada?: boolean; marca: (tipo: Tipo, com: string) => Promise<string> }) {
  const [com, setCom] = useState<string | null>(quem.length ? null : ''), [msg, setMsg] = useState(''), [erro, setErro] = useState('');
  const faz = (tipo: Tipo) => async () => { setErro(''); setMsg(''); try { setMsg(await marca(tipo, tipo === 'saida' ? com ?? '' : '')); return true; } catch (e) { setErro(e instanceof TypeError ? 'Sem internet. Nada foi registrado; tente de novo.' : (e as Error).message); return false; } };
  return <div className="space-y-2.5" data-testid="passou">
    {chegada && <Desliza menor texto={`${nome} chegou`} feito="Registrado" onFim={faz('entrada')} test="marca-entrada" />}
    {quem.length > 0 && <label className="block pt-1 text-[14.5px] font-semibold">Saiu com<select value={com ?? '?'} onChange={e => setCom(e.target.value)} className="mt-1.5 block w-full rounded-[14px] border border-border bg-card px-3.5 py-3 text-[16px] font-medium" data-testid="saiu-com"><option value="?" disabled>Escolha</option>{quem.map(q => <option key={q.nome} value={q.nome}>{q.nome}{q.sub ? ` · ${q.sub}` : ''}</option>)}<option value="">Sem dizer com quem</option></select></label>}
    <Desliza menor texto={com === null ? 'Escolha com quem saiu' : `${nome} saiu`} feito="Registrado" disabled={com === null} onFim={faz('saida')} test="marca-saida" />
    {(msg || erro) && <p className={`text-[14.5px] font-semibold ${erro ? 'text-destructive' : ''}`} role={erro ? 'alert' : 'status'} data-testid="passou-msg">{erro || msg}</p>}
  </div>;
}
