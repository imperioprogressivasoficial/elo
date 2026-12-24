import { useState } from 'react';
import { Bus, GraduationCap, House, LocateFixed } from 'lucide-react';
import { Folha } from '@/folha';
import { km, mins, prazoDaRota, type Plan, type Stop } from '@/rota-dados';
import { tocar } from '@/som';
import { api } from '@/trajeto';

/** "Embarcam Ana, Lia e mais 2": o que acontece na parada. */
export const acaoDe = (s: Stop) => {
  if (!s.kids.length) return '';
  const n = s.kids.length, um = n === 1, sobe = s.kids[0].action === 'board';
  return `${sobe ? (um ? 'Embarca' : 'Embarcam') : um ? 'Desce' : 'Descem'} ${s.kids.map(k => k.name).slice(0, 3).join(', ')}${n > 3 ? ` e mais ${n - 3}` : ''}`;
};
const relogio = (s: number) => new Date(Date.now() + s * 1000).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

/** A rota inteira antes de sair: até que horas sair, o trânsito, de onde a van parte e quando chega em cada parada. */
export function RotaLista({ code, plan, aqui, andando, auxiliar, onParada, onLocal, onMudou, onTrajeto }: { code: string; plan: Plan; aqui: boolean; andando: boolean; auxiliar: boolean; onParada: (key: string) => void; onLocal: () => void; onMudou: () => void; /** Com trajetos montados, o horário se muda no trajeto. */ onTrajeto?: () => void }) {
  const [hora, setHora] = useState(false), prazo = prazoDaRota(plan, andando), escola = plan.stops.some(s => s.kind === 'school'), qual = plan.sentido === 'ida' ? 'Entrada' : 'Saída', prox = plan.stops[0], ultima = plan.stops.at(-1);
  const t = plan.trafego, atraso = t ? Math.round(t.atraso / 60) : 0, perto = prox?.meters != null && prox.meters < 120;
  return <section className="dv-rota" data-testid="dv-rota"><h2>{andando ? 'Sua rota' : 'Antes de sair'}</h2>
    {(escola || t) && <div className="dv-rota-n">
      {escola && <button type="button" onClick={() => (onTrajeto ? onTrajeto() : setHora(true))} disabled={auxiliar} className={prazo?.mau ? 'mau' : ''} data-testid="rota-prazo"><small>{plan.prazo?.hora ? `${qual} às ${prazo?.hora ?? plan.prazo.hora}` : `${qual} da escola`}</small><b>{prazo?.t ?? (plan.prazo?.hora ? 'Calculando' : 'Definir hora')}</b><span>{prazo?.s ?? (plan.prazo?.hora ? 'Falta saber onde você está' : 'Veja quando sair')}</span></button>}
      {t && <div className={atraso ? 'mau' : ''} data-testid="rota-trafego"><small>Trânsito agora</small><b>{atraso ? `+${atraso} min` : 'Livre'}</b><span>{atraso ? 'Em rosa no mapa' : 'Sem atraso no caminho'}</span></div>}</div>}
    <ol>
    <li className="dv-rota-aqui"><span className="dv-rota-p"><Bus size={19} /></span><div><b>{aqui ? 'Você está aqui' : 'Posição da van'}</b><small>{perto ? `Já na parada: ${prox.label}` : prox?.meters != null ? `${km(prox.meters)} até a 1ª parada` : 'Falta a sua localização'}</small></div>
      {!aqui && <button type="button" className="dv-rota-l" onClick={onLocal} data-testid="rota-local"><LocateFixed size={17} />Localizar</button>}</li>
    {plan.stops.map((s, i) => <li key={s.key}><button type="button" onClick={() => onParada(s.key)} data-testid={`dv-parada-${i}`}>
      <span className={`dv-rota-p ${s.kind === 'school' ? 'escola' : 'casa'}`}>{s.kind === 'school' ? <GraduationCap size={18} /> : <House size={17} />}</span>
      <div><b>{s.label}</b><small>{acaoDe(s)}</small>{s.hora && <small className="dv-rota-h">{plan.sentido === 'ida' ? 'Entrada' : 'Saída'} às {s.hora}</small>}</div>
      {s.seconds != null && <span className="dv-rota-t"><b>{relogio(s.seconds)}</b><small>{mins(s.seconds)}{s.meters != null && ` · ${km(s.meters)}`}</small></span>}</button></li>)}
  </ol>{ultima?.seconds != null && <p>{andando ? 'Horários de chegada' : 'Horários saindo agora'}{t ? ', já com o trânsito.' : ', sem contar o trânsito do momento.'}</p>}
    {hora && <Hora code={code} plan={plan} onClose={() => setHora(false)} onFeito={onMudou} />}</section>;
}

function Hora({ code, plan, onClose, onFeito }: { code: string; plan: Plan; onClose: () => void; onFeito: () => void }) {
  const [v, setV] = useState(plan.prazo?.hora ?? ''), [erro, setErro] = useState(''), ida = plan.sentido === 'ida', manha = plan.prazo?.chave.endsWith('manha');
  const salva = async (hora: string | null, fechar: () => void) => { setErro(''); try { await api(`/driver/${code}/horario`, { method: 'PUT', body: JSON.stringify({ chave: plan.prazo!.chave, hora }) }); tocar('toque'); onFeito(); fechar(); } catch (e) { setErro((e as Error).message); } };
  return <Folha titulo={ida ? 'Que horas é a entrada?' : 'Que horas é a saída?'} onClose={onClose} test="folha-horario">{fechar => <form onSubmit={e => { e.preventDefault(); void salva(v, fechar); }}>
    <p className="mb-4 text-[16.5px] leading-relaxed text-foreground/75">Turno da {manha ? 'manhã' : 'tarde'}. O app avisa até que horas sair para {ida ? 'ninguém chegar atrasado' : 'estar na escola quando a turma sair'}.</p>
    <input type="time" className="campo dv-hora" value={v} onChange={e => setV(e.target.value)} aria-label="Horário" required data-testid="horario-campo" />
    {erro && <p className="mt-3 text-[15px] font-semibold text-destructive" role="alert">{erro}</p>}
    <button className="fol-b mt-5" disabled={!/^\d\d:\d\d/.test(v)} data-testid="horario-salvar">Salvar</button>{plan.prazo?.hora && <button type="button" className="fol-b claro mt-3" onClick={() => void salva(null, fechar)}>Tirar o horário</button>}</form>}</Folha>;
}
