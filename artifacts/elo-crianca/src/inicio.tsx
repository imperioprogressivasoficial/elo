import { useEffect, useState } from 'react';
import { pronto } from '@/abertura';
import { Logo } from '@/components/elo-ui';
import { tocar } from '@/som';
import '@/inicio.css';

const KEY = 'elo.visto';
export const jaViu = () => { try { return !!localStorage.getItem(KEY); } catch { return true; } };
export const marcarVisto = () => { try { localStorage.setItem(KEY, '1'); } catch { /* modo privado */ } };
const SLIDES = [
  { img: '/inicio/embarque.webp', pos: '40% 60%', title: 'Embarcou? Você sabe na hora.', text: 'O motorista lê a pulseira e o aviso chega no seu celular.' },
  { img: '/inicio/2.webp', pos: '60% 30%', title: 'Veja a van chegando.', text: 'O caminho, as paradas e quanto tempo falta até a sua casa.' },
  { img: '/inicio/pulseiras-branco.webp', pos: '50% 50%', title: 'Uma pulseira. Sem bateria.', text: 'Fica no pulso da criança e não precisa carregar.', produto: true },
  { img: '/inicio/pai.webp', pos: '55% 25%', title: 'No trabalho, você acompanha.', text: 'Pai, mãe e avós, cada um no próprio celular.' },
];
const TEMPO = 4600;
/** Primeira abertura do app: as telas passam sozinhas. O dedo não troca a foto. */
export function BoasVindas({ principal, secundario }: { principal: { texto: string; fazer: () => void }; secundario?: { texto: string; fazer: () => void } }) {
  const [i, setI] = useState(0);
  useEffect(() => { pronto(); }, []);
  useEffect(() => { const t = window.setTimeout(() => setI(n => (n + 1) % SLIDES.length), TEMPO); return () => clearTimeout(t); }, [i]);
  const fim = (fn: () => void) => () => { marcarVisto(); tocar('abertura'); fn(); };
  return <div className={`ini ${SLIDES[i].produto ? 'claro' : ''}`} data-testid="boas-vindas">
    <div className="ini-logo"><span className="l1"><Logo pequeno semLink light /></span><span className="l2"><Logo pequeno semLink light /></span></div>
    <div className="ini-s">{SLIDES.map((s, n) => <div key={s.img} className={`ini-f ${s.produto ? 'produto' : ''} ${i === n ? 'on' : ''}`}><img src={s.img} alt="" draggable={false} style={{ objectPosition: s.pos }} fetchPriority={n ? 'low' : 'high'} /></div>)}
      <div className="ini-d" aria-hidden="true">{SLIDES.map((s, n) => <i key={s.img} className={n < i ? 'foi' : n === i ? 'on' : ''} />)}</div></div>
    <div className="ini-t" aria-live="off">{SLIDES.map((s, n) => <div key={s.img} className={i === n ? 'on' : ''} aria-hidden={i !== n}><h1 className="brand-font">{s.title}</h1><p>{s.text}</p></div>)}</div>
    <div className="ini-b"><button className="ini-p" onClick={fim(principal.fazer)} data-testid="ini-principal">{principal.texto}</button>
      {secundario && <button className="ini-2" onClick={fim(secundario.fazer)} data-testid="ini-secundario">{secundario.texto}</button>}</div>
  </div>;
}
