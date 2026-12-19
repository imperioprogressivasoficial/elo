import { Link, useLocation } from 'wouter';
import { Bell, CalendarDays, Heart, Home, Menu, UsersRound } from 'lucide-react';

export const navItems = [
  { href: '/', label: 'Início', icon: Home },
  { href: '/criancas', label: 'Crianças', icon: Heart },
  { href: '/rotina', label: 'Rotina', icon: CalendarDays },
  { href: '/pessoas', label: 'Pessoas', icon: UsersRound },
  { href: '/menu', label: 'Menu', icon: Menu },
];

export function Logo({ light = false, animateMark = false }: { light?: boolean; animateMark?: boolean }) {
  return <Link href="/" className="flex items-center gap-2.5" data-testid="link-logo">
    <span className={`relative block h-9 w-[54px] ${animateMark ? 'login-logo-mark' : ''}`} aria-hidden="true">
      <span className={`absolute left-0 top-1 h-8 w-8 rounded-full border-[3px] ${light ? 'border-secondary' : 'border-primary'}`} />
      <span className={`absolute right-0 top-1 h-8 w-8 rounded-full border-[3px] ${light ? 'border-secondary' : 'border-primary'}`} />
      <span className={`absolute left-[25px] top-[17px] h-[3px] w-2 ${light ? 'bg-secondary' : 'bg-primary'}`} />
    </span>
    <span className={`font-display text-[18px] font-extrabold uppercase tracking-[.02em] ${light ? 'text-sidebar-foreground' : 'text-foreground'}`}>ELO Criança</span>
  </Link>;
}

export function Shell({ children, userName = 'Responsável', unread = 0, onLogout }: { children: React.ReactNode; userName?: string; unread?: number; onLogout?: () => void }) {
  const [location] = useLocation();
  return <div className="noise min-h-[100dvh] bg-background text-foreground">
    <main className="min-w-0">
      <div className="flex min-h-9 items-center justify-center border-b border-secondary-foreground/10 bg-secondary px-5 py-1.5 text-center text-[11px] font-semibold text-secondary-foreground" role="status" data-testid="banner-beta-tester">
        <span>Você foi escolhido para testar o beta do ELO.</span>
      </div>
      <header className="sticky top-0 z-20 flex h-[72px] items-center justify-between border-b border-border/70 bg-background/90 px-5 backdrop-blur-md md:px-10">
        <Logo />
        <div className="ml-auto flex items-center gap-3">
          <Link href="/notificacoes" className="relative rounded-xl p-2.5 text-muted-foreground hover:bg-muted hover:text-foreground" data-testid="link-header-notifications"><Bell size={19} />{unread > 0 && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-destructive" />}</Link>
          <Link href="/perfil" className="flex items-center gap-2 rounded-xl py-1.5 pl-1.5 pr-2.5 hover:bg-muted sm:pr-3" data-testid="link-header-profile"><span className="grid h-8 w-8 place-items-center rounded-full bg-accent text-xs font-bold text-accent-foreground">{userName.slice(0, 1).toUpperCase()}</span><span className="hidden text-sm font-semibold sm:block">{userName.split(' ')[0]}</span></Link>
        </div>
      </header>
      <div className="mx-auto max-w-[1380px] px-5 py-8 pb-32 md:px-10 md:py-10 md:pb-36">{children}</div>
    </main>
    <nav className="liquid-nav fixed bottom-4 left-1/2 z-40 flex w-[calc(100%-2rem)] max-w-[620px] -translate-x-1/2 items-center justify-around gap-1 px-2 py-2.5 sm:bottom-6 sm:px-3" aria-label="Navegação principal" data-testid="bottom-navigation">
      {navItems.map(item => {
        const active = item.href === '/' ? location === '/' : location.startsWith(item.href);
        const Icon = item.icon;
        return <Link key={item.href} href={item.href} className={`relative flex min-w-0 flex-1 flex-col items-center gap-1 rounded-[19px] px-1 py-2 text-center transition-all ${active ? 'bg-primary text-primary-foreground shadow-[0_5px_16px_hsl(var(--primary)/.24)]' : 'text-muted-foreground hover:bg-background/60 hover:text-foreground'}`} data-testid={`link-nav-${item.label.toLowerCase().replaceAll(' ', '-')}`} aria-label={item.label}>
          <span className="relative"><Icon size={19} strokeWidth={active ? 2.4 : 2} />{item.href === '/notificacoes' && unread > 0 && <span className="absolute -right-2 -top-1 grid min-w-4 place-items-center rounded-full bg-destructive px-1 font-data text-[9px] font-bold leading-4 text-destructive-foreground">{unread > 9 ? '9+' : unread}</span>}</span>
          <span className="max-w-full truncate text-[9px] font-semibold leading-none sm:text-[10px]">{item.label}</span>
        </Link>;
      })}
    </nav>
  </div>;
}

export function PageHeader({ eyebrow, title, description, action }: { eyebrow?: string; title: string; description?: string; action?: React.ReactNode }) {
  return <div className="mb-8 flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
    <div><p className="mb-2 font-data text-[10px] uppercase tracking-[.2em] text-primary">{eyebrow}</p><h1 className="font-display text-4xl font-bold tracking-[-.045em] text-foreground md:text-[46px]">{title}</h1>{description && <p className="mt-2 max-w-xl text-[15px] leading-relaxed text-muted-foreground">{description}</p>}</div>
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
export function Card({ children, className = '' }: { children: React.ReactNode; className?: string }) { return <section className={`rounded-2xl border border-card-border bg-card p-5 soft-shadow md:p-6 ${className}`}>{children}</section>; }
export function SectionTitle({ title, action }: { title: string; action?: React.ReactNode }) { return <div className="mb-4 flex items-center justify-between gap-3"><h2 className="font-display text-xl font-bold tracking-[-.025em]">{title}</h2>{action}</div>; }
export function formatDate(value?: string | null, withTime = false) { if (!value) return '—'; const d = new Date(value); if (Number.isNaN(d.getTime())) return value; return new Intl.DateTimeFormat('pt-BR', withTime ? { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' } : { day: '2-digit', month: 'long', year: 'numeric' }).format(d); }