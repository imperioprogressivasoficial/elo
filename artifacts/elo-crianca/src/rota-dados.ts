import { api } from '@/trajeto';

/** Rota do dia: o que o servidor devolve e como mostrar distância e tempo. Fora do mapa, para o Início abrir leve. */
export type LL = [number, number];
export type Stop = { key: string; kind: 'home' | 'school'; lat: number; lng: number; label: string; kids: { id: number; name: string; action: 'board' | 'alight'; unit?: string | null }[]; spot?: string | null; gate?: { name: string; status: string; byName: string | null; time: string | null } | null; seconds: number | null; meters: number | null };
export type Step = { leg: number; text: string; type: string; modifier: string | null; street: string; at: LL };
export type Plan = { sentido: 'ida' | 'volta'; demo: boolean; start: { lat: number; lng: number } | null; missing: { id: number; name: string; place: 'casa' | 'escola' }[]; absent: string[]; done: number; stops: Stop[]; route: { distance: number; duration: number; coords: LL[]; steps: Step[] } | null };
export const km = (m: number) => (m < 950 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`);
export const mins = (s: number) => `${Math.max(1, Math.round(s / 60))} min`;
export const loadPlan = (code: string, q: Record<string, string | number | undefined>) => api<Plan>(`/driver/${code}/rota?${new URLSearchParams(Object.entries(q).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => [k, String(v)]))}`);
