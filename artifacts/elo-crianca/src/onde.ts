import { absentNow, type Falta } from '@/faltas';
import type { Routine, Van } from '@/trajeto';

export type Onde = { texto: string; tom: 'van' | 'ok' | 'falta' | 'nada' };
/** Onde a criança está, só com o que a pulseira contou hoje. Sem leitura, diz que não há leitura. */
export function onde(events: Routine[], falta?: Falta | null, portao?: Routine | null): Onde {
  // O portão da escola vale quando foi a última notícia do dia e a criança não está no transporte.
  const last = portao && !(events[0]?.title.startsWith('Embarcou')) && (!events[0] || portao.time >= events[0].time) ? portao : events[0], sobre = `${last?.title ?? ''} ${last?.description ?? ''}`.toLowerCase();
  if (last?.title.startsWith('Embarcou')) return { texto: 'na van', tom: 'van' };
  // A falta só responde enquanto não há leitura: quem não volta na van pode estar na escola.
  if (!last && absentNow(falta)) return { texto: 'não vai hoje', tom: 'falta' };
  if (!last) return { texto: 'sem leitura hoje', tom: 'nada' };
  if (last.place === 'Em casa' || /lida (na|em) casa/.test(sobre)) return { texto: 'em casa', tom: 'ok' };
  if (last.place === 'Na escola' || last.title === 'Chegou na escola' || /lida na escola/.test(sobre)) return { texto: 'na escola', tom: 'ok' };
  if (last.title === 'Saiu da escola') return { texto: `saiu da escola às ${last.time}${/^Com (.+) · registrado por /.exec(last.description ?? '')?.[1] ? ` com ${/^Com (.+) · registrado por /.exec(last.description ?? '')![1]}` : ''}`, tom: 'ok' };
  return { texto: `desceu da van às ${last.time}`, tom: 'ok' };
}
export const vanNaRua = (van: Van | null | undefined, agora = Date.now()) => !!van?.locationAt && agora - new Date(van.locationAt).getTime() < 60_000;
