import '@/mapa3d.css';

/** Van, casa e escola em 3D nos mapas. A van tem 36 fotos do mesmo modelo, uma a cada 10 graus. */
export const van3d = '<i class="m3-van"></i>';
export const lugar3d = (kind: 'home' | 'school', texto = '') => `<span class="m3-lugar"><img src="/mapa/${kind === 'home' ? 'casa' : 'escola'}.webp" alt="" draggable="false">${texto}</span>`;

const esc = (v: string) => v.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const rosto = (r: Rosto) => { const letra = esc(r.name.slice(0, 1).toUpperCase() || '•'); return `<span class="face-avatar"><em>${letra}</em>${r.src ? `<img src="${esc(r.src)}" alt="" onerror="this.remove()">` : ''}</span>`; };
export type Rosto = { name: string; src: string };
/** Bolinha com o rosto de quem está a bordo, em cima da van. Com mais de três, mostra o número. */
export const rostos3d = (l: Rosto[]) => (l.length ? `<span class="m3-rosto">${l.slice(0, l.length > 3 ? 2 : 3).map(rosto).join('')}${l.length > 3 ? `<b>+${l.length - 2}</b>` : ''}</span>` : '');

/** Vira a van para o rumo (0 = topo da tela, 90 = direita). */
export function viraVan(el: HTMLElement, graus: number) {
  const van = el.querySelector<HTMLElement>('.m3-van'); if (!van || !Number.isFinite(graus)) return;
  const n = ((Math.round(graus / 10) % 36) + 36) % 36; if (van.dataset.n === String(n)) return;
  van.dataset.n = String(n); van.style.backgroundPosition = `${(n % 6) * 20}% ${Math.floor(n / 6) * 20}%`;
}
/** Ponto da viagem em que o aviso está, de 1 (saiu) a 5 (chegou). A mesma regra está em api-server/src/lib/push.ts. */
export function passoDaViagem(t: string): number | null {
  if (/não /i.test(t)) return null;
  if (/^A van de .+ saiu/i.test(t)) return 1;
  if (/^A van (está chegando|chegou)/i.test(t)) return 2;
  if (/^A van de .+ chegou na escola/i.test(t) || / está chegando (em casa|na escola)/i.test(t)) return 4;
  if (/ desembarcou /i.test(t)) return 5;
  return / embarcou /i.test(t) ? 3 : null;
}
/** Rumo entre dois pontos [lng, lat]. */
export const rumo = (a: [number, number], b: [number, number]) => (Math.atan2((b[0] - a[0]) * Math.cos((a[1] * Math.PI) / 180), b[1] - a[1]) * 180) / Math.PI;
/** Rumo no fim de um caminho [lng, lat], sem se confundir com o tremor do GPS parado. */
export function rumoFinal(path: [number, number][]): number | null {
  const fim = path.at(-1); if (!fim) return null;
  for (let i = path.length - 2; i >= 0; i--) if (Math.hypot((path[i][0] - fim[0]) * Math.cos((fim[1] * Math.PI) / 180), path[i][1] - fim[1]) * 111_320 > 8) return rumo(path[i], fim);
  return null;
}
