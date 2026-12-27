import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { Check, ChevronRight, LoaderCircle } from 'lucide-react';
import './desliza.css';

type Tom = 'ir' | 'fim' | 'alerta' | 'claro';
/** Até onde o dedo precisa ir. Menos que isso volta sozinho: esbarrão com a van balançando não registra nada. */
const BASTA = 0.72;
/** Leitor de tela e teclado não arrastam: o toque deles chega sem tamanho nem pressão. */
const virtual = (e: PointerEvent) => (e.width === 0 && e.height === 0) || (e.width === 1 && e.height === 1 && e.pressure === 0 && e.pointerType === 'mouse');

/**
 * Deslizar para a direita com um dedo: o anel anda pela trilha e encaixa no outro, como dois elos.
 * É assim que se inicia, embarca, desce e encerra. Vale quando o dedo solta: o som e a voz do celular só tocam depois de um gesto completo. `onFim` devolve `false` quando não deu certo e o anel volta.
 */
export function Desliza({ texto, feito, onFim, tom = 'ir', menor, disabled, icone, test, className = '' }: { texto: ReactNode; /** Lido no fim, por um instante. */ feito?: string; onFim: () => unknown; tom?: Tom; menor?: boolean; disabled?: boolean; icone?: ReactNode; test?: string; className?: string }) {
  const el = useRef<HTMLButtonElement>(null), de = useRef<number | null>(null), onde = useRef(0), tem = useRef(true), solto = useRef(0), falso = useRef(false);
  const [fase, setFase] = useState<'solto' | 'indo' | 'feito'>('solto'), [dica, setDica] = useState(false);
  useEffect(() => { tem.current = true; return () => { tem.current = false; }; }, []);
  const fim = () => { const b = el.current!; return b.clientWidth - b.clientHeight; };
  const vai = (x: number) => { const b = el.current; if (!b) return; onde.current = x; b.style.setProperty('--x', `${x}px`); b.style.setProperty('--p', String(x / Math.max(1, fim()))); };
  const volta = () => { de.current = null; el.current?.classList.remove('puxa', 'basta'); vai(0); };
  const conclui = async () => {
    if (fase !== 'solto') return;
    de.current = null; el.current?.classList.remove('puxa', 'basta'); vai(fim()); setFase('indo'); navigator.vibrate?.(20);
    let ok: unknown; try { ok = await onFim(); } catch { ok = false; }
    if (!tem.current) return;
    if (ok === false) { setFase('solto'); volta(); return; }
    setFase('feito'); await new Promise(r => window.setTimeout(r, 700));
    if (tem.current) { setFase('solto'); volta(); }
  };
  const desce = (e: PointerEvent<HTMLButtonElement>) => {
    falso.current = virtual(e.nativeEvent as unknown as PointerEvent);
    if (disabled || fase !== 'solto' || falso.current || (e.pointerType === 'mouse' && e.button !== 0)) return;
    de.current = e.clientX; solto.current = e.pointerId; e.currentTarget.setPointerCapture(e.pointerId); e.currentTarget.classList.add('puxa');
  };
  const move = (e: PointerEvent<HTMLButtonElement>) => {
    if (de.current === null || e.pointerId !== solto.current) return;
    const max = fim(), x = Math.min(max, Math.max(0, e.clientX - de.current)), basta = x >= max * BASTA;
    if (basta !== e.currentTarget.classList.contains('basta')) { e.currentTarget.classList.toggle('basta', basta); if (basta) navigator.vibrate?.(8); }
    vai(x);
  };
  const larga = (e: PointerEvent<HTMLButtonElement>) => {
    if (de.current === null || e.pointerId !== solto.current) return;
    if (onde.current >= fim() * BASTA) { void conclui(); return; }
    // Só tocou: o anel mostra o caminho em vez de não fazer nada.
    if (onde.current < 8) { setDica(true); window.setTimeout(() => { if (tem.current) setDica(false); }, 720); }
    volta();
  };
  return <button ref={el} type="button" className={`dz ${tom} ${menor ? 'menor' : ''} ${fase} ${dica ? 'dica' : ''} ${className}`} disabled={disabled} aria-busy={fase === 'indo'} data-testid={test} data-desliza=""
    onPointerDown={desce} onPointerMove={move} onPointerUp={larga} onPointerCancel={volta} onContextMenu={e => e.preventDefault()}
    onClick={e => { if (e.detail === 0 || falso.current) { falso.current = false; void conclui(); } }}>
    <span className="dz-cheio" aria-hidden="true" /><span className="dz-alvo" aria-hidden="true" />
    <span className="dz-t">{texto}</span><span className="dz-s" aria-hidden="true">Solte</span>{feito && <span className="dz-f" aria-hidden={fase !== 'feito'}>{feito}</span>}
    <span className="dz-anel" aria-hidden="true">{fase === 'indo' ? <LoaderCircle className="animate-spin" /> : fase === 'feito' ? <Check strokeWidth={3.2} /> : icone ?? <ChevronRight strokeWidth={3} />}</span>
  </button>;
}
