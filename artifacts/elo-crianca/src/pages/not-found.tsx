import { Link } from 'wouter';
import { Logo } from '@/components/elo-ui';

export default function NotFound() {
  return <div className="noise grid min-h-[100dvh] place-items-center bg-background px-6" data-testid="not-found">
    <div className="max-w-sm text-center">
      <div className="mb-10 flex justify-center"><Logo /></div>
      <p className="text-[64px] font-bold leading-none tracking-[-.05em] text-foreground/15">404</p>
      <h1 className="mt-3 text-[28px] font-bold tracking-[-.03em]">Esta página não existe</h1>
      <p className="mt-2 text-[16px] leading-relaxed text-muted-foreground">O link pode estar incompleto. Volte para o início do app.</p>
      <Link href="/" className="mt-7 inline-flex rounded-2xl bg-foreground px-6 py-3.5 text-[16px] font-semibold text-background" data-testid="link-not-found-home">Ir para o início</Link>
    </div>
  </div>;
}
