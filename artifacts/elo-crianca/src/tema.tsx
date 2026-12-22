import { useSyncExternalStore } from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';

/** Claro, escuro ou igual ao aparelho. O script do index.html aplica antes da primeira pintura; aqui só muda e escuta. */
export type Mode = 'auto' | 'claro' | 'escuro';
const KEY = 'elo.tema';
const listen = (fn: () => void) => { window.addEventListener('elo-tema', fn); return () => window.removeEventListener('elo-tema', fn); };
const mode = (): Mode => { try { const v = localStorage.getItem(KEY); return v === 'claro' || v === 'escuro' ? v : 'auto'; } catch { return 'auto'; } };
export const setMode = (m: Mode) => { try { if (m === 'auto') localStorage.removeItem(KEY); else localStorage.setItem(KEY, m); } catch { /* modo privado: vale só nesta tela */ } (window as unknown as { __eloTema?: (m?: Mode) => void }).__eloTema?.(m); };
export const useDark = () => useSyncExternalStore(listen, () => document.documentElement.classList.contains('dark'), () => false);

const OPTIONS: [Mode, string, typeof Sun][] = [['claro', 'Claro', Sun], ['escuro', 'Escuro', Moon], ['auto', 'Aparelho', Monitor]];
export function ThemeSwitch({ compact = false }: { compact?: boolean }) {
  const now = useSyncExternalStore(listen, mode, () => 'auto' as Mode);
  return <div className={`tema ${compact ? 'tema-sm' : ''}`} role="radiogroup" aria-label="Aparência">{OPTIONS.map(([id, label, Icon]) => <button key={id} type="button" role="radio" aria-checked={now === id} aria-label={label} title={label} className={now === id ? 'on' : ''} onClick={() => setMode(id)} data-testid={`tema-${id}`}><Icon size={16} />{!compact && label}</button>)}</div>;
}
/** Versão antes do beta. */
export const Alfa = ({ light = false }: { light?: boolean }) => <span className={`alfa ${light ? 'alfa-light' : ''}`} title="Versão alfa: a etapa antes do beta. Estamos testando e melhorando." data-testid="badge-alfa">Alfa</span>;
