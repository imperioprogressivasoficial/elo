import { useEffect, useRef } from 'react';

/** Só o Chromium aceita filtro SVG em backdrop-filter. No Safari a barra usa vidro com desfoque, reflexo e borda de luz. */
export const TEM_LENTE = typeof navigator !== 'undefined' && /Chrome\/\d+/.test(navigator.userAgent) && !/CriOS|FxiOS/.test(navigator.userAgent);

/** Mapa que entorta o que passa atrás da borda, como um vidro grosso: centro liso, curva só nos últimos pixels. */
function mapa(w: number, h: number, borda: number) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); if (!g) return '';
  const img = g.createImageData(w, h), r = h / 2;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const cx = Math.min(Math.max(x + .5, r), w - r), dx = x + .5 - cx, dy = y + .5 - r, d = Math.hypot(dx, dy) || 1, dentro = r - d;
    let k = 0; if (dentro < borda) { const t = 1 - Math.max(dentro, 0) / borda; k = 1 - Math.sqrt(Math.max(0, 1 - t * t)); }
    const i = (y * w + x) * 4;
    img.data[i] = 128 - (dx / d) * k * 127; img.data[i + 1] = 128 - (dy / d) * k * 127; img.data[i + 2] = 128; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0); return c.toDataURL();
}
/** Filtro da lente, refeito quando a barra muda de tamanho. */
export function Lente({ id, alvo, borda = 20, forca = 46 }: { id: string; alvo: React.RefObject<HTMLElement | null>; borda?: number; forca?: number }) {
  const img = useRef<SVGFEImageElement>(null);
  useEffect(() => {
    const el = alvo.current; if (!TEM_LENTE || !el) return;
    let t = 0;
    const fit = () => {
      const w = Math.round(el.offsetWidth), h = Math.round(el.offsetHeight), f = img.current; if (!f || !w || !h) return;
      f.setAttribute('width', String(w)); f.setAttribute('height', String(h));
      clearTimeout(t); t = window.setTimeout(() => { const url = mapa(w, h, Math.min(borda, h / 2)); if (url) { f.setAttribute('href', url); el.classList.add('com-lente'); } }, 60);
    };
    const ro = new ResizeObserver(fit); ro.observe(el); fit();
    return () => { ro.disconnect(); clearTimeout(t); };
  }, [alvo, borda]);
  if (!TEM_LENTE) return null;
  return <svg width="0" height="0" aria-hidden="true" style={{ position: 'absolute' }}><filter id={id} x="0" y="0" width="100%" height="100%" filterUnits="objectBoundingBox" primitiveUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
    <feImage ref={img} x="0" y="0" result="mapa" preserveAspectRatio="none" />
    <feGaussianBlur in="SourceGraphic" stdDeviation="5" result="fosco" />
    <feDisplacementMap in="fosco" in2="mapa" scale={forca} xChannelSelector="R" yChannelSelector="G" />
  </filter></svg>;
}
