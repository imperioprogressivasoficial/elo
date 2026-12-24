import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation } from 'wouter';
import { ArrowLeft, CircleAlert, Bell, HandCoins, LayoutGrid, LogOut, CreditCard, MapPinned, House, Map as MapIcon, ReceiptText, X } from 'lucide-react';
import { ThemeSwitch } from '@/tema';
import { Logo } from '@/components/elo-ui';
import { IconBand, IconBell, IconHeart, IconHome, IconPeople, IconUser } from '@/components/icons';
import { TabBar } from '@/components/tab-bar';
import { AbaAtiva } from '@/ativa';
import { tocar } from '@/som';
import '@/casca.css';

export type Aviso = { id: number; title: string; message: string; type?: string; link?: string | null; read?: boolean; createdAt?: string | Date | null };
type Item = { href: string; label: string; test: string; icon: (on: boolean) => React.ReactNode };

const mapa: Item = { href: '/trajeto', label: 'Mapa', test: 'mapa', icon: on => <MapIcon size={24} strokeWidth={on ? 2.3 : 1.75} /> };
const abas = (foto: string, cuidador: boolean): Item[] => [
  cuidador ? mapa : { href: '/', label: 'Início', test: 'inicio', icon: on => <IconHome size={24} filled={on} strokeWidth={1.75} /> },
  { href: '/menu', label: 'Opções', test: 'opcoes', icon: on => <LayoutGrid size={24} strokeWidth={on ? 2 : 1.75} fill={on ? 'currentColor' : 'none'} /> },
  { href: '/rotina', label: 'Histórico', test: 'historico', icon: on => <ReceiptText size={24} strokeWidth={on ? 2.4 : 1.75} /> },
  { href: '/configuracoes', label: 'Conta', test: 'conta', icon: () => (foto ? <img src={foto} alt="" className="h-[25px] w-[25px] rounded-full object-cover" /> : <IconUser size={24} strokeWidth={1.75} />) },
];
/** Telas que não são aba acendem a aba de onde a pessoa costuma chegar nelas. */
const acesa = (path: string, lista: Item[]) => {
  const tem = (h: string) => lista.findIndex(i => i.href === h);
  if (path === '/' || path.startsWith('/trajeto') || path.startsWith('/rastreio')) return Math.max(0, tem('/'), tem('/trajeto'));
  if (path.startsWith('/rotina') || path.startsWith('/ocorrencias')) return tem('/rotina');
  if (path.startsWith('/configuracoes')) return tem('/configuracoes');
  return tem('/menu');
};
const paiDe = (path: string) => (path.startsWith('/rotina/viagem') ? '/rotina' : /^\/criancas\/\d+\/cartao/.test(path) ? path.replace('/cartao', '?aba=pulseira') : /^\/criancas\/\d+/.test(path) ? '/criancas' : path.startsWith('/configuracoes/') ? '/configuracoes' : path.startsWith('/trajeto') ? '/' : '/menu');

/* ---------- Voltar ---------- */
let passos = 0;
/** Volta de verdade quando a pessoa veio de dentro do app. Aberto direto pelo link, vai para a tela de cima. */
export function useVoltar() {
  const [path, go] = useLocation();
  return useCallback(() => { if (passos > 0) window.history.back(); else go(paiDe(path), { replace: true }); }, [path, go]);
}

/* ---------- Páginas ---------- */
const fundo = (p: string) => p.split('/').filter(Boolean).length;
/**
 * As abas ficam montadas: trocar é só mostrar e esconder, cada uma no ponto em que estava.
 * As outras telas entram por cima, e a volta devolve a rolagem.
 */
export function Paginas({ telas, inteiras, children }: { telas: Record<string, React.ComponentType>; inteiras: RegExp; children: React.ReactNode }) {
  const [path] = useLocation();
  const nomes = Object.keys(telas), aba = path in telas ? path : null;
  const montadas = useRef(new Set<string>()); if (aba) montadas.current.add(aba);
  const [, refaz] = useState(0);
  const rolagem = useRef(new Map<string, number>()), antes = useRef(path), voltando = useRef(false), dir = useRef('');
  if (antes.current !== path) {
    const a = nomes.indexOf(antes.current), b = nomes.indexOf(path);
    dir.current = a >= 0 && b >= 0 ? (b > a ? 'd' : 'e') : voltando.current || b >= 0 || fundo(path) < fundo(antes.current) ? 'v' : 'f';
  }
  // As outras abas são preparadas quando o aparelho está livre, para o primeiro toque já ser na hora.
  useEffect(() => { const w = window as unknown as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number }; const f = () => { nomes.forEach(n => montadas.current.add(n)); refaz(n => n + 1); }; const t = window.setTimeout(() => (w.requestIdleCallback ? w.requestIdleCallback(f, { timeout: 2500 }) : f()), 1400); return () => clearTimeout(t); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    window.history.scrollRestoration = 'manual';
    const pop = () => { voltando.current = true; passos = Math.max(0, passos - 1); }, rola = () => rolagem.current.set(antes.current, window.scrollY);
    const mais = () => { passos++; };
    window.addEventListener('pushState', mais); window.addEventListener('popstate', pop); window.addEventListener('scroll', rola, { passive: true });
    return () => { window.removeEventListener('pushState', mais); window.removeEventListener('popstate', pop); window.removeEventListener('scroll', rola); passos = 0; };
  }, []);
  useLayoutEffect(() => {
    if (antes.current === path) return;
    const volta = voltando.current; voltando.current = false;
    // Trocar a criança dentro da mesma tela não mexe na rolagem.
    const mesma = fundo(path) === fundo(antes.current) && path.split('/')[1] === antes.current.split('/')[1] && fundo(path) > 1;
    antes.current = path;
    if (!mesma) window.scrollTo(0, volta || aba ? rolagem.current.get(path) ?? 0 : 0);
  }, [path, aba]);
  const inteira = inteiras.test(path);
  return <div className={`pgs ${inteira ? '' : 'mx-auto max-w-[1180px] px-5 pb-36 pt-3 md:px-8 md:pt-6 lado:pb-16'}`} data-dir={dir.current}>
    {nomes.filter(n => montadas.current.has(n)).map(n => <Aba key={n} Tela={telas[n]} on={n === aba} />)}
    {!aba && <div key={`${path.split('/')[1]}:${fundo(path)}`} className={inteira ? 'pg-mapa' : 'pg'}>{children}</div>}
  </div>;
}
const Aba = memo(function Aba({ Tela, on }: { Tela: React.ComponentType; on: boolean }) {
  return <div className="pg" hidden={!on}><AbaAtiva.Provider value={on}><Tela /></AbaAtiva.Provider></div>;
});

/* ---------- Sininho ---------- */
const quando = (v?: string | Date | null) => { if (!v) return ''; const d = new Date(v), hoje = new Date().toDateString() === d.toDateString(); return new Intl.DateTimeFormat('pt-BR', hoje ? { hour: '2-digit', minute: '2-digit' } : { day: '2-digit', month: 'short' }).format(d).replace('.', ''); };
function Sininho({ avisos, naoLidas, lerTudo, ler }: { avisos: Aviso[]; naoLidas: number; lerTudo: () => void; ler: (id: number) => void }) {
  const [aberto, setAberto] = useState(false), [path, go] = useLocation(), botao = useRef<HTMLButtonElement>(null);
  const fechar = useCallback(() => { setAberto(a => { if (a && naoLidas) lerTudo(); return false; }); }, [naoLidas, lerTudo]);
  useEffect(() => { setAberto(false); }, [path]);
  useEffect(() => { if (!aberto) return; const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { fechar(); botao.current?.focus(); } }; window.addEventListener('keydown', esc); return () => window.removeEventListener('keydown', esc); }, [aberto, fechar]);
  return <>
    <button ref={botao} className="topo-bt" onClick={() => { tocar('toque'); if (aberto) fechar(); else setAberto(true); }} aria-expanded={aberto} aria-label={aberto ? 'Fechar notificações' : `Notificações${naoLidas ? `, ${naoLidas} não lidas` : ''}`} data-testid="link-header-notifications">{aberto ? <X size={21} /> : <IconBell size={22} />}{!aberto && naoLidas > 0 && <em>{naoLidas > 9 ? '9+' : naoLidas}</em>}</button>
    {aberto && createPortal(<><div className="sino-fundo" onClick={fechar} data-testid="sino-fundo" /><section className="sino" role="dialog" aria-label="Notificações" data-testid="sino">
      <div className="flex items-center justify-between py-2.5 pl-[18px] pr-3"><h2 className="text-[19px] font-bold tracking-[-.025em]">Notificações</h2><button className="px-2 py-2 text-[15px] font-semibold text-[#0a7568] dark:text-[#6fe0d1]" onClick={() => { fechar(); go('/notificacoes'); }} data-testid="sino-todas">Ver todas</button></div>
      <div className="sino-l">{avisos.length ? avisos.slice(0, 12).map(n => <button key={n.id} className={`sino-i ${n.read ? '' : 'nova'}`} onClick={() => { if (!n.read) ler(n.id); const para = n.link || (/van|embarcou/i.test(n.title) ? '/trajeto' : ''); fechar(); if (para) go(para); }} data-testid={`sino-${n.id}`}><span className="min-w-0 flex-1"><b>{['onboard', 'found', 'incident', 'vanalert'].includes(n.type ?? '') && <CircleAlert size={15} className="-mt-0.5 mr-1 inline text-destructive" />}{n.title}</b><small>{n.message}</small></span><i>{quando(n.createdAt)}</i></button>) : <div className="px-6 pb-9 pt-5 text-center"><Bell size={30} strokeWidth={1.5} className="mx-auto text-foreground/50" /><p className="mt-3 text-[16px] font-semibold">Nada por aqui ainda</p><p className="mt-1 text-[14.5px] text-muted-foreground">O embarque e a chegada aparecem aqui.</p></div>}</div>
    </section></>, document.body)}
  </>;
}

/* ---------- Moldura ---------- */
const LADO: [string, string, React.ElementType, string][] = [['/', 'Início', IconHome, 'inicio'], ['/trajeto', 'Mapa', MapIcon, 'mapa'], ['/rotina', 'Histórico', ReceiptText, 'historico'], ['/criancas', 'Crianças', IconHeart, 'criancas'], ['/pulseira', 'Pulseira', IconBand, 'pulseira'], ['/enderecos', 'Lugares', House, 'enderecos'], ['/embarque', 'Embarque', MapPinned, 'embarque'], ['/pessoas', 'Pessoas', IconPeople, 'pessoas'], ['/plano', 'Plano', CreditCard, 'plano'], ['/indique', 'Indique e ganhe', HandCoins, 'indique'], ['/configuracoes', 'Conta', IconUser, 'conta']];
const LADO_CUIDADOR = ['/trajeto', '/rotina', '/criancas', '/configuracoes'];

export function Casca({ nome, foto, cuidador, avisos, lerTudo, ler, onSair, semTopo, semMenu = false, children }: { nome: string; foto: string; cuidador: boolean; avisos: Aviso[]; lerTudo: () => void; ler: (id: number) => void; onSair: () => void; semTopo: boolean; semMenu?: boolean; children: React.ReactNode }) {
  const [path] = useLocation(), voltar = useVoltar();
  const lista = abas(foto, cuidador), raiz = lista.some(i => i.href === path) || path === '/';
  return <div className={`app-body min-h-[100dvh] bg-background text-foreground ${semTopo ? 'trip-page' : ''}`}>
    <aside className="app-side"><div className="mb-6 px-2.5"><Logo alfa /></div>
      <nav aria-label="Menu">{LADO.filter(l => !cuidador || LADO_CUIDADOR.includes(l[0])).map(([href, label, Icon, test]) => { const on = href === '/' ? path === '/' : path.startsWith(href); return <Link key={href} href={href} className={`app-link ${on ? 'on' : ''}`} aria-current={on ? 'page' : undefined} data-testid={`side-${test}`}><Icon size={20} strokeWidth={2} />{label}</Link>; })}</nav>
      <div className="mt-auto flex items-center gap-3 px-1.5 pt-6"><Link href="/configuracoes" className="flex min-w-0 flex-1 items-center gap-3"><span className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-full bg-foreground text-[16px] font-semibold text-background">{foto ? <img src={foto} alt="" className="h-full w-full object-cover" /> : nome.slice(0, 1).toUpperCase()}</span><b className="truncate text-[15px]">{nome}</b></Link><button onClick={onSair} aria-label="Sair" title="Sair" className="grid h-10 w-10 place-items-center rounded-full text-muted-foreground hover:bg-foreground/[.06]" data-testid="side-logout"><LogOut size={18} /></button></div>
    </aside>
    <main className="min-w-0">
      {!semTopo && !semMenu && <header className="topo"><div className="topo-in">
        {!raiz && <button className="topo-bt" onClick={voltar} aria-label="Voltar" data-testid="button-voltar"><ArrowLeft size={22} /></button>}
        <div className="logo-topo"><Logo alfa pequeno /></div>
        <div className="ml-auto flex items-center gap-2"><ThemeSwitch /><Sininho avisos={avisos} naoLidas={avisos.filter(a => !a.read).length} lerTudo={lerTudo} ler={ler} /></div>
      </div></header>}
      {children}
    </main>
    {!semMenu && <TabBar className="app-tabs" label="Navegação principal" testId="bottom-navigation" desliza active={acesa(path, lista)} items={lista.map(t => ({ ...t, test: `link-nav-${t.test}` }))} />}
  </div>;
}

/** Só a logo e o sinal de que está carregando. A mesma tela do index.html, para quando a conta demora a responder. */
export const Carregando = ({ aviso }: { aviso?: string }) => <div className="grid min-h-[100dvh] place-items-center bg-background" data-testid="shell-loading"><div className="grid justify-items-center gap-7"><Logo semLink /><span className="carga" />{aviso && <p className="text-[15px] font-semibold text-foreground/70" role="status">{aviso}</p>}</div></div>;
