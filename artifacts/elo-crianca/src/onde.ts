import { absentNow, type Falta } from '@/faltas';
import type { Routine, Van } from '@/trajeto';

export type Onde = { texto: string; tom: 'van' | 'ok' | 'falta' | 'nada' };
/** Onde a criança está, só com o que a pulseira contou hoje. Sem leitura, diz que não há leitura. */
export function onde(events: Routine[], falta?: Falta | null): Onde {
  const last = events[0], sobre = `${last?.title ?? ''} ${last?.description ?? ''}`.toLowerCase();
  if (last?.title.startsWith('Embarcou')) return { texto: 'na van', tom: 'van' };
  if (absentNow(falta)) return { texto: 'não vai hoje', tom: 'falta' };
  if (!last) return { texto: 'sem leitura hoje', tom: 'nada' };
  if (/lida (na|em) casa/.test(sobre)) return { texto: 'em casa', tom: 'ok' };
  if (/lida na escola/.test(sobre)) return { texto: 'na escola', tom: 'ok' };
  return { texto: `desceu da van às ${last.time}`, tom: 'ok' };
}
export const vanNaRua = (van: Van | null | undefined, agora = Date.now()) => !!van?.locationAt && agora - new Date(van.locationAt).getTime() < 60_000;
