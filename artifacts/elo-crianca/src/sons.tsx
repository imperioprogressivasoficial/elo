import { useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { Logo } from '@/components/elo-ui';
import { GRUPOS, ligarSom, tocar, urlDoSom, useSom, type Som } from '@/som';
import '@/sons.css';

/** Desenho do som: a altura das barras vem do próprio arquivo. */
function useOnda(s: Som) {
  const [bars, setBars] = useState<number[]>([]); const [secs, setSecs] = useState(0);
  useEffect(() => { let on = true;
    fetch(urlDoSom(s)).then(r => r.arrayBuffer()).then(b => new OfflineAudioContext(1, 1, 44100).decodeAudioData(b)).then(a => {
      if (!on) return; const d = a.getChannelData(0), n = 44, w = Math.floor(d.length / n), out: number[] = [];
      for (let i = 0; i < n; i++) { let m = 0; for (let j = 0; j < w; j += 6) m = Math.max(m, Math.abs(d[i * w + j])); out.push(m); }
      const top = Math.max(...out, .01); setBars(out.map(v => Math.max(.07, (v / top) ** .7))); setSecs(a.duration);
    }).catch(() => {}); return () => { on = false; };
  }, [s]); return { bars, secs };
}
function Linha({ s, nome, texto, on, onPlay }: { s: Som; nome: string; texto: string; on: boolean; onPlay: () => void }) {
  const { bars, secs } = useOnda(s);
  return <li className={on ? 'on' : ''}><button onClick={onPlay} aria-label={`${on ? 'Parar' : 'Ouvir'} ${nome}`} data-testid={`som-${s}`}>
    <span className="sn-play">{on ? <Pause size={19} fill="currentColor" /> : <Play size={19} fill="currentColor" />}</span>
    <span className="sn-txt"><b>{nome}</b><small>{texto}</small></span>
    <span className="sn-onda" aria-hidden="true" style={{ '--t': `${secs}s` } as React.CSSProperties}>{bars.map((v, i) => <i key={i} style={{ height: `${v * 100}%`, '--k': i / 44 } as React.CSSProperties} />)}</span>
  </button></li>;
}
/** Página para ouvir todos os sons do app. */
export default function SonsPage() {
  const ligado = useSom(); const [on, setOn] = useState<Som | null>(null); const stop = useRef<() => void>(() => {}); const fila = useRef<Som[]>([]);
  useEffect(() => () => { fila.current = []; stop.current(); }, []);
  const play = (s: Som, seguir = false) => {
    stop.current(); if (!seguir) fila.current = [];
    if (on === s && !seguir) { setOn(null); stop.current = () => {}; return; }
    setOn(s); stop.current = tocar(s, { sempre: true, fim: () => { const next = fila.current.shift(); if (next) window.setTimeout(() => play(next, true), 420); else setOn(null); } });
  };
  const todos = () => { if (fila.current.length || on) { fila.current = []; stop.current(); setOn(null); return; } const all = GRUPOS.flatMap(g => g.itens.map(i => i[0])); fila.current = all.slice(1); play(all[0], true); };
  return <div className="sn"><div className="sn-in">
    <header><Logo /></header>
    <h1>Os sons do ELO</h1>
    <p className="sn-lead">Dois intervalos presos pela mesma nota, como os dois elos da logo. Todos os sons nascem dessa frase: ré, lá, mi.</p>
    <div className="sn-act"><button className="sn-all" onClick={todos} data-testid="som-todos">{on ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}{on ? 'Parar' : 'Ouvir todos'}</button>
      <button className="sn-sw" role="switch" aria-checked={ligado} onClick={() => ligarSom(!ligado)} data-testid="som-liga"><span>Sons no app</span><i /></button></div>
    {GRUPOS.map(g => <section key={g.titulo}><h2>{g.titulo}</h2><ul>{g.itens.map(([s, nome, texto]) => <Linha key={s} s={s} nome={nome} texto={texto} on={on === s} onPlay={() => play(s)} />)}</ul></section>)}
    <p className="sn-nota">Não ouviu nada? Aumente o volume de mídia e, no iPhone, tire do modo silencioso. Os sons tocam com o app aberto. Com o app fechado, o aviso chega com o som do seu celular.</p>
  </div></div>;
}
