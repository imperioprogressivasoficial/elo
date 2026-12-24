import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { tocar } from '@/som';
import { bahiaToday } from '@/trajeto';
import '@/folha.css';

/** Folha que sobe de baixo. Fecha no X, no fundo e no Esc, e sai com a mesma suavidade com que entrou. */
export function Folha({ titulo, onClose, children, test }: { titulo: string; onClose: () => void; children: React.ReactNode | ((fechar: (depois?: () => void) => void) => React.ReactNode); test?: string }) {
  const [saindo, setSaindo] = useState(false), caixa = useRef<HTMLDivElement>(null), volta = useRef<Element | null>(null);
  const fechar = (depois?: () => void) => { if (saindo) return; setSaindo(true); window.setTimeout(() => { onClose(); depois?.(); }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 170); };
  const ref = useRef(fechar); ref.current = fechar;
  useEffect(() => {
    volta.current = document.activeElement; const old = document.body.style.overflow; document.body.style.overflow = 'hidden'; caixa.current?.focus({ preventScroll: true });
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { ref.current(); return; }
      if (e.key !== 'Tab' || !caixa.current) return;
      const f = [...caixa.current.querySelectorAll<HTMLElement>('button:not([disabled]),a[href],input,textarea')]; if (!f.length) return;
      if (e.shiftKey && (document.activeElement === f[0] || document.activeElement === caixa.current)) { e.preventDefault(); f.at(-1)!.focus(); } else if (!e.shiftKey && document.activeElement === f.at(-1)) { e.preventDefault(); f[0].focus(); }
    };
    window.addEventListener('keydown', tecla);
    return () => { document.body.style.overflow = old; window.removeEventListener('keydown', tecla); (volta.current as HTMLElement | null)?.focus?.({ preventScroll: true }); };
  }, []);
  return createPortal(<div className={`fol ${saindo ? 'sai' : ''}`} onClick={e => { if (e.target === e.currentTarget) fechar(); }} data-testid={test ?? 'folha'}>
    <div className="fol-c" role="dialog" aria-modal="true" aria-label={titulo} tabIndex={-1} ref={caixa}>
      <span className="fol-a" aria-hidden="true" /><div className="fol-t"><h2>{titulo}</h2><button type="button" className="fol-x" onClick={() => fechar()} aria-label="Fechar" data-testid="folha-fechar"><X size={20} /></button></div>
      <div className="fol-m">{typeof children === 'function' ? children(fechar) : children}</div>
    </div>
  </div>, document.body);
}

/** Escolhas em pílulas: vale só depois de Aplicar. */
export function FolhaEscolha({ titulo, valor, opcoes, onAplicar, onClose, test }: { titulo: string; valor: string; opcoes: [string, string][]; onAplicar: (v: string) => void; onClose: () => void; test: string }) {
  const [v, setV] = useState(valor);
  return <Folha titulo={titulo} onClose={onClose} test={test}>{fechar => <><div className="fol-op" role="radiogroup" aria-label={titulo}>{opcoes.map(([k, t]) => <button key={k} type="button" role="radio" aria-checked={v === k} onClick={() => { tocar('toque'); setV(k); }} data-testid={`op-${k}`}>{t}</button>)}</div>
    <button type="button" className="fol-b" onClick={() => { onAplicar(v); fechar(); }} data-testid="folha-aplicar">Aplicar</button></>}</Folha>;
}

const MES = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' }), DIA = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const iso = (a: number, m: number, d: number) => new Date(Date.UTC(a, m, d, 12)).toISOString().slice(0, 10);
export type Dias = { de: string; ate: string } | null;
/** Mês inteiro com um ponto rosa nos dias que têm viagem. Um toque escolhe o dia; o segundo, mais à frente, fecha o período. */
export function FolhaData({ valor, marcados, onAplicar, onClose }: { valor: Dias; marcados: Set<string>; onAplicar: (v: Dias) => void; onClose: () => void }) {
  const hoje = bahiaToday(), [v, setV] = useState<Dias>(valor), base = v?.ate ?? hoje;
  const [mes, setMes] = useState(() => ({ a: Number(base.slice(0, 4)), m: Number(base.slice(5, 7)) - 1 }));
  const fim = new Date(Date.UTC(mes.a, mes.m + 1, 0)).getUTCDate(), vazio = new Date(Date.UTC(mes.a, mes.m, 1)).getUTCDay(), ultimo = iso(mes.a, mes.m, 1).slice(0, 7) >= hoje.slice(0, 7);
  const anda = (n: number) => { tocar('toque'); setMes(x => { const d = new Date(Date.UTC(x.a, x.m + n, 1)); return { a: d.getUTCFullYear(), m: d.getUTCMonth() }; }); };
  const toca = (d: string) => { tocar('toque'); setV(x => (x && x.de === x.ate && d === x.de ? null : x && x.de === x.ate && d > x.de ? { de: x.de, ate: d } : { de: d, ate: d })); };
  return <Folha titulo="Data" onClose={onClose} test="folha-data">{fechar => <>
    <div className="cal-t"><b aria-live="polite">{MES.format(new Date(Date.UTC(mes.a, mes.m, 1)))}</b><span><button type="button" onClick={() => anda(-1)} aria-label="Mês anterior" data-testid="cal-antes"><ChevronLeft size={25} /></button><button type="button" onClick={() => anda(1)} disabled={ultimo} aria-label="Próximo mês"><ChevronRight size={25} /></button></span></div>
    <div className="cal" key={`${mes.a}-${mes.m}`}>{['Dom.', 'Seg.', 'Ter.', 'Qua.', 'Qui.', 'Sex.', 'Sáb.'].map(d => <i key={d}>{d}</i>)}{Array.from({ length: vazio }, (_, i) => <span key={`v${i}`} />)}
      {Array.from({ length: fim }, (_, i) => { const d = iso(mes.a, mes.m, i + 1), dentro = !!v && d >= v.de && d <= v.ate, ponta = !!v && (d === v.de || d === v.ate); return <button type="button" key={d} disabled={d > hoje} className={`${d === hoje ? 'hoje' : ''} ${dentro ? 'dentro' : ''} ${ponta ? 'ponta' : ''} ${d === v?.de ? 'ini' : ''} ${d === v?.ate ? 'fim' : ''}`} aria-pressed={dentro} aria-label={`${DIA.format(new Date(`${d}T12:00:00Z`))}${marcados.has(d) ? ', com viagem' : ''}`} onClick={() => toca(d)} data-testid={`dia-${d}`}><span>{i + 1}</span>{marcados.has(d) && <em />}</button>; })}</div>
    <div className="flex gap-2.5">{v && <button type="button" className="fol-b claro" onClick={() => setV(null)} data-testid="cal-limpar">Limpar</button>}<button type="button" className="fol-b" onClick={() => { onAplicar(v); fechar(); }} data-testid="folha-aplicar">Aplicar</button></div></>}</Folha>;
}

/** Cabeçalho das telas que abrem por cima: X (ou voltar) à esquerda e o título no centro. */
export const TopoTela = ({ titulo, onFechar, seta = false, children }: { titulo?: string; onFechar: () => void; seta?: boolean; children?: React.ReactNode }) => <header className="tt"><div className="tt-in"><button type="button" onClick={onFechar} aria-label={seta ? 'Voltar' : 'Fechar'} data-testid="button-voltar">{seta ? <ArrowLeft size={25} /> : <X size={25} />}</button>{titulo && <b>{titulo}</b>}</div>{children}</header>;
