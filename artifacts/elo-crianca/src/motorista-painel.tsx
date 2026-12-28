import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { LocateFixed } from 'lucide-react';

export type Pos = 'baixo' | 'meio' | 'alto';
const LARGO = '(min-width: 1024px) and (min-height: 500px)';
/**
 * O mapa é a tela e o painel desliza por cima dele, com três paradas: embaixo (o mapa inteiro), no meio (a próxima
 * viagem) e no alto (tudo). No computador os dois ficam lado a lado e nada desliza.
 */
export function Painel({ mapa, botao, topo, resumo, verMapa, onCentro, children }: { /** Muda quando alguém pede para ver algo no mapa. */ verMapa: number; mapa: (o: { fundo: number; centro: number; onMexeu: () => void }) => React.ReactNode; /** Acompanha o botão de centralizar. */ botao?: React.ReactNode; topo: React.ReactNode; /** Tocou em centralizar. */ onCentro?: () => void; resumo: React.ReactNode; children: React.ReactNode }) {
  const palco = useRef<HTMLDivElement>(null), folha = useRef<HTMLDivElement>(null), rola = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<Pos>('meio'), [fundo, setFundo] = useState(0), [centro, setCentro] = useState(0);
  const agora = useRef<Pos>('meio'), y = useRef(0), par = useRef({ alto: 0, meio: 0, baixo: 0 }), dedo = useRef(false);

  const poe = (v: number, anima: boolean) => {
    const f = folha.current; if (!f) return;
    y.current = v; const { meio, baixo } = par.current;
    f.style.transition = anima && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'transform .46s cubic-bezier(.22, 1, .36, 1)' : 'none';
    f.style.transform = `translate3d(0, ${v}px, 0)`;
    f.style.setProperty('--p', String(Math.min(1, Math.max(0, (v - meio) / Math.max(1, baixo - meio)))));
  };
  const vai = useCallback((p: Pos, anima = true) => {
    agora.current = p; setPos(p); poe(par.current[p], anima);
    if (p !== 'alto' && rola.current) rola.current.scrollTop = 0;
    if (p !== 'alto' && folha.current) setFundo(Math.round(folha.current.offsetHeight - par.current[p]));
  }, []);

  // As paradas saem do tamanho real da tela e do cartão: no meio, os botões do trajeto ficam sempre à vista.
  useLayoutEffect(() => {
    const mede = () => {
      const f = folha.current, r = rola.current, p = palco.current; if (!f || !r || !p) return;
      if (matchMedia(LARGO).matches) { f.style.transform = f.style.transition = ''; f.style.setProperty('--p', '0'); agora.current = 'meio'; setPos('meio'); setFundo(0); return; }
      const h = f.offsetHeight, barra = parseFloat(getComputedStyle(r).paddingBottom) || 0, botoes = r.querySelector<HTMLElement>('.dv-acoes') ?? r.querySelector<HTMLElement>('.tj-esc') ?? r.querySelector<HTMLElement>('.dv-vazio');
      const ate = botoes ? botoes.getBoundingClientRect().bottom - r.getBoundingClientRect().top + r.scrollTop + r.offsetTop + 18 : h * .5;
      const mini = (f.querySelector<HTMLElement>('.dv-min')?.offsetHeight ?? 60) + 26;
      par.current = { alto: 0, meio: Math.max(0, h - Math.min(ate + barra, p.clientHeight * .7)), baixo: Math.max(0, h - mini - barra + 14) };
      if (!dedo.current) vai(agora.current, false);
    };
    mede(); const ro = new ResizeObserver(mede); [palco.current, rola.current?.firstElementChild].forEach(e => e && ro.observe(e));
    return () => ro.disconnect();
  }, [vai]);

  useEffect(() => {
    const f = folha.current, r = rola.current; if (!f || !r) return;
    let d: { x: number; y: number; de: number; puxa: boolean | null; uy: number; ut: number; v: number } | null = null;
    const inicio = (e: TouchEvent) => {
      if (e.touches.length !== 1 || matchMedia(LARGO).matches) { d = null; return; }
      const t = e.touches[0]; d = { x: t.clientX, y: t.clientY, de: y.current, puxa: null, uy: t.clientY, ut: e.timeStamp, v: 0 };
    };
    const move = (e: TouchEvent) => {
      if (!d || e.touches.length !== 1) return;
      const t = e.touches[0], dx = t.clientX - d.x, dy = t.clientY - d.y;
      if (d.puxa === null) {
        if (Math.abs(dx) < 5 && Math.abs(dy) < 5) return;
        // No alto, o dedo rola a lista; só puxa o painel quando ela já está no começo.
        d.puxa = Math.abs(dy) > Math.abs(dx) && !(agora.current === 'alto' && (dy < 0 || r.scrollTop > 1));
        if (!d.puxa) return;
        dedo.current = true; f.dataset.dedo = ''; d.y = t.clientY; d.de = new DOMMatrix(getComputedStyle(f).transform).m42;
      }
      if (!d.puxa) return;
      if (e.cancelable) e.preventDefault();
      const dt = e.timeStamp - d.ut; if (dt > 0) { d.v = d.v * .35 + ((t.clientY - d.uy) / dt) * .65; d.uy = t.clientY; d.ut = e.timeStamp; }
      const alvo = d.de + t.clientY - d.y, { baixo } = par.current;
      r.scrollTop = Math.max(0, -alvo); // passou do alto: a lista continua rolando no mesmo gesto
      poe(alvo > baixo ? baixo + (alvo - baixo) * .25 : Math.max(0, alvo), false);
    };
    const fim = (e: TouchEvent) => {
      if (!d?.puxa) { d = null; return; }
      const v = e.timeStamp - d.ut > 90 ? 0 : d.v, de = d.de, resto = r.scrollTop; d = null; dedo.current = false; delete f.dataset.dedo;
      if (resto > 0) { agora.current = 'alto'; setPos('alto'); poe(0, true); if (v < -.2) r.scrollBy({ top: -v * 320, behavior: 'smooth' }); return; }
      // Peteleco leva à parada seguinte naquele sentido; devagar, fica na mais perto do dedo.
      const { meio } = par.current, p = Math.abs(v) < .25 ? y.current : v > 0 ? (de < meio - 8 && y.current < meio ? meio : par.current.baixo) : de > meio + 8 && y.current > meio ? meio : 0;
      vai((['alto', 'meio', 'baixo'] as Pos[]).reduce((a, b) => (Math.abs(par.current[b] - p) < Math.abs(par.current[a] - p) ? b : a)));
    };
    // Mouse e teclado: a roda sobe e desce o painel, e o foco traz para a tela o que estava escondido.
    let descanso = 0;
    const roda = (e: WheelEvent) => {
      if (matchMedia(LARGO).matches || Math.abs(e.deltaY) < 4) return; const p = agora.current;
      if (p === 'alto' && (e.deltaY > 0 || r.scrollTop > 0)) { descanso = e.timeStamp; return; }
      e.preventDefault(); if (e.timeStamp - descanso < 420) return; descanso = e.timeStamp;
      vai(e.deltaY > 0 ? (p === 'baixo' ? 'meio' : 'alto') : p === 'alto' ? 'meio' : 'baixo');
    };
    const foco = (e: FocusEvent) => { const el = e.target as HTMLElement; if (!dedo.current && !matchMedia(LARGO).matches && el.matches(':focus-visible') && r.contains(el) && el.getBoundingClientRect().bottom > innerHeight - 90) vai('alto'); };
    f.addEventListener('touchstart', inicio, { passive: true }); f.addEventListener('touchmove', move, { passive: false }); f.addEventListener('touchend', fim); f.addEventListener('touchcancel', fim); f.addEventListener('wheel', roda, { passive: false }); f.addEventListener('focusin', foco);
    return () => { f.removeEventListener('touchstart', inicio); f.removeEventListener('touchmove', move); f.removeEventListener('touchend', fim); f.removeEventListener('touchcancel', fim); f.removeEventListener('wheel', roda); f.removeEventListener('focusin', foco); };
  }, [vai]);

  useEffect(() => { if (verMapa && !matchMedia(LARGO).matches) vai('baixo'); }, [verMapa, vai]);
  const mexeu = useCallback(() => { if (!matchMedia(LARGO).matches && agora.current !== 'baixo') vai('baixo'); }, [vai]);
  return <div className="dv-palco" ref={palco} data-pos={pos}>
    <div className="dv-mapa" style={{ '--fundo': `${fundo}px` } as React.CSSProperties}>{mapa({ fundo, centro, onMexeu: mexeu })}{topo}</div>
    <div className="dv-folha" ref={folha} data-pos={pos} data-testid="dv-folha">
      {botao}
      <button type="button" className="dv-mira" onClick={() => { setCentro(n => n + 1); onCentro?.(); }} aria-label="Ir para onde estou" data-testid="dv-mira"><LocateFixed size={20} /></button>
      <button type="button" className="dv-puxa" onClick={() => vai(pos === 'baixo' ? 'meio' : pos === 'meio' ? 'baixo' : 'meio')} aria-label={pos === 'baixo' ? 'Abrir o painel' : 'Ver o mapa'} data-testid="dv-puxa"><span className="dv-alca" /></button>
      <div className="dv-min" inert={pos !== 'baixo'} onClick={e => { if (!(e.target as Element).closest('button')) vai('meio'); }}>{resumo}</div>
      <div className="dv-rola" ref={rola} inert={pos === 'baixo'}><div className="dv-cont">{children}</div></div>
    </div></div>;
}
