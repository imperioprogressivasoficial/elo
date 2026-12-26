import '@/mapa3d.css';
import { pintado, type Veiculo } from '@/veiculo';

/** Van, casa e escola em 3D nos mapas. Van, carro e ônibus têm 36 fotos cada, uma a cada 10 graus. */
export const van3d = (tipo?: Veiculo | null, cor?: string | null) => { const p = pintado(tipo, cor); return `<i class="m3-van ${tipo ?? 'van'}"${p.includes('-') ? ` style="background-image:url(/mapa/${p}.webp)"` : ''}></i>`; };
const DESENHO = {
  home: '<path d="M3 10.6 12 3l9 7.6"/><path d="M5.4 9v10.6A1.4 1.4 0 0 0 6.8 21h10.4a1.4 1.4 0 0 0 1.4-1.4V9"/><path d="M9.8 21v-6.2h4.4V21"/>',
  school: '<path d="M12 4 1.8 9.2 12 14.4l10.2-5.2z"/><path d="M6 11.6v5c0 1.5 2.7 3 6 3s6-1.5 6-3v-5"/><path d="M22.2 9.2v6"/>',
};
/** Casa e escola no mapa: um ícone pequeno e redondo, no ponto exato. */
export const lugarNoMapa = (kind: 'home' | 'school', texto = '') => `<span class="m3-lugar ${kind === 'home' ? 'casa' : 'escola'}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${DESENHO[kind]}</svg>${texto}</span>`;

const esc = (v: string) => v.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const rosto = (r: Rosto) => { const letra = esc(r.name.slice(0, 1).toUpperCase() || '•'); return `<span class="face-avatar"><em>${letra}</em>${r.src ? `<img src="${esc(r.src)}" alt="" onerror="this.remove()">` : ''}</span>`; };
export type Rosto = { name: string; src: string };
/** Bolinha com o rosto de quem está a bordo, em cima da van. Com mais de três, mostra o número. */
export const rostos3d = (l: Rosto[]) => (l.length ? `<span class="m3-rosto">${l.slice(0, l.length > 3 ? 2 : 3).map(rosto).join('')}${l.length > 3 ? `<b>+${l.length - 2}</b>` : ''}</span>` : '');

/** Vira a van para o rumo (0 = topo da tela, 90 = direita). Entre um desenho e outro ela gira o que falta, sem degrau. */
export function viraVan(el: HTMLElement, graus: number) {
  const van = el.querySelector<HTMLElement>('.m3-van'); if (!van || !Number.isFinite(graus)) return;
  const passo = Math.round(graus / 10), n = ((passo % 36) + 36) % 36;
  if (van.dataset.n !== String(n)) { van.dataset.n = String(n); van.style.backgroundPosition = `${(n % 6) * 20}% ${Math.floor(n / 6) * 20}%`; }
  van.style.transform = `rotate(${((graus - passo * 10) * 0.8).toFixed(1)}deg)`;
}
/** Diferença pelo lado mais curto, de -180 a 180. */
const giro = (de: number, para: number) => ((((para - de) % 360) + 540) % 360) - 180;
/** Gira aos poucos em direção ao rumo novo. */
export const giraAos = (de: number, para: number, parte: number) => de + giro(de, para) * parte;

/** Quanto tempo o próximo trecho deve levar: o intervalo real entre as posições, para a van não parar entre uma e outra. */
const visto = new WeakMap<object, number>();
export function ritmo(quem: object) { const agora = performance.now(), antes = visto.get(quem); visto.set(quem, agora); return antes ? Math.min(5200, Math.max(700, (agora - antes) * 1.08)) : 1000; }
/** Encaixa a posição do GPS na rua da rota quando está a menos de 25 m dela. Pontos em [lng, lat]. */
export function naRua(p: [number, number], rota: [number, number][]): [number, number] {
  const k = Math.cos((p[1] * Math.PI) / 180); let melhor = 25, saida = p;
  for (let i = 1; i < rota.length; i++) {
    const a = rota[i - 1], b = rota[i], vx = (b[0] - a[0]) * k, vy = b[1] - a[1], q = vx * vx + vy * vy || 1e-14;
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * k * vx + (p[1] - a[1]) * vy) / q)), c: [number, number] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    const d = Math.hypot((c[0] - p[0]) * k, c[1] - p[1]) * 111_320; if (d < melhor) { melhor = d; saida = c; }
  }
  return saida;
}

type Marca = { getLngLat: () => { lng: number; lat: number }; setLngLat: (p: [number, number]) => unknown; getElement: () => HTMLElement };
const andando = new WeakMap<object, { raf: number; graus: number }>();
/** Leva a van até o ponto novo sem pular. `noMapa` desconta o giro do próprio mapa. */
export function desliza(marca: Marca, para: [number, number], graus: number, ms = ritmo(marca), noMapa: () => number = () => (marca as unknown as { _map?: { getBearing: () => number } })._map?.getBearing() ?? 0) {
  const antes = andando.get(marca), de = marca.getLngLat();
  // Celular sem bússola não manda o rumo: vale a direção em que a van andou.
  if (!Number.isFinite(graus)) graus = Math.hypot((para[0] - de.lng) * Math.cos((para[1] * Math.PI) / 180), para[1] - de.lat) * 111_320 > 3 ? rumo([de.lng, de.lat], para) : antes?.graus ?? 90;
  const g0 = antes?.graus ?? graus, t0 = performance.now();
  if (antes) cancelAnimationFrame(antes.raf);
  const estado = { raf: 0, graus: g0 }; andando.set(marca, estado);
  const longe = Math.hypot((para[0] - de.lng) * Math.cos((para[1] * Math.PI) / 180), para[1] - de.lat) * 111_320 > 1500;
  if (!antes || longe || ms <= 0 || document.hidden) { estado.graus = graus; marca.setLngLat(para); viraVan(marca.getElement(), graus - noMapa()); return; }
  const passo = (t: number) => {
    const f = Math.min(1, Math.max(0, (t - t0) / ms));
    marca.setLngLat([de.lng + (para[0] - de.lng) * f, de.lat + (para[1] - de.lat) * f]);
    estado.graus = giraAos(g0, graus, Math.min(1, f * 1.6)); viraVan(marca.getElement(), estado.graus - noMapa());
    if (f < 1) estado.raf = requestAnimationFrame(passo);
  };
  estado.raf = requestAnimationFrame(passo);
}
/** Interrompe o movimento (a pessoa saiu da tela). */
export const paraVan = (marca: object) => { const e = andando.get(marca); if (e) cancelAnimationFrame(e.raf); andando.delete(marca); };
export const rumoDaVan = (marca: object) => andando.get(marca)?.graus ?? 0;

/** Aviso de uma viagem em andamento. A mesma regra está em api-server/src/lib/push.ts. */
export const avisoDaViagem = (t: string) => !/não /i.test(t) && /^(A van|O carro|O ônibus) (de .+ (saiu|chegou na escola)|está chegando|chegou)| (des)?embarcou | está chegando (em casa|na escola)| é a próxima parada/i.test(t);
/** Rumo entre dois pontos [lng, lat]. */
export const rumo = (a: [number, number], b: [number, number]) => (Math.atan2((b[0] - a[0]) * Math.cos((a[1] * Math.PI) / 180), b[1] - a[1]) * 180) / Math.PI;
/** Rumo no fim de um caminho [lng, lat], sem se confundir com o tremor do GPS parado. */
export function rumoFinal(path: [number, number][]): number | null {
  const fim = path.at(-1); if (!fim) return null;
  for (let i = path.length - 2; i >= 0; i--) if (Math.hypot((path[i][0] - fim[0]) * Math.cos((fim[1] * Math.PI) / 180), path[i][1] - fim[1]) * 111_320 > 8) return rumo(path[i], fim);
  return null;
}
