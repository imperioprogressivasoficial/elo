import { useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import { Moon, Sun } from 'lucide-react';
import { tocar } from '@/som';

/** Um botão só: claro ou escuro. Até a pessoa escolher, segue o aparelho (script do index.html, antes da primeira pintura). */
const KEY = 'elo.tema';
const listen = (fn: () => void) => { window.addEventListener('elo-tema', fn); return () => window.removeEventListener('elo-tema', fn); };
export const useDark = () => useSyncExternalStore(listen, () => document.documentElement.classList.contains('dark'), () => false);
const apply = (m: 'claro' | 'escuro') => { try { localStorage.setItem(KEY, m); } catch { /* modo privado: vale só nesta tela */ } (window as unknown as { __eloTema?: (m: string) => void }).__eloTema?.(m); };

/** Troca com o novo tema abrindo em círculo a partir do botão, onde o navegador permite. */
function trocar(m: 'claro' | 'escuro', e: React.MouseEvent) {
  const doc = document as Document & { startViewTransition?: (fn: () => void) => { ready: Promise<void> } };
  tocar('botao');
  if (!doc.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) { apply(m); return; }
  const b = e.currentTarget.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2, r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  document.documentElement.classList.add('tema-troca');
  const t = doc.startViewTransition(() => flushSync(() => apply(m)));
  t.ready.then(() => document.documentElement.animate({ clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] }, { duration: 460, easing: 'cubic-bezier(.3,.7,.2,1)', pseudoElement: '::view-transition-new(root)' }).finished)
    .catch(() => {}).finally(() => document.documentElement.classList.remove('tema-troca'));
}
export function ThemeSwitch({ texto = false }: { texto?: boolean }) {
  const dark = useDark(), to = dark ? 'claro' : 'escuro';
  return <button type="button" className={`tema-bt ${texto ? 'com-texto' : ''}`} aria-label={`Mudar para o modo ${to}`} title={`Modo ${to}`} onClick={e => trocar(to, e)} data-testid="tema-botao">
    <span className="tema-ic" aria-hidden="true"><Sun size={20} /><Moon size={20} /></span>{texto && <span>{dark ? 'Modo claro' : 'Modo escuro'}</span>}
  </button>;
}
/** Versão antes do beta. */
export const Alfa = ({ light = false }: { light?: boolean }) => <span className={`alfa ${light ? 'alfa-light' : ''}`} title="Versão alfa: a etapa antes do beta. Estamos testando e melhorando." data-testid="badge-alfa">Alfa</span>;
