import { Bus, GraduationCap, House } from 'lucide-react';
import { km, mins, type Plan, type Stop } from '@/rota-dados';

/** "Embarcam Ana, Lia e mais 2": o que acontece na parada. */
export const acaoDe = (s: Stop) => {
  if (!s.kids.length) return '';
  const n = s.kids.length, um = n === 1, sobe = s.kids[0].action === 'board';
  return `${sobe ? (um ? 'Embarca' : 'Embarcam') : um ? 'Desce' : 'Descem'} ${s.kids.map(k => k.name).slice(0, 3).join(', ')}${n > 3 ? ` e mais ${n - 3}` : ''}`;
};
const relogio = (s: number) => new Date(Date.now() + s * 1000).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

/** A rota inteira em ordem: de onde a van sai, cada parada e quando chega nela. Tocar mostra a parada no mapa. */
export function RotaLista({ plan, aqui, onParada }: { plan: Plan; aqui: boolean; onParada: (key: string) => void }) {
  return <section className="dv-rota" data-testid="dv-rota"><h2>Sua rota</h2><ol>
    {plan.start && <li className="dv-rota-aqui"><span className="dv-rota-p"><Bus size={19} /></span><div><b>{aqui ? 'Você está aqui' : 'Última posição da van'}</b></div></li>}
    {plan.stops.map((s, i) => <li key={s.key}><button type="button" onClick={() => onParada(s.key)} data-testid={`dv-parada-${i}`}>
      <span className={`dv-rota-p ${s.kind === 'school' ? 'escola' : 'casa'}`}>{s.kind === 'school' ? <GraduationCap size={18} /> : <House size={17} />}</span>
      <div><b>{s.label}</b><small>{acaoDe(s)}</small></div>
      {s.seconds != null && <span className="dv-rota-t"><b>{mins(s.seconds)}</b><small>{s.meters != null ? km(s.meters) : relogio(s.seconds)}</small></span>}</button></li>)}
  </ol>{plan.route && <p>Saindo agora, a última parada é às {relogio(plan.route.duration)}.</p>}</section>;
}
