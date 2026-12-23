import { useEffect, useRef, useState } from 'react';
import { EloSymbol, EloWordmark } from '@/components/brand';
import { tocar } from '@/som';
import '@/inicio.css';

const KEY = 'elo.visto';
export const jaViu = () => { try { return !!localStorage.getItem(KEY); } catch { return true; } };
export const marcarVisto = () => { try { localStorage.setItem(KEY, '1'); } catch { /* modo privado */ } };
const SLIDES = [
  { img: '/inicio/1.webp', pos: '50% 34%', title: 'Embarcou? Você sabe na hora.', text: 'O motorista aproxima o celular da pulseira e o aviso chega para você.' },
  { img: '/inicio/2.webp', pos: '60% 30%', title: 'Veja a van chegando.', text: 'O caminho, as paradas antes do seu filho e quanto tempo falta.' },
  { img: '/inicio/3.webp', pos: '50% 40%', title: 'Uma pulseira. Sem bateria.', text: 'Fica no pulso da criança e não precisa carregar.' },
];
/** Primeira abertura do app: três telas de apresentação, que passam sozinhas ou com o dedo. */
export function BoasVindas({ principal, secundario }: { principal: { texto: string; fazer: () => void }; secundario?: { texto: string; fazer: () => void } }) {
  const [i, setI] = useState(0), box = useRef<HTMLDivElement>(null), hold = useRef(false);
  const go = (n: number) => box.current?.scrollTo({ left: n * box.current.clientWidth, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  useEffect(() => { if (matchMedia('(prefers-reduced-motion: reduce)').matches) return; const t = window.setTimeout(() => { if (!hold.current && i < SLIDES.length - 1) go(i + 1); }, 4600); return () => clearTimeout(t); }, [i]);
  const end = (fn: () => void) => () => { marcarVisto(); tocar('abertura'); fn(); };
  return <div className="ini" data-testid="boas-vindas">
    <div className="ini-logo"><EloSymbol className="h-[22px] w-auto text-[#04C6BF]" /><EloWordmark className="h-[17px] w-auto text-[#04C6BF]" /></div>
    <div className="ini-s" ref={box} onPointerDown={() => { hold.current = true; }} onScroll={e => { const el = e.currentTarget; setI(Math.round(el.scrollLeft / Math.max(1, el.clientWidth))); }}>
      {SLIDES.map((s, n) => <section key={s.img} className={i === n ? 'on' : ''} aria-roledescription="tela" aria-label={`${n + 1} de ${SLIDES.length}`}><div className="ini-f"><img src={s.img} alt="" style={{ objectPosition: s.pos }} fetchPriority={n ? 'low' : 'high'} /></div><div className="ini-t"><h1 className="brand-font">{s.title}</h1><p>{s.text}</p></div></section>)}
    </div>
    <div className="ini-b"><div className="ini-d" role="tablist" aria-label="Telas">{SLIDES.map((s, n) => <button key={s.img} role="tab" aria-selected={i === n} aria-label={`Tela ${n + 1}`} className={i === n ? 'on' : ''} onClick={() => { hold.current = true; go(n); }} />)}</div>
      <button className="ini-p" onClick={end(principal.fazer)} data-testid="ini-principal">{principal.texto}</button>
      {secundario && <button className="ini-2" onClick={end(secundario.fazer)} data-testid="ini-secundario">{secundario.texto}</button>}
    </div>
  </div>;
}
