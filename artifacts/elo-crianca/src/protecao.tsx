import { useState } from 'react';
import { Check, ChevronDown, ChevronUp, Minus, ShieldCheck } from 'lucide-react';
import type { Rota } from '@/rota-pai';
import type { Kid, Van } from '@/trajeto';
import { kidName } from '@/trajeto';
import { fala } from '@/veiculo';
import '@/receber.css';

const HORA = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Bahia' });
/** O que está protegendo esta viagem agora. Só fato conferido pelo ELO ou medido pelo celular do motorista. */
export function Protecao({ van, kid, rota, live, subiu }: { van: Van; kid?: Kid; rota: Rota | null; live: boolean; subiu: string | null }) {
  const [abre, setAbre] = useState(false), v = fala(van.tipo), nome = kidName(kid), sinal = van.locationAt ? HORA.format(new Date(van.locationAt)) : null;
  const itens: [boolean, string, string][] = [
    [!!van.verified, van.verified ? 'Motorista e veículo conferidos' : 'Motorista ainda em conferência', van.verified ? `Rosto, CNH, documento e placa${van.plate ? ` ${van.plate}` : ''}` : 'O ELO ainda não terminou de conferir os documentos'],
    [live || !!van.naGaragem, live ? `${v.O} está com o GPS ligado` : van.naGaragem ? `${v.O} ainda está na garagem` : sinal ? `Último sinal às ${sinal}` : 'GPS desligado, sem trajeto agora', live ? 'A posição chega a cada poucos segundos' : van.naGaragem ? 'Você recebe um aviso quando sair' : sinal ? van.ultimaRua ? `Perto de ${van.ultimaRua}` : 'O mapa mostra o último lugar conhecido' : 'Liga quando o motorista inicia'],
    [!!subiu, subiu ? `${nome} embarcou às ${subiu}` : `${nome} ainda não embarcou`, subiu ? 'Registrado pela pulseira, com hora e lugar' : 'Quando a pulseira encostar, você recebe a hora'],
    [true, 'Ninguém fica para trás', 'Para encerrar, o motorista confere quem ainda está a bordo'],
    ...(rota?.comGaragem ? [] : [[false, 'Garagem ainda não marcada', 'Sem ela, o app não avisa a hora em que o motorista sai'] as [boolean, string, string]]),
  ], bons = itens.filter(i => i[0]).length;
  return <section className="pv" data-testid="protecao"><button type="button" onClick={() => setAbre(a => !a)} aria-expanded={abre} data-testid="protecao-abre"><ShieldCheck size={21} strokeWidth={2.3} />Proteção da viagem<small>{bons} de {itens.length}</small>{abre ? <ChevronUp size={18} /> : <ChevronDown size={18} />}</button>
    {abre && <ul>{itens.map(([ok, t, s]) => <li key={t} className={ok ? '' : 'nao'}><i>{ok ? <Check size={13} strokeWidth={3.4} /> : <Minus size={13} strokeWidth={3} />}</i><span><b>{t}</b><small>{s}</small></span></li>)}</ul>}</section>;
}
