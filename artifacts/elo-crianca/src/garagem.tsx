import { useState } from 'react';
import { CalendarClock, ChevronRight, House, MapPin, ShieldCheck, Trash2 } from 'lucide-react';
import { BuscaEndereco, partir } from '@/endereco';
import { Titulo } from '@/motorista-telas';
import { tocar } from '@/som';
import { api } from '@/trajeto';
import { resumoEscolas, textoDias, type KidTrajeto, type Trajeto } from '@/trajetos';
import { fala, type Veiculo } from '@/veiculo';
import '@/receber.css';

export type Garagem = { lat: number; lng: number; label: string } | null;
/** Onde o veículo dorme e a que horas roda. É daqui que o app sabe se ele já saiu e a que horas passa em cada casa. */
export function GaragemTela({ code, tipo, garagem, empresa, trajetos, kids, onMudou, onEditar }: { code: string; tipo?: Veiculo; garagem: Garagem; empresa: boolean; trajetos: Trajeto[]; kids: KidTrajeto[]; onMudou: () => void; onEditar: () => void }) {
  const [busca, setBusca] = useState(false), [erro, setErro] = useState(''), v = fala(tipo), p = garagem && partir(garagem.label);
  const grava = async (lugar: Garagem) => { await api(`/driver/${code}/garagem`, { method: 'PUT', body: JSON.stringify({ lugar }) }); setBusca(false); setErro(''); onMudou(); };
  const ordem = [...trajetos].sort((a, b) => a.hora.localeCompare(b.hora));
  return <div className="dv-col" data-testid="garagem-tela"><Titulo t="Garagem e horários" s={`Com isso os pais sabem se ${v.o} já saiu e a que horas passa.`} />
    <section className="gr-c"><i><House size={24} /></i><div className="min-w-0 flex-1"><small>Garagem</small><b data-testid="garagem-end">{p ? p.rua : empresa ? 'A empresa ainda não marcou' : `Onde ${v.o} fica à noite`}</b>{p?.resto && <span className="truncate">{p.resto}</span>}</div>
      {!empresa && <button type="button" className="pil" onClick={() => { tocar('toque'); setBusca(true); }} data-testid="garagem-marcar">{garagem ? 'Trocar' : 'Marcar'}</button>}</section>
    <p className="gr-n"><ShieldCheck size={19} /><span>Só você{empresa ? ' e a empresa veem' : ' vê'} este endereço. Os pais e a escola leem apenas “na garagem” ou “saiu às 6:10”, e {v.o} só aparece no mapa depois que sai.</span></p>
    {erro && <p className="es-e" role="alert">{erro}</p>}
    <section><h2 className="dv-h">Horários</h2>{ordem.length ? <div className="dv-seg">{ordem.map(t => <button type="button" key={t.id} className="rc-l" onClick={onEditar} data-testid={`horario-${t.id}`}><i><CalendarClock size={18} /></i><span className="min-w-0 flex-1"><b className="block text-[16px] tracking-tight">{t.sentido === 'ida' ? 'Ida' : 'Volta'} das {t.hora}</b><small className="block truncate text-[14px] text-foreground/70">{textoDias(t.dias)} · {t.kids.length} {t.kids.length === 1 ? 'aluno' : 'alunos'} · {resumoEscolas(t, kids)}</small></span><ChevronRight size={20} className="opacity-45" /></button>)}</div>
      : <button type="button" className="gr-c vazio" onClick={onEditar} data-testid="horario-novo"><i><MapPin size={22} /></i><div className="min-w-0 flex-1"><b>Monte seus trajetos</b><span>Dias, horários da escola e quem vai em cada um</span></div><ChevronRight size={21} className="opacity-45" /></button>}</section>
    {garagem && !empresa && <button type="button" className="gr-x" onClick={() => void grava(null).catch(e => setErro((e as Error).message))} data-testid="garagem-tirar"><Trash2 size={16} />Tirar a garagem</button>}
    {busca && <BuscaEndereco base={`/driver/${code}`} titulo="Onde fica a garagem" dica="Rua e número" aqui perto={garagem ? { ...garagem } : null} onClose={() => setBusca(false)} onPick={grava} />}
  </div>;
}
