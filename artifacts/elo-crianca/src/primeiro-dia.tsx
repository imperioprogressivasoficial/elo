import { useEffect, useState } from 'react';
import { Check, Clock3 } from 'lucide-react';
import { Link } from 'wouter';
import { Anel } from '@/motorista-telas';
import { api } from '@/trajeto';
import '@/primeiro-dia.css';

type Estado = 'ok' | 'analise' | 'refazer' | 'falta';
export type Passos = { passos: { id: 'conta' | 'ganhos' | 'convite' | 'trajeto' | 'viagem'; estado: Estado }[]; fim: boolean };

/** O que falta para o motorista rodar o primeiro dia. Busca de novo quando ele volta ao Início ou entra uma criança. */
export function usePassos(code: string, liga: boolean, muda: string) {
  const [p, setP] = useState<Passos | null>(null);
  useEffect(() => { if (!liga) { setP(null); return; } let vale = true; api<Passos>(`/driver/${code}/passos`).then(r => { if (vale) setP(r); }).catch(() => undefined); return () => { vale = false; }; }, [code, liga, muda]);
  return p && !p.fim ? p : null;
}

const TEXTO = {
  conta: ['Confirme quem você é', 'Seu rosto, sua CNH e o veículo. Com a conta aprovada, você inicia o primeiro trajeto.', 'Confirmar agora'],
  ganhos: ['Ligue seus ganhos', 'Gere seu código antes de convidar. Assim cada família que entrar já conta para você.', 'Gerar meu código'],
  convite: ['Convide a primeira família', 'Um link só, pelo WhatsApp. Ela toca e já entra conectada a você.', 'Mandar convite'],
  trajeto: ['Monte o trajeto', 'Quem vai, em que dias e a hora da escola. A rota sai pronta.', 'Montar trajeto'],
  viagem: ['Faça o primeiro embarque', 'Arraste para iniciar o trajeto. Quando a criança entrar, arraste de novo.', ''],
} as const;

/** Lista curta no Início do motorista. O próximo passo fica aberto com o botão; o que já foi feito encolhe. Some sozinha. */
export function PrimeiroDia({ p, base, onTrajeto, depois, onDepois }: { p: Passos; base: string; onTrajeto: () => void; /** Deixou a confirmação da conta para depois: o passo continua na lista, sem segurar os outros. */ depois: boolean; onDepois: () => void }) {
  const feito = (e: Estado) => e === 'ok' || e === 'analise', n = p.passos.filter(x => feito(x.estado)).length, vez = p.passos.find(x => !feito(x.estado) && !(depois && x.id === 'conta'))?.id;
  const para = { conta: `${base}/identidade`, ganhos: `${base}/carteira?ligar`, convite: `${base}/convidar`, trajeto: '', viagem: '' };
  return <section className="pd" data-testid="primeiro-dia"><header><Anel parte={n} de={p.passos.length} size={46} /><div><h2>Seu primeiro dia</h2><p>{n === 0 ? 'Cinco minutos e você está pronto.' : p.passos.length - n === 1 ? 'Falta só um passo.' : `Faltam ${p.passos.length - n} passos.`}</p></div></header>
    <ol>{p.passos.map(({ id, estado }) => { const [t, s, b] = TEXTO[id], on = id === vez, texto = estado === 'refazer' ? 'Uma foto precisa ser refeita. Abra e veja qual.' : s;
      const corpo = <><i>{estado === 'ok' ? <Check size={14} strokeWidth={3.2} /> : estado === 'analise' ? <Clock3 size={14} strokeWidth={2.6} /> : null}</i><span><b>{t}</b>{on && <small>{texto}</small>}{estado === 'analise' && <small>Resposta em até 2 dias. Enquanto isso, deixe o resto pronto.</small>}</span></>;
      return <li key={id} className={`${feito(estado) ? 'ok' : ''} ${on ? 'vez' : ''}`} data-testid={`passo-${id}`} data-estado={estado}>
        {!on && !feito(estado) && para[id] ? <Link href={para[id]} className="pd-l">{corpo}</Link> : <div className="pd-l">{corpo}</div>}
        {on && b && (id === 'trajeto' ? <button type="button" className="pd-b" onClick={onTrajeto} data-testid="passo-agora">{b}</button> : <Link href={para[id]} className="pd-b" data-testid="passo-agora">{b}</Link>)}
        {on && id === 'conta' && <button type="button" className="pd-d" onClick={onDepois} data-testid="passo-depois">Confirmar depois</button>}</li>; })}</ol>
  </section>;
}
