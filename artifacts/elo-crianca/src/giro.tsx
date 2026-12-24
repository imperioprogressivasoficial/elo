import '@/giro.css';
import { useEffect, useRef, useState } from 'react';
import type { Map as MlMap, Marker } from 'maplibre-gl';
import { rumoDaVan, viraVan } from '@/mapa3d';
import { trocaRelevo, useRelevo } from '@/relevo';

/** Girar o mapa em 360°: com dois dedos, com o botão direito do mouse ou arrastando a bússola. */
type Opcoes = { /** Vans do mapa, para o desenho acompanhar o giro. */ vans?: () => Marker[]; /** Pedaço de baixo coberto por um painel, em pixels. */ fundo?: () => number; /** A pessoa girou: quem segue a van sozinho pode parar. */ aoGirar?: () => void };
const mapas = new Map<string, { m: MlMap; o: Opcoes }>(), ouvintes = new Set<() => void>(), naMao = new WeakSet<MlMap>();
/** A pessoa está com a mão no giro agora: a câmera automática espera. */
export const girando = (m: MlMap) => naMao.has(m) || m.touchZoomRotate.isActive() || m.dragRotate.isActive();

export function ligaGiro(m: MlMap, id: string, o: Opcoes = {}) {
  m.dragRotate.enable(); m.touchZoomRotate.enableRotation();
  m.on('rotate', () => o.vans?.().forEach(v => viraVan(v.getElement(), rumoDaVan(v) - m.getBearing())));
  m.on('rotatestart', (e: { originalEvent?: unknown }) => { if (e.originalEvent) o.aoGirar?.(); });
  const dado = { m, o }; mapas.set(id, dado); ouvintes.forEach(f => f());
  m.once('remove', () => { if (mapas.get(id) === dado) { mapas.delete(id); ouvintes.forEach(f => f()); } });
}

/** 3D e bússola. Tocar na bússola volta ao norte; arrastar para os lados gira o mapa. */
export function BotoesMapa({ mapa, className = '' }: { mapa: string; className?: string }) {
  const [dado, setDado] = useState(() => mapas.get(mapa)), tres = useRelevo(), caixa = useRef<HTMLDivElement>(null), agulha = useRef<SVGSVGElement>(null), dedo = useRef<{ x: number; b: number; em: { lng: number; lat: number }; andou: boolean } | null>(null);
  useEffect(() => { const f = () => setDado(mapas.get(mapa)); ouvintes.add(f); f(); return () => { ouvintes.delete(f); }; }, [mapa]);
  useEffect(() => {
    if (!dado) return; const vira = () => { if (agulha.current) agulha.current.style.transform = `rotate(${-dado.m.getBearing()}deg)`; };
    vira(); dado.m.on('rotate', vira); return () => { dado.m.off('rotate', vira); };
  }, [dado]);
  // Dentro do painel que desliza, o dedo aqui é do mapa.
  useEffect(() => { const c = caixa.current; if (!c) return; const para = (e: Event) => e.stopPropagation(); c.addEventListener('touchstart', para, { passive: true }); c.addEventListener('touchmove', para, { passive: true }); return () => { c.removeEventListener('touchstart', para); c.removeEventListener('touchmove', para); }; }, []);
  /** Gira em volta do meio do pedaço de mapa que aparece. */
  const eixo = () => { const c = dado!.m.getContainer(); return dado!.m.unproject([c.clientWidth / 2, Math.max(60, c.clientHeight - (dado!.o.fundo?.() ?? 0)) / 2]); };
  const desce = (e: React.PointerEvent<HTMLButtonElement>) => { if (!dado || e.button) return; e.currentTarget.setPointerCapture(e.pointerId); dedo.current = { x: e.clientX, b: dado.m.getBearing(), em: eixo(), andou: false }; };
  const anda = (e: React.PointerEvent) => {
    const d = dedo.current; if (!d || !dado) return; const dx = e.clientX - d.x; if (!d.andou && Math.abs(dx) < 5) return;
    if (!d.andou) { d.andou = true; naMao.add(dado.m); dado.o.aoGirar?.(); }
    dado.m.easeTo({ bearing: d.b - dx * 1.1, around: d.em as never, duration: 0 });
  };
  const solta = (e: React.PointerEvent) => {
    const d = dedo.current; dedo.current = null; if (!dado || !d) return; naMao.delete(dado.m); if (!d.andou && e.type === 'pointerup') vira();
  };
  const vira = () => { if (!dado) return; const b = dado.m.getBearing(); dado.o.aoGirar?.(); dado.m.easeTo({ bearing: Math.abs(b) < 1 ? 45 : 0, around: eixo() as never, duration: 480 }); };
  return <div ref={caixa} className={`gm ${className}`} role="group" aria-label="Visão do mapa">
    <button type="button" className={tres ? 'on' : ''} onClick={trocaRelevo} aria-pressed={tres} aria-label={tres ? 'Desligar o 3D' : 'Ligar o 3D'} data-testid="button-3d">3D</button>
    <button type="button" className="gm-b" onPointerDown={desce} onPointerMove={anda} onPointerUp={solta} onPointerCancel={solta} onClick={e => { if (e.detail === 0) vira(); }} aria-label="Girar o mapa" title="Arraste para girar. Toque para voltar ao norte." data-testid="button-bussola">
      <svg ref={agulha} viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="14" fill="none" stroke="currentColor" strokeOpacity=".2" strokeWidth="1.6" /><path d="M16 4.5 20.4 16h-8.8z" fill="#fa3c6e" /><path d="M16 27.500 11.600 16h8.800z" fill="currentColor" fillOpacity=".34" /></svg></button>
  </div>;
}
