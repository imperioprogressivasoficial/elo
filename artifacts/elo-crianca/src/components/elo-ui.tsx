import { useState } from 'react';
import { Link } from 'wouter';
import { Eye, EyeOff, Heart } from 'lucide-react';
import { Alfa } from '@/tema';
import { EloSymbol, EloWordmark } from '@/components/brand';

export function Logo({ light = false, label = 'Criança', href = '/', alfa = false, pequeno = false, semLink = false }: { light?: boolean; label?: string; href?: string; alfa?: boolean; pequeno?: boolean; semLink?: boolean }) {
  const dentro = <>
    <EloSymbol className={`${pequeno ? 'h-[21px]' : 'h-[26px]'} w-auto text-[var(--marca)]`} />
    <EloWordmark className={`${pequeno ? 'h-[15.5px]' : 'h-[19px]'} w-auto ${light ? 'text-white' : 'text-[var(--nome)]'}`} />
    <span className="relative leading-none"><span className={`brand-font block ${pequeno ? 'text-[13px]' : 'text-[15px]'} font-bold leading-none ${light ? 'text-white/80' : 'text-foreground/70'}`}>{label}</span>{alfa && <Alfa light={light} />}</span>
  </>;
  const cls = `flex items-center ${pequeno ? 'gap-2' : 'gap-2.5'}`;
  return semLink ? <span className={cls} role="img" aria-label={`ELO ${label}`}>{dentro}</span> : <Link href={href} className={cls} data-testid="link-logo" aria-label={`ELO ${label}`}>{dentro}</Link>;
}

export function PageHeader({ eyebrow, title, description, action }: { eyebrow?: string; title: string; description?: string; action?: React.ReactNode }) {
  return <div className="mb-7 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
    <div>{eyebrow && <p className="mb-1 text-[13px] font-semibold uppercase tracking-[.04em] text-muted-foreground first-letter:uppercase">{eyebrow}</p>}<h1 className="text-[30px] font-bold leading-[1.05] tracking-[-.04em] text-foreground md:text-[36px]">{title}</h1>{description && <p className="mt-2 max-w-xl text-[16px] leading-relaxed text-muted-foreground">{description}</p>}</div>
    {action}
  </div>;
}

export function Button({ children, variant = 'primary', className = '', ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' | 'danger' }) {
  const styles = { primary: 'bg-[#0b8474] text-white hover:bg-[#0a7568] dark:bg-[#2fd0bb] dark:text-[#04211e] dark:hover:bg-[#4fe0c9]', secondary: 'bg-secondary text-secondary-foreground hover:bg-secondary/85', ghost: 'bg-transparent text-muted-foreground hover:bg-muted hover:text-foreground', danger: 'bg-destructive text-destructive-foreground hover:bg-destructive/90' };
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
/** Campo de texto. O de senha já vem com o olhinho que mostra e esconde. */
export function Field({ label, type, ...props }: React.InputHTMLAttributes<HTMLInputElement> & { label: string; ref?: React.Ref<HTMLInputElement> }) {
  const [ver, setVer] = useState(false), senha = type === 'password';
  const input = <input type={senha && ver ? 'text' : type} className={`w-full rounded-xl border border-input bg-background px-3.5 py-3 text-[16px] outline-none transition-colors placeholder:text-muted-foreground/75 focus:border-primary focus:ring-2 focus:ring-primary/10 ${senha ? 'pr-12' : ''}`} {...props} />;
  return <label className="block"><span className="mb-1.5 block text-[13.5px] font-semibold text-foreground/80">{label}</span>{senha ? <span className="relative block">{input}<button type="button" className="olho" onClick={e => { e.preventDefault(); setVer(v => !v); }} aria-label={ver ? 'Esconder a senha' : 'Mostrar a senha'} aria-pressed={ver} data-testid="button-ver-senha">{ver ? <EyeOff size={20} /> : <Eye size={20} />}</button></span> : input}</label>;
}
export function TextField({ label, ...props }: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string }) { return <label className="block"><span className="mb-1.5 block text-xs font-semibold text-foreground/75">{label}</span><textarea className="min-h-[100px] w-full resize-y rounded-xl border border-input bg-background px-3.5 py-3 text-sm outline-none transition-colors placeholder:text-muted-foreground/60 focus:border-primary focus:ring-2 focus:ring-primary/10" {...props} /></label>; }
export function Card({ children, className = '', ...rest }: { children: React.ReactNode; className?: string; 'data-testid'?: string }) { return <section {...rest} className={`rounded-[22px] bg-card p-5 shadow-[0_1px_2px_rgba(11,31,30,.04),0_12px_32px_-22px_rgba(11,31,30,.35)] md:p-6 ${className}`}>{children}</section>; }
export function SectionTitle({ title, action }: { title: string; action?: React.ReactNode }) { return <div className="mb-3 flex items-center justify-between gap-3"><h2 className="text-[20px] font-bold tracking-[-.02em]">{title}</h2>{action}</div>; }
export function formatDate(value?: string | null, withTime = false) { if (!value) return '—'; const d = new Date(value); if (Number.isNaN(d.getTime())) return value; return new Intl.DateTimeFormat('pt-BR', withTime ? { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' } : { day: '2-digit', month: 'long', year: 'numeric' }).format(d); }