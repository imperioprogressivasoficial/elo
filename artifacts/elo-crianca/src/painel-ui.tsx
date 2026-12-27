import { vivoPainel, type Posicao } from '@/vivo';
import { TabBar } from '@/components/tab-bar';
import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'wouter';
import { LayoutGrid, LogOut, X } from 'lucide-react';
import { Logo } from '@/components/elo-ui';
import { ThemeSwitch } from '@/tema';
import './painel.css';

/** grupo junta as abas no menu. n é quanto espera por alguém ali. */
export type Tab = { id: string; label: string; icon: React.ElementType; grupo?: string; n?: number };
export const STATUS: Record<string, string> = { van: 'Na van', escola: 'Na escola', casa: 'Em casa', falta: 'Não vai', aguardando: 'Aguardando', saiu: 'Saiu da escola' };
export const money = (cents: number): string => cents < 0 ? `-${money(-cents)}` : `R$\u00a0${(cents / 100).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;
const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
export const monthLabel = (m: string) => { const [y, n] = m.split('-').map(Number); return `${MES[n - 1]}/${String(y).slice(2)}`; };

export class HttpError extends Error { constructor(message: string, public status: number, public campo?: string) { super(message); } }
export async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(`/api${path}`, { credentials: 'include', ...init, headers: { 'Content-Type': 'application/json', ...init?.headers } });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new HttpError((data as { error?: string }).error || 'Não foi possível concluir', r.status, (data as { campo?: string }).campo);
  return data as T;
}

/** Busca e repete. Pausa com a aba escondida e mostra quando ficou sem conexão. */
export function useLive<T>(load: () => Promise<T>, every: number, onDenied?: () => void, aoVivo?: (d: T, p: Posicao) => T) {
  const [data, setData] = useState<T | null>(null);
  const [offline, setOffline] = useState(false);
  const fn = useRef(load); fn.current = load;
  const junta = useRef(aoVivo); junta.current = aoVivo;
  const denied = useRef(onDenied); denied.current = onDenied;
  const reload = useCallback(() => fn.current().then(d => { setData(d); setOffline(false); }).catch(e => { if (e instanceof HttpError && e.status === 401) denied.current?.(); else setOffline(true); }), []);
  useEffect(() => {
    reload();
    const t = window.setInterval(() => { if (!document.hidden) reload(); }, every);
    const back = () => { if (!document.hidden) reload(); };
    document.addEventListener('visibilitychange', back);
    const solta = junta.current && vivoPainel.ouve({ van: p => setData(d => (d ? junta.current!(d, p) : d)) });
    return () => { solta?.(); window.clearInterval(t); document.removeEventListener('visibilitychange', back); };
  }, [every, reload]);
  return { data, offline, reload };
}

export function PanelFrame({ base, tabs, tab, title, name, detail, marca = 'Painel', onLogout, barra, children }: { /** Abas que cabem na barra do celular. As outras ficam em Menu. */ barra?: string[]; marca?: string; base: string; tabs: Tab[]; tab: string; title: string; name: string; detail: string; onLogout: () => void; children: React.ReactNode }) {
  const href = (id: string) => (id === tabs[0].id ? base : `${base}/${id}`);
  useEffect(() => { const prev = document.title; document.title = `${title} · ELO`; return () => { document.title = prev; }; }, [title]);
  return <div className="pn">
    <aside className="pn-side"><div className="flex items-center gap-2 px-3"><Logo light label={marca} href={base} alfa /></div>
      <div className="who"><b>{name}</b><small>{detail}</small></div>
      <nav aria-label="Painel" className="grid gap-1">{tabs.map((t, i) => <Fragment key={t.id}>{t.grupo && t.grupo !== tabs[i - 1]?.grupo && <p className="pn-gr">{t.grupo}</p>}<Link href={href(t.id)} className={`pn-link ${tab === t.id ? 'on' : ''}`} aria-current={tab === t.id ? 'page' : undefined} data-testid={`side-${t.id}`}><t.icon size={barra ? 18 : 19} />{t.label}{!!t.n && <em>{t.n}</em>}</Link></Fragment>)}</nav>
      <div className="pn-theme"><ThemeSwitch texto /></div><button onClick={onLogout} className="pn-link out" data-testid="button-panel-logout"><LogOut size={19} />Sair</button>
    </aside>
    <div className="pn-top"><span className="flex items-center gap-2"><Logo label={marca} href={base} alfa /></span><button onClick={onLogout} className="grid h-10 w-10 place-items-center rounded-full bg-muted" aria-label="Sair"><LogOut size={17} /></button></div>
    <main className="pn-main">{children}</main>
    <TabBar className="pn-tabs" label="Painel" active={barra ? (barra.includes(tab) ? barra.indexOf(tab) : barra.length) : tabs.findIndex(t => t.id === tab)} items={(barra ? [...barra.map(b => tabs.find(t => t.id === b)!), { id: 'menu', label: 'Menu', icon: LayoutGrid }] : tabs).map(t => ({ href: href(t.id), label: t.label, test: `tab-${t.id}`, icon: () => <t.icon size={24} /> }))} />
  </div>;
}

export function Head({ title, text, children }: { title: string; text?: string; children?: React.ReactNode }) { return <div className="pn-head"><div><h1>{title}</h1>{text && <p>{text}</p>}</div>{children}</div>; }
export function Drawer({ label, onClose, x, children }: { label: string; onClose: () => void; /** Botão de fechar no canto, para a folha que não traz o seu. */ x?: boolean; children: React.ReactNode }) {
  useEffect(() => { const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', esc); return () => window.removeEventListener('keydown', esc); }, [onClose]);
  // O voltar do celular fecha a folha em vez de sair da tela.
  const sai = useRef(onClose); sai.current = onClose;
  useEffect(() => {
    let voltou = false; window.history.pushState({ ...window.history.state, folha: true }, '');
    const pop = () => { voltou = true; sai.current(); }; window.addEventListener('popstate', pop);
    return () => { window.removeEventListener('popstate', pop); if (!voltou && (window.history.state as { folha?: boolean } | null)?.folha) window.history.back(); };
  }, []);
  return <><div className="pn-veil" onClick={onClose} /><div className="pn-drawer" role="dialog" aria-modal="true" aria-label={label} data-testid="drawer">{x && <button type="button" className="pn-x" onClick={onClose} aria-label="Fechar" data-testid="drawer-x"><X size={20} /></button>}{children}</div></>;
}
export function Empty({ title, text, children }: { title: string; text: string; children?: React.ReactNode }) { return <div className="px-6 py-12 text-center"><p className="text-[18px] font-bold">{title}</p><p className="mx-auto mt-1.5 max-w-[44ch] text-[14.5px] text-muted-foreground">{text}</p>{children && <div className="mt-5">{children}</div>}</div>; }
export function CopyButton({ text, label = 'Copiar', className = 'pn-btn alt' }: { text: string; label?: string; className?: string }) {
  const [ok, setOk] = useState(false);
  return <button className={className} onClick={() => navigator.clipboard?.writeText(text).then(() => { setOk(true); setTimeout(() => setOk(false), 1800); })}>{ok ? 'Copiado' : label}</button>;
}

/** No celular, o menu inteiro em grupos. */
export function MenuGrupos({ base, tabs }: { base: string; tabs: Tab[] }) {
  const grupos = [...new Set(tabs.map(t => t.grupo ?? ''))];
  return <div className="pg-menu">{grupos.map(g => <div key={g}>{g && <h2>{g}</h2>}<div>{tabs.filter(t => (t.grupo ?? '') === g).map(t => <Link key={t.id} href={t.id === tabs[0].id ? base : `${base}/${t.id}`} data-testid={`menu-${t.id}`}><t.icon size={22} />{t.label}{!!t.n && <em>{t.n}</em>}</Link>)}</div></div>)}</div>;
}
/** Planilha para abrir no Excel. Texto que começa como fórmula entra como texto. */
export function baixaCsv(nome: string, colunas: string[], linhas: (string | number)[][]) {
  const cel = (v: string | number) => { const s = String(v ?? ''); return `"${(typeof v === 'string' && /^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`; };
  baixa(`${nome}.csv`, '\ufeff' + [colunas, ...linhas].map(l => l.map(cel).join(';')).join('\r\n'), 'text/csv;charset=utf-8');
}
export function baixa(nome: string, texto: string, tipo: string) { const a = document.createElement('a'), u = URL.createObjectURL(new Blob([texto], { type: tipo })); a.href = u; a.download = nome; a.click(); setTimeout(() => URL.revokeObjectURL(u), 4000); }
