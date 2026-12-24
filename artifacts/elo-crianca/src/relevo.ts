import { useEffect, useState } from 'react';
import type { Map as MlMap } from 'maplibre-gl';

/** Mapa 3D: prédios em relevo e câmera inclinada. A escolha fica no celular e vale em todos os mapas. */
const CHAVE = 'elo.mapa.3d';
let ligado = (() => { try { return localStorage.getItem(CHAVE) !== '0'; } catch { return true; } })();
const ouvintes = new Set<() => void>();
export const trocaRelevo = () => { ligado = !ligado; try { localStorage.setItem(CHAVE, ligado ? '1' : '0'); } catch { /* modo privado */ } ouvintes.forEach(f => f()); };
export function useRelevo() { const [v, setV] = useState(ligado); useEffect(() => { const f = () => setV(ligado); ouvintes.add(f); f(); return () => { ouvintes.delete(f); }; }, []); return v; }
export const inclinacao = (graus: number) => (ligado ? graus : 0);

/**
 * Põe os prédios em um mapa já carregado, por baixo da rota (`antes`), para o caminho nunca sumir atrás deles.
 * `graus` é a inclinação da câmera. Devolve quem desliga.
 */
export function ligaRelevo(m: MlMap, o: { antes?: string; escuro: boolean; graus: number }) {
  try {
    if (!m.getLayer('predios')) m.addLayer({
      id: 'predios', type: 'fill-extrusion', source: 'openmaptiles', 'source-layer': 'building', minzoom: 14, filter: ['!=', ['get', 'hide_3d'], true],
      paint: {
        'fill-extrusion-color': o.escuro ? '#2b3a3a' : '#d9e2e3',
        'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 14, 0, 15.2, ['coalesce', ['get', 'render_height'], 6]],
        'fill-extrusion-base': ['interpolate', ['linear'], ['zoom'], 14, 0, 15.2, ['coalesce', ['get', 'render_min_height'], 0]],
        'fill-extrusion-opacity': o.escuro ? .8 : .86, 'fill-extrusion-vertical-gradient': true,
      },
    }, o.antes && m.getLayer(o.antes) ? o.antes : undefined);
  } catch { return () => undefined; /* o estilo do mapa mudou: segue plano */ }
  const poe = (ms: number) => { m.setLayoutProperty('predios', 'visibility', ligado ? 'visible' : 'none'); if (ms) m.easeTo({ pitch: inclinacao(o.graus), duration: ms }); else m.setPitch(inclinacao(o.graus)); };
  const muda = () => poe(500); poe(0); ouvintes.add(muda); m.once('remove', () => ouvintes.delete(muda));
  return () => { ouvintes.delete(muda); };
}
