import { api } from '@/trajeto';

/** Rota do dia: o que o servidor devolve e como mostrar distância e tempo. Fora do mapa, para o Início abrir leve. */
export type LL = [number, number];
export type Stop = { key: string; kind: 'home' | 'school'; lat: number; lng: number; label: string; hora?: string | null; kids: { id: number; name: string; action: 'board' | 'alight'; unit?: string | null }[]; spot?: string | null; gate?: { name: string; status: string; byName: string | null; time: string | null } | null; seconds: number | null; meters: number | null };
export type Step = { leg: number; text: string; type: string; modifier: string | null; street: string; at: LL };
export type Plan = { sentido: 'ida' | 'volta'; demo: boolean; start: { lat: number; lng: number } | null; missing: { id: number; name: string; place: 'casa' | 'escola' }[]; absent: string[]; done: number; stops: Stop[]; route: { distance: number; duration: number; coords: LL[]; steps: Step[] } | null; trafego?: Trafego | null; prazo?: { chave: string; hora: string | null; dia?: string | null } };
/** Trânsito de agora: quanto atrasa e em que pedaços do caminho (de 0 a 1). Vazio quando o serviço não está ligado. */
export type Trafego = { atraso: number; trechos: { de: number; ate: number; forte: boolean }[] };
export const km = (m: number) => (m < 950 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`);
export const mins = (s: number) => `${Math.max(1, Math.round(s / 60))} min`;
export const loadPlan = (code: string, q: Record<string, string | number | undefined>) => api<Plan>(`/driver/${code}/rota?${new URLSearchParams(Object.entries(q).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => [k, String(v)]))}`);

/** Pedaço do caminho entre duas frações dele, com as pontas no lugar certo. */
export function fatia(c: LL[], de: number, ate: number): LL[] {
  if (c.length < 2 || ate <= de) return [];
  const m = c.map((p, i) => (i ? Math.hypot((p[1] - c[i - 1][1]) * Math.cos((p[0] * Math.PI) / 180), p[0] - c[i - 1][0]) : 0)); for (let i = 1; i < m.length; i++) m[i] += m[i - 1];
  const fim = m[m.length - 1] || 1, em = (f: number): LL => { const a = Math.min(1, Math.max(0, f)) * fim, i = Math.max(1, m.findIndex(x => x >= a)), k = (a - m[i - 1]) / Math.max(1e-12, m[i] - m[i - 1]); return [c[i - 1][0] + (c[i][0] - c[i - 1][0]) * k, c[i - 1][1] + (c[i][1] - c[i - 1][1]) * k]; };
  return [em(de), ...c.filter((_, i) => m[i] > de * fim && m[i] < ate * fim), em(ate)];
}
const minutosDe = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3)), relogioDe = (min: number) => { const x = ((Math.round(min) % 1440) + 1440) % 1440; return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`; };
/** Até que horas sair para chegar em cada escola no horário dela, com o tempo de rua de agora. Com várias escolas, manda a mais apertada. */
export function prazoDaRota(plan: Plan | null, andando: boolean, agora = new Date()): { t: string; s: string; mau: boolean; hora: string } | null {
  if (!plan) return null;
  const escolas = plan.stops.filter(s => s.kind === 'school' && s.seconds != null), ida = plan.sentido === 'ida', geral = plan.prazo?.hora, comHora = escolas.filter(s => s.hora);
  // Sem hora por escola vale a do turno: na ida, a última escola; na volta, a primeira.
  const alvos = comHora.length ? comHora.map(s => ({ hora: s.hora!, onde: comHora.length > 1 ? s.label : '', leva: Math.ceil(s.seconds! / 60) })) : geral && escolas.length ? [{ hora: geral, onde: '', leva: Math.ceil((ida ? escolas.at(-1)! : escolas[0]).seconds! / 60) }] : [];
  if (!alvos.length) return null;
  const { hora, leva, onde } = alvos.sort((a, b) => minutosDe(a.hora) - a.leva - (minutosDe(b.hora) - b.leva))[0], ate = minutosDe(hora), ja = agora.getHours() * 60 + agora.getMinutes(), folga = ate - leva - ja, qual = ida ? 'entrada' : 'saída';
  if (andando) return { t: `Chega às ${relogioDe(ja + leva)}`, s: folga === 0 ? `Na hora da ${qual}` : `${Math.abs(folga)} min ${folga > 0 ? 'antes' : 'depois'} da ${qual}`, mau: folga < 0, hora };
  const outroDia = !!plan.prazo?.dia && plan.prazo.dia !== new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bahia' }).format(agora);
  if (outroDia || folga < -leva - 60 || folga > 180) return { t: `Saia até ${relogioDe(ate - leva)}`, s: onde || (outroDia || folga < 0 ? 'No próximo trajeto' : 'Tempo de sobra'), mau: false, hora };
  return folga < 0 ? { t: 'Saia agora', s: `Já chega ${-folga} min depois da ${qual}`, mau: true, hora } : { t: `Saia até ${relogioDe(ate - leva)}`, s: folga ? `Faltam ${folga} min` : 'É agora', mau: false, hora };
}
