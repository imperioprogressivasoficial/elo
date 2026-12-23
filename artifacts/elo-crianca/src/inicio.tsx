import { useEffect, useRef, useState } from 'react';
import { pronto } from '@/abertura';
import { Logo } from '@/components/elo-ui';
import { tocar } from '@/som';
import '@/inicio.css';

const KEY = 'elo.visto';
export const jaViu = () => { try { return !!localStorage.getItem(KEY); } catch { return true; } };
export const marcarVisto = () => { try { localStorage.setItem(KEY, '1'); } catch { /* modo privado */ } };
const SLIDES: { img: string; video?: string; pos: string; title: string; text: string; produto?: boolean }[] = [
  { img: '/inicio/foto-embarque.webp', video: '/inicio/embarque.mp4', pos: '50% 46%', title: 'Embarcou? Você sabe na hora.', text: 'O motorista lê a pulseira e o aviso chega no seu celular.' },
  { img: '/inicio/foto-mae.webp', pos: '50% 38%', title: 'Veja a van chegando.', text: 'O caminho, as paradas e quanto tempo falta até a sua casa.' },
  { img: '/inicio/pulseiras-branco.webp', pos: '50% 50%', title: 'Uma pulseira. Sem bateria.', text: 'Fica no pulso da criança e não precisa carregar.', produto: true },
  { img: '/inicio/foto-irmaos.webp', pos: '50% 26%', title: 'Mais de um filho? Um só app.', text: 'Cada criança com a pulseira dela, no mesmo mapa.' },
  { img: '/inicio/chegada.webp', video: '/inicio/chegada.mp4', pos: '50% 34%', title: 'Desceu da van? Você também sabe.', text: 'O horário do desembarque fica no histórico.' },
];
/** O vídeo entra por cima da foto só quando começa a tocar; se o celular não deixar, a foto fica. */
function Filme({ src, pos, toca }: { src: string; pos: string; toca: boolean }) {
  const ref = useRef<HTMLVideoElement>(null), [ok, setOk] = useState(false);
  useEffect(() => { const v = ref.current; if (!v) return; if (toca) { v.currentTime = 0; void v.play().catch(() => undefined); } else { const t = window.setTimeout(() => { v.pause(); setOk(false); }, 800); return () => clearTimeout(t); } return undefined; }, [toca]);
  return <video ref={ref} src={src} muted playsInline preload="auto" aria-hidden="true" tabIndex={-1} className={ok ? 'ok' : ''} style={{ objectPosition: pos }} onPlaying={() => setOk(true)} />;
}
const TEMPO = 4600;
/** Primeira abertura do app: as telas passam sozinhas. O dedo não troca a foto. */
export function BoasVindas({ principal, secundario }: { principal: { texto: string; fazer: () => void }; secundario?: { texto: string; fazer: () => void } }) {
  const [i, setI] = useState(0), [vai, setVai] = useState(false);
  // Só começa a contar quando a abertura sai da frente.
  useEffect(() => { const t = window.setInterval(() => { if (!document.getElementById('abre')) { setVai(true); clearInterval(t); } }, 80); return () => clearInterval(t); }, []);
  useEffect(() => { pronto(); }, []);
  useEffect(() => { if (!vai) return; const t = window.setTimeout(() => setI(n => (n + 1) % SLIDES.length), TEMPO); return () => clearTimeout(t); }, [i, vai]);
  const fim = (fn: () => void) => () => { marcarVisto(); tocar('abertura'); fn(); };
  return <div className={`ini ${SLIDES[i].produto ? 'claro' : ''}`} data-testid="boas-vindas">
    <div className="ini-logo"><span className="l1"><Logo pequeno semLink light /></span><span className="l2"><Logo pequeno semLink light /></span></div>
    <div className="ini-s">{SLIDES.map((s, n) => <div key={s.img} className={`ini-f ${s.produto ? 'produto' : ''} ${i === n ? 'on' : ''}`}><img src={s.img} alt="" draggable={false} style={{ objectPosition: s.pos }} fetchPriority={n ? 'low' : 'high'} />{s.video && <Filme src={s.video} pos={s.pos} toca={vai && i === n} />}</div>)}
      <div className="ini-d" aria-hidden="true">{SLIDES.map((s, n) => <i key={s.img} className={n < i ? 'foi' : n === i && vai ? 'on' : ''} />)}</div></div>
    <div className="ini-t" aria-live="off">{SLIDES.map((s, n) => <div key={s.img} className={i === n ? 'on' : ''} aria-hidden={i !== n}><h1 className="brand-font">{s.title}</h1><p>{s.text}</p></div>)}</div>
    <div className="ini-b"><button className="ini-p" onClick={fim(principal.fazer)} data-testid="ini-principal">{principal.texto}</button>
      {secundario && <button className="ini-2" onClick={fim(secundario.fazer)} data-testid="ini-secundario">{secundario.texto}</button>}</div>
  </div>;
}
