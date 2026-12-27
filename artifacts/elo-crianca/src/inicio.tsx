import { useEffect, useState } from 'react';
import { pronto } from '@/abertura';
import { Logo } from '@/components/elo-ui';
import { tocar } from '@/som';
import '@/inicio.css';

const KEY = 'elo.visto';
export const jaViu = () => { try { return !!localStorage.getItem(KEY); } catch { return true; } };
export const marcarVisto = () => { try { localStorage.setItem(KEY, '1'); } catch { /* modo privado */ } };
const SLIDES: { img: string; pos: string; title: string; text: string }[] = [
  { img: '/inicio/embarque.webp', pos: '58% 50%', title: 'Embarcou? Você sabe na hora.', text: 'O motorista arrasta para o lado e o aviso chega no seu celular.' },
  { img: '/inicio/foto-mae.webp', pos: '50% 38%', title: 'Veja a van chegando.', text: 'O caminho, as paradas e quanto tempo falta até a sua casa.' },
  { img: '/inicio/irmaos-2.webp', pos: '50% 26%', title: 'Mais de um filho? Um só app.', text: 'Cada criança com o transporte dela, no mesmo mapa.' },
  { img: '/inicio/chegada-2.webp', pos: '50% 40%', title: 'Desceu da van? Você também sabe.', text: 'O horário do desembarque fica no histórico.' },
];
const TEMPO = 4600;
/** Primeira abertura do app: as telas passam sozinhas. O dedo não troca a foto. */
export function BoasVindas({ principal, secundario }: { principal: { texto: string; fazer: () => void }; secundario?: { texto: string; fazer: () => void } }) {
  const [i, setI] = useState(0), [vai, setVai] = useState(false);
  // Só começa a contar quando a abertura sai da frente.
  useEffect(() => { const t = window.setInterval(() => { if (!document.getElementById('abre')) { setVai(true); clearInterval(t); } }, 80); return () => clearInterval(t); }, []);
  useEffect(() => { pronto(); }, []);
  useEffect(() => { if (!vai) return; const t = window.setTimeout(() => setI(n => (n + 1) % SLIDES.length), TEMPO); return () => clearTimeout(t); }, [i, vai]);
  const fim = (fn: () => void) => () => { marcarVisto(); tocar('abertura'); fn(); };
  return <div className="ini" data-testid="boas-vindas">
    <div className="ini-logo"><Logo pequeno semLink light /></div>
    <div className="ini-s">{SLIDES.map((s, n) => <div key={s.img} className={`ini-f ${i === n ? 'on' : ''}`}><img src={s.img} alt="" draggable={false} style={{ objectPosition: s.pos }} fetchPriority={n ? 'low' : 'high'} /></div>)}
      <div className="ini-d" aria-hidden="true">{SLIDES.map((s, n) => <i key={s.img} className={n < i ? 'foi' : n === i && vai ? 'on' : ''} />)}</div></div>
    <div className="ini-t" aria-live="off">{SLIDES.map((s, n) => <div key={s.img} className={i === n ? 'on' : ''} aria-hidden={i !== n}><h1 className="brand-font">{s.title}</h1><p>{s.text}</p></div>)}</div>
    <div className="ini-b"><button className="ini-p" onClick={fim(principal.fazer)} data-testid="ini-principal">{principal.texto}</button>
      {secundario && <button className="ini-2" onClick={fim(secundario.fazer)} data-testid="ini-secundario">{secundario.texto}</button>}</div>
  </div>;
}
