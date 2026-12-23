import { Link } from 'wouter';
import { ligarSom, useSom } from '@/som';

/** Liga e desliga os sons do app, com atalho para ouvir cada um. */
export function SomSwitch() {
  const on = useSom();
  return <div className="flex items-center gap-3.5"><div className="min-w-0 flex-1"><p className="text-[16px] font-semibold">Sons do ELO</p><Link href="/sons" className="text-[14px] font-semibold text-[#0a7568] dark:text-[#6fe0d1]" data-testid="link-sons">Ouvir todos</Link></div>
    <button type="button" role="switch" aria-checked={on} aria-label="Sons do ELO" onClick={() => ligarSom(!on)} data-testid="switch-som" className={`relative h-[31px] w-[51px] shrink-0 rounded-full transition-colors ${on ? 'bg-[#34c759]' : 'bg-foreground/15'}`}><span className={`absolute left-0 top-[2px] h-[27px] w-[27px] rounded-full bg-white shadow-[0_3px_8px_rgba(0,0,0,.15)] transition-transform ${on ? 'translate-x-[22px]' : 'translate-x-[2px]'}`} /></button></div>;
}
