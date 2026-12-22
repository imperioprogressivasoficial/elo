import { Link, useLocation } from 'wouter';
import { CreditCard, HandCoins, Heart, LogOut, MapPinned, Settings } from 'lucide-react';
import { Alfa, ThemeSwitch } from '@/tema';
import { SO_TRANSPORTE } from '@/foco';
import { EloSymbol, EloWordmark } from '@/components/brand';
import { IconBell, IconCasa, IconHeart, IconHistory, IconHome, IconMenu, IconPeople, IconTrack } from '@/components/icons';

function IconPlace({ size = 25, filled, strokeWidth }: { size?: number; filled?: boolean; strokeWidth?: number }) { return <MapPinned size={size - 1} strokeWidth={filled ? 2.3 : strokeWidth} />; }

export const navItems = [
  { href: '/', label: 'Início', icon: IconHome, test: 'inicio' },
  { href: '/trajeto', label: 'Ao vivo', icon: IconTrack, test: 'rastreio' },
  SO_TRANSPORTE ? { href: '/embarque', label: 'Embarque', icon: IconPlace, test: 'embarque' } : { href: '/casa', label: 'Casa', icon: IconCasa, test: 'casa' },
  { href: '/rotina', label: 'Histórico', icon: IconHistory, test: 'historico' },
  { href: '/menu', label: 'Menu', icon: IconMenu, test: 'menu' },
];
/** Quem cuida em casa (babá, cuidadora) vê só o que usa. */
export const caregiverNavItems = (SO_TRANSPORTE ? ['/trajeto', '/rotina', '/menu'] : ['/casa', '/trajeto', '/menu']).map(href => navItems.find(item => item.href === href)!);

export function Logo({ light = false, animateMark = false, label = 'Criança', href = '/' }: { light?: boolean; animateMark?: boolean; label?: string; href?: string }) {
  return <Link href={href} className="flex items-center gap-2.5" data-testid="link-logo" aria-label={`ELO ${label}`}>
    <EloSymbol className={`h-[26px] w-auto text-[#04C6BF] ${animateMark ? 'login-logo-mark' : ''}`} />
    <EloWordmark className={`h-[19px] w-auto ${light ? 'text-white' : 'text-[#04C6BF]'}`} />
    <span className={`brand-font text-[15px] font-bold leading-none ${light ? 'text-white/80' : 'text-foreground/70'}`}>{label}</span>
  </Link>;
}

/** Menu lateral do computador. */
const SIDE = [...navItems.filter(i => i.href !== '/menu'), { href: '/criancas', label: 'Crianças', icon: IconHeart, test: 'criancas' }, { href: '/pessoas', label: 'Pessoas', icon: IconPeople, test: 'pessoas' }, { href: '/plano', label: 'Plano', icon: CreditCard, test: 'plano' }, { href: '/indique', label: 'Indique e ganhe', icon: HandCoins, test: 'indique' }, { href: '/notificacoes', label: 'Notificações', icon: IconBell, test: 'notificacoes' }, { href: '/configuracoes', label: 'Conta', icon: Settings, test: 'conta' }];
const SIDE_CARE = ['/trajeto', '/rotina', '/criancas', '/notificacoes', '/configuracoes'];

export function Shell({ children, userName = 'Responsável', photo = '', unread = 0, onLogout, bare = false, hideHeader = false, caregiver = false }: { children: React.ReactNode; userName?: string; photo?: string; unread?: number; onLogout?: () => void; bare?: boolean; hideHeader?: boolean; caregiver?: boolean }) {
  const [location] = useLocation();
  const tabs = caregiver ? caregiverNavItems : navItems;
  const side = caregiver ? SIDE.filter(i => SIDE_CARE.includes(i.href)) : SIDE;
  const isOn = (href: string) => (href === '/' ? location === '/' : location.startsWith(href));
  const avatar = photo ? <img src={photo} alt="" className="h-full w-full object-cover" /> : userName.slice(0, 1).toUpperCase();
  return <div className={`min-h-[100dvh] bg-background text-foreground app-body ${bare ? 'trip-page' : ''}`}>
    <aside className="app-side"><div className="mb-6 flex items-center gap-2.5 px-2.5"><Logo /><Alfa /></div><nav aria-label="Menu">{side.map(i => { const Icon = i.icon as React.ElementType; const on = isOn(i.href); return <Link key={i.href} href={i.href} className={`app-link ${on ? 'on' : ''}`} aria-current={on ? 'page' : undefined} data-testid={`side-${i.test}`}><Icon size={20} strokeWidth={2} />{i.label}{i.href === '/notificacoes' && unread > 0 && <span className="n">{unread > 99 ? '99+' : unread}</span>}</Link>; })}</nav><div className="mt-auto grid gap-3 pt-6"><ThemeSwitch compact /><div className="flex items-center gap-3 px-1.5"><Link href="/configuracoes" className="flex min-w-0 flex-1 items-center gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-full bg-foreground text-[15px] font-semibold text-background">{avatar}</span><b className="truncate text-[14.5px]">{userName}</b></Link>{onLogout && <button onClick={onLogout} aria-label="Sair" title="Sair" className="grid h-9 w-9 place-items-center rounded-full text-muted-foreground hover:bg-foreground/[.06]" data-testid="side-logout"><LogOut size={17} /></button>}</div></div></aside>
    {bare ? children : <main className="min-w-0">
      {!hideHeader && <header className="app-top sticky top-0 z-20 border-b border-foreground/[.06] bg-background/75 backdrop-blur-xl backdrop-saturate-150">
        <div className="mx-auto box-content flex h-[60px] max-w-[1100px] items-center justify-between px-5 pt-[env(safe-area-inset-top)] md:px-8">
          <div className="flex items-center gap-2"><Logo /><Alfa /></div>
          <div className="ml-auto flex items-center gap-1.5">
            <Link href="/notificacoes" className="relative grid h-10 w-10 place-items-center rounded-full text-foreground/70 transition hover:bg-foreground/[.06]" aria-label="Notificações" data-testid="link-header-notifications"><IconBell size={22} />{unread > 0 && <span className="absolute right-2 top-2 h-2.5 w-2.5 rounded-full border-2 border-background bg-[#ff3b30]" />}</Link>
            <Link href="/configuracoes" className="grid h-9 w-9 place-items-center overflow-hidden rounded-full bg-foreground text-[13px] font-semibold text-background" aria-label="Meu perfil" data-testid="link-header-profile">{avatar}</Link>
          </div>
        </div>
      </header>}
      <div className={`mx-auto max-w-[1180px] px-5 pb-36 md:px-8 md:pt-10 lg:pb-16 ${hideHeader ? 'pt-[calc(env(safe-area-inset-top)+14px)]' : 'pt-6'}`}>{children}</div>
    </main>}
    <nav className="liquid-nav app-tabs fixed bottom-[max(14px,env(safe-area-inset-bottom))] left-1/2 z-40 flex w-[calc(100%-2rem)] max-w-[440px] -translate-x-1/2 items-center justify-around p-1.5" aria-label="Navegação principal" data-testid="bottom-navigation">
      {tabs.map(item => {
        const active = item.href === '/' ? location === '/' : location.startsWith(item.href);
        const Icon = item.icon;
        return <Link key={item.href} href={item.href} className={`nav-tab relative flex min-w-0 flex-1 flex-col items-center gap-[3px] rounded-[24px] px-1 pb-[7px] pt-[9px] text-center ${active ? 'nav-tab-on text-[#0b8f7f]' : 'text-foreground/50 hover:text-foreground/80'}`} data-testid={`link-nav-${item.test}`} aria-label={item.label} aria-current={active ? 'page' : undefined}>
          <span className="nav-ico"><Icon size={25} filled={active} strokeWidth={1.75} /></span>
          <span className={`max-w-full truncate text-[10.5px] leading-none tracking-[.01em] ${active ? 'font-bold' : 'font-semibold'}`}>{item.label}</span>
        </Link>;
      })}
    </nav>
  </div>;
}

export function PageHeader({ eyebrow, title, description, action }: { eyebrow?: string; title: string; description?: string; action?: React.ReactNode }) {
  return <div className="mb-7 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
    <div>{eyebrow && <p className="mb-1 text-[13px] font-semibold uppercase tracking-[.04em] text-muted-foreground first-letter:uppercase">{eyebrow}</p>}<h1 className="text-[34px] font-bold leading-[1.08] tracking-[-.03em] text-foreground md:text-[44px]">{title}</h1>{description && <p className="mt-2 max-w-xl text-[16px] leading-relaxed text-muted-foreground">{description}</p>}</div>
    {action}
  </div>;
}

export function Button({ children, variant = 'primary', className = '', ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' | 'danger' }) {
  const styles = { primary: 'bg-primary text-primary-foreground hover:bg-primary/90', secondary: 'bg-secondary text-secondary-foreground hover:bg-secondary/85', ghost: 'bg-transparent text-muted-foreground hover:bg-muted hover:text-foreground', danger: 'bg-destructive text-destructive-foreground hover:bg-destructive/90' };
  return <button className={`press inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-all disabled:cursor-not-allowed disabled:opacity-50 ${styles[variant]} ${className}`} {...props}>{children}</button>;
}

export function Badge({ children, tone = 'neutral' }: { children: React.ReactNode; tone?: 'neutral' | 'good' | 'warn' | 'danger' | 'blue' }) {
  const styles = { neutral: 'bg-muted text-muted-foreground', good: 'bg-accent text-accent-foreground', warn: 'bg-secondary/40 text-foreground', danger: 'bg-destructive/10 text-destructive', blue: 'bg-primary/10 text-primary' };
  return <span className={`inline-flex items-center rounded-full px-2.5 py-1 font-data text-[10px] uppercase tracking-[.08em] ${styles[tone]}`}>{children}</span>;
}

export function StatCard({ label, value, note, icon: Icon, tone = 'blue' }: { label: string; value: React.ReactNode; note?: string; icon: React.ElementType; tone?: 'blue' | 'yellow' | 'green' }) {
  const colors = { blue: 'bg-primary/10 text-primary', yellow: 'bg-secondary text-secondary-foreground', green: 'bg-accent text-accent-foreground' };
  return <div className="lift rounded-2xl border border-card-border bg-card p-5 soft-shadow"><div className="mb-5 flex items-start justify-between"><span className={`grid h-9 w-9 place-items-center rounded-xl ${colors[tone]}`}><Icon size={17} /></span>{note && <span className="font-data text-[10px] uppercase tracking-wider text-muted-foreground">{note}</span>}</div><strong className="block font-display text-3xl font-bold tracking-[-.04em]">{value}</strong><span className="mt-1 block text-sm text-muted-foreground">{label}</span></div>;
}

export function Skeleton({ className = '' }: { className?: string }) { return <div className={`skeleton rounded-xl ${className}`} />; }
export function LoadingPage() { return <div className="space-y-6"><Skeleton className="h-12 w-64" /><Skeleton className="h-32 w-full" /><div className="grid gap-4 md:grid-cols-3"><Skeleton className="h-36" /><Skeleton className="h-36" /><Skeleton className="h-36" /></div></div>; }
export function ErrorState({ onRetry }: { onRetry?: () => void }) { return <div className="rounded-2xl border border-destructive/20 bg-destructive/5 p-8 text-center"><p className="font-display text-xl font-bold">Não conseguimos carregar este espaço</p><p className="mt-2 text-sm text-muted-foreground">Tente novamente em alguns instantes. Seus dados continuam protegidos.</p>{onRetry && <Button onClick={onRetry} className="mt-5" data-testid="button-retry">Tentar novamente</Button>}</div>; }
export function EmptyState({ title, text, action }: { title: string; text: string; action?: React.ReactNode }) { return <div className="rounded-2xl border border-dashed border-border bg-card/40 p-10 text-center"><div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-muted text-primary"><Heart size={20} /></div><h3 className="mt-4 font-display text-xl font-bold">{title}</h3><p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-muted-foreground">{text}</p>{action && <div className="mt-5">{action}</div>}</div>; }
export function Field({ label, ...props }: React.InputHTMLAttributes<HTMLInputElement> & { label: string }) { return <label className="block"><span className="mb-1.5 block text-xs font-semibold text-foreground/75">{label}</span><input className="w-full rounded-xl border border-input bg-background px-3.5 py-3 text-sm outline-none transition-colors placeholder:text-muted-foreground/60 focus:border-primary focus:ring-2 focus:ring-primary/10" {...props} /></label>; }
export function TextField({ label, ...props }: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string }) { return <label className="block"><span className="mb-1.5 block text-xs font-semibold text-foreground/75">{label}</span><textarea className="min-h-[100px] w-full resize-y rounded-xl border border-input bg-background px-3.5 py-3 text-sm outline-none transition-colors placeholder:text-muted-foreground/60 focus:border-primary focus:ring-2 focus:ring-primary/10" {...props} /></label>; }
export function Card({ children, className = '', ...rest }: { children: React.ReactNode; className?: string; 'data-testid'?: string }) { return <section {...rest} className={`rounded-[22px] bg-card p-5 shadow-[0_1px_2px_rgba(11,31,30,.04),0_12px_32px_-22px_rgba(11,31,30,.35)] md:p-6 ${className}`}>{children}</section>; }
export function SectionTitle({ title, action }: { title: string; action?: React.ReactNode }) { return <div className="mb-3 flex items-center justify-between gap-3"><h2 className="text-[20px] font-bold tracking-[-.02em]">{title}</h2>{action}</div>; }
export function formatDate(value?: string | null, withTime = false) { if (!value) return '—'; const d = new Date(value); if (Number.isNaN(d.getTime())) return value; return new Intl.DateTimeFormat('pt-BR', withTime ? { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' } : { day: '2-digit', month: 'long', year: 'numeric' }).format(d); }