import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'wouter';
import { Lente } from '@/components/lente';
import { tocar } from '@/som';
import '@/barra.css';

export type BarItem = { href: string; label: string; test: string; icon: (on: boolean) => React.ReactNode };
/** Até este número de abas a barra cabe inteira na tela. Com mais abas, ela rola de lado. */
const FITS = 5;
const START = 6, EDGE = 46;

/** Barra flutuante do celular. Toque para abrir ou segure a seleção e arraste até a aba. */
export function TabBar({ items, active, label, className = '', testId }: { items: BarItem[]; active: number; label: string; className?: string; testId?: string }) {
  const [, go] = useLocation();
  const track = useRef<HTMLDivElement>(null), scroller = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; x: number; from: number; now: number; on: boolean } | null>(null);
  const swallow = useRef(false), frame = useRef(0);
  const [over, setOver] = useState<number | null>(null);
  const long = items.length > FITS, n = items.length;

  useEffect(() => {
    const s = scroller.current; if (!s || active < 0) return;
    const w = s.scrollWidth / n;
    s.scrollTo({ left: w * active - (s.clientWidth - w) / 2, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [active, n]);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const place = () => {
    const d = drag.current, t = track.current; if (!d || !t) return;
    const box = t.getBoundingClientRect(), w = box.width / n;
    const at = Math.min(Math.max(d.now - box.left - w / 2, 0), box.width - w);
    t.style.setProperty('--x', `${at}px`);
    setOver(prev => { const next = Math.round(at / w); if (prev !== null && prev !== next) navigator.vibrate?.(6); return next; });
  };
  const follow = () => {
    const d = drag.current, s = scroller.current; if (!d?.on || !s) return;
    const box = s.getBoundingClientRect();
    const push = d.now < box.left + EDGE ? -7 : d.now > box.right - EDGE ? 7 : 0;
    if (long && push) { s.scrollLeft += push; place(); }
    frame.current = requestAnimationFrame(follow);
  };
  const down = (e: React.PointerEvent) => {
    swallow.current = false;
    if (e.button !== 0 || drag.current) return;
    const at = (e.target as HTMLElement).closest<HTMLElement>('[data-i]'); if (!at) return;
    const from = Number(at.dataset.i);
    // Na barra que rola, só a aba acesa arrasta a seleção. O resto do dedo rola os ícones.
    if (long && from !== active) return;
    drag.current = { id: e.pointerId, x: e.clientX, from, now: e.clientX, on: false };
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current; if (!d || d.id !== e.pointerId) return;
    d.now = e.clientX;
    if (!d.on) {
      if (Math.abs(d.now - d.x) < START) return;
      d.on = true; swallow.current = true;
      try { track.current?.setPointerCapture(d.id); } catch { /* o dedo já saiu */ }
      frame.current = requestAnimationFrame(follow);
    }
    place();
  };
  const end = (e: React.PointerEvent, keep: boolean) => {
    const d = drag.current; if (!d || d.id !== e.pointerId) return;
    drag.current = null; cancelAnimationFrame(frame.current);
    if (!d.on) return;
    const to = over; setOver(null); track.current?.style.removeProperty('--x');
    window.setTimeout(() => { swallow.current = false; }, 60);
    if (keep && to !== null && to !== active) { tocar('toque'); go(items[to].href); }
  };

  const lit = over ?? active;
  // Ao rolar para baixo a barra encolhe e deixa o conteúdo aparecer; ao subir, volta. Como no iPhone.
  const [mini, setMini] = useState(false);
  useEffect(() => {
    let last = window.scrollY, turn = last, raf = 0;
    const on = () => { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; const y = Math.max(0, window.scrollY), down = y > last;
      if ((y > last) !== (last > turn)) turn = last; last = y;
      if (y < 40 || (!down && turn - y > 14)) setMini(false); else if (down && y - turn > 28) setMini(true); }); };
    window.addEventListener('scroll', on, { passive: true });
    return () => { window.removeEventListener('scroll', on); cancelAnimationFrame(raf); };
  }, []);
  useEffect(() => setMini(false), [active]);
  const nav = useRef<HTMLElement>(null);
  return <nav ref={nav} className={`tb ${long ? 'tb-long' : ''} ${mini && over === null ? 'mini' : ''} ${className}`} aria-label={label} data-testid={testId}>
    <Lente id="tb-lente" alvo={nav} />
    <span className="tb-v" aria-hidden="true" /><span className="tb-luz" aria-hidden="true" />
    <div className="tb-s" ref={scroller}>
      <div className={`tb-in ${over !== null ? 'drag' : ''}`} ref={track} style={{ '--n': n, '--i': Math.max(lit, 0) } as React.CSSProperties} onPointerDown={down} onPointerMove={move} onPointerUp={e => end(e, true)} onPointerCancel={e => end(e, false)} onClickCapture={e => { if (swallow.current) { e.preventDefault(); e.stopPropagation(); swallow.current = false; } }}>
        <span className="tb-b" aria-hidden="true" style={{ opacity: lit < 0 ? 0 : 1 }} />
        {items.map((it, i) => <Link key={it.href} href={it.href} draggable={false} onClick={() => { if (i !== active) tocar('toque'); }} data-i={i} className={`tb-a ${lit === i ? 'on' : ''}`} aria-current={active === i ? 'page' : undefined} data-testid={it.test}>{it.icon(lit === i)}<span>{it.label}</span></Link>)}
      </div>
    </div>
  </nav>;
}
