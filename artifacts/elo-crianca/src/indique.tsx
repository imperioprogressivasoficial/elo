import { useCallback, useEffect, useState } from 'react';
import { Check, ChevronRight, Copy, HandCoins } from 'lucide-react';
import { Card, PageHeader } from '@/components/elo-ui';
import { api } from '@/trajeto';

/** Indique e Ganhe: o mesmo extrato da página de parceiros, em versão curta dentro do app. */
export type Statement = {
  partner: { code: string; kind: 'motorista' | 'escola' | 'pai'; kindLabel: string; name: string; sharePct: number; monthlyFeeCents: number };
  families: number; children: number; activeThisMonth: number;
  thisMonth: { month: string; runningCents: number; feeCents: number };
  balanceCents: number;
  people: { name: string; family: string; plan: 'anual' | 'mensal'; bippedThisMonth: boolean; linked: boolean; totalCents: number }[];
  shareUrl: string; panelUrl: string;
};

export const money = (c: number) => `${c < 0 ? '-' : ''}R$\u00a0${(Math.abs(c) / 100).toFixed(2).replace('.', ',')}`;

function shareText(s: Statement) {
  if (s.partner.kind === 'motorista') return `Pais, agora a van tem o ELO: vocês recebem um aviso no celular quando a criança embarca e desembarca, e acompanham o trajeto ao vivo. Assinem pelo meu link: ${s.shareUrl}`;
  return `Uso o ELO para saber quando meu filho embarca e desembarca, e acompanho o trajeto da van ao vivo. Assine pelo meu link: ${s.shareUrl}`;
}

/** Código, link e botões de envio. */
function ShareBox({ s }: { s: Statement }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => { try { await navigator.clipboard.writeText(s.shareUrl); setCopied(true); setTimeout(() => setCopied(false), 1600); } catch { window.prompt('Seu link:', s.shareUrl); } };
  return <div>
    <div className="flex items-end justify-between gap-3">
      <div className="min-w-0"><p className="text-[12px] font-bold uppercase tracking-[.08em] text-muted-foreground">Seu código</p><p className="mt-1 bg-gradient-to-r from-foreground to-[#1b8a80] bg-clip-text font-display text-[31px] font-bold leading-none tracking-[.1em] text-transparent" data-testid="text-ref-code">{s.partner.code}</p></div>
      <button onClick={copy} className="flex shrink-0 items-center gap-1.5 rounded-full bg-[#e9f8f6] px-3.5 py-2 text-[13.5px] font-semibold text-[#0f6f66] dark:bg-[#12302d] dark:text-[#4fe0c9]" data-testid="button-copy-ref">{copied ? <Check size={15} /> : <Copy size={15} />}{copied ? 'Copiado' : 'Copiar link'}</button>
    </div>
    <a href={`https://wa.me/?text=${encodeURIComponent(shareText(s))}`} target="_blank" rel="noreferrer" className="mt-4 flex w-full items-center justify-center rounded-2xl bg-[#1fae5a] py-3.5 text-[16px] font-semibold text-white" data-testid="link-ref-whatsapp">Mandar no WhatsApp</a>
  </div>;
}

function Stat({ label, value, hint, dark, negative }: { label: string; value: string; hint?: string; dark?: boolean; negative?: boolean }) {
  return <div className={`rounded-[20px] p-4 ${dark ? 'bg-gradient-to-br from-[#0b1f1e] to-[#14403c] text-white' : 'bg-card shadow-[0_1px_2px_rgba(11,31,30,.04),0_12px_32px_-22px_rgba(11,31,30,.35)]'}`}>
    <p className={`text-[12.5px] font-semibold ${dark ? 'text-[#a8cfca]' : 'text-muted-foreground'}`}>{label}</p>
    <p className={`mt-1 whitespace-nowrap text-[24px] font-bold tracking-[-.03em] ${negative ? (dark ? 'text-[#ffb4aa]' : 'text-destructive') : ''}`}>{value}</p>
    {hint && <p className={`mt-0.5 text-[12px] leading-snug ${dark ? 'text-[#a8cfca]' : 'text-muted-foreground'}`}>{hint}</p>}
  </div>;
}

/** Bloco do app do motorista: convite para ativar, depois o resumo dos ganhos. */
export function DriverReferral({ code, driverName }: { code: string; driverName: string }) {
  const [s, setS] = useState<Statement | null | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: driverName, phone: '', pixKey: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api<Statement | { partner: null }>(`/driver/${code}/parceiro`).then(r => setS(r.partner ? r as Statement : null)).catch(() => setS(null)), [code]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { setForm(f => ({ ...f, name: f.name || driverName })); }, [driverName]);
  const activate = async () => {
    setBusy(true); setErr('');
    try { setS(await api<Statement>(`/driver/${code}/parceiro`, { method: 'POST', body: JSON.stringify(form) })); setOpen(false); }
    catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };
  if (s === undefined) return null;
  if (!s) return <section data-testid="driver-referral-offer">
    <div className="overflow-hidden rounded-[24px] bg-gradient-to-br from-[#0b1f1e] via-[#123b37] to-[#1b6f67] p-5 text-white">
      <div className="flex items-start gap-3"><span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-white/15"><HandCoins size={22} /></span>
        <div><h2 className="font-display text-[21px] font-bold leading-tight">Ganhe com cada família</h2><p className="mt-1 text-[14px] text-[#cfe9e6]">Os pais que assinarem pelo seu link rendem uma parte da mensalidade para você, todo mês, enquanto estiverem ativos e a criança embarcar com você.</p></div></div>
      {!open ? <button onClick={() => setOpen(true)} className="mt-4 w-full rounded-2xl bg-[#81d8d0] py-3.5 text-[16px] font-semibold text-[#0b1f1e]" data-testid="button-referral-open">Quero meu código</button>
        : <div className="mt-4 space-y-2.5">
          {([['name', 'Nome completo', 'name'], ['phone', 'Celular (WhatsApp)', 'tel'], ['pixKey', 'Chave Pix para receber', 'off']] as const).map(([k, label, ac]) =>
            <label key={k} className="block"><span className="mb-1 block text-[12.5px] font-semibold text-[#cfe9e6]">{label}</span>
              <input value={form[k]} onChange={e => setForm({ ...form, [k]: e.target.value })} autoComplete={ac} inputMode={k === 'phone' ? 'tel' : undefined} className="w-full rounded-xl border-0 bg-white/12 px-3.5 py-3 text-[16px] text-white outline-none placeholder:text-white/40 focus:bg-white/20" data-testid={`input-referral-${k}`} /></label>)}
          <p className="text-[12.5px] text-[#cfe9e6]">App do transporte: R$&nbsp;97 por mês, descontados dos seus ganhos.</p>
          {err && <p className="rounded-xl bg-[#ffe5e2] px-3 py-2 text-[13.5px] font-semibold text-[#8a1c12]">{err}</p>}
          <button onClick={activate} disabled={busy} className="w-full rounded-2xl bg-[#81d8d0] py-3.5 text-[16px] font-semibold text-[#0b1f1e] disabled:opacity-60" data-testid="button-referral-activate">{busy ? 'Gerando…' : 'Gerar meu código'}</button>
        </div>}
    </div>
  </section>;
  return <section data-testid="driver-referral">
    <div className="mb-2 flex items-baseline justify-between"><h2 className="font-display text-[20px] font-bold">Indique e ganhe</h2><a href={s.panelUrl} className="flex items-center text-[13.5px] font-semibold text-[#0f8f80]" data-testid="link-referral-panel">Extrato<ChevronRight size={15} /></a></div>
    <Card><ShareBox s={s} /></Card>
    <div className="mt-3 grid grid-cols-2 gap-3">
      <Stat dark label={s.balanceCents < 0 ? 'A pagar' : 'A receber'} value={money(Math.abs(s.balanceCents))} negative={s.balanceCents < 0} hint="Meses fechados" />
      <Stat label="Este mês" value={money(s.thisMonth.runningCents)} hint={`${s.activeThisMonth} de ${s.children} crianças rendendo`} />
    </div>
  </section>;
}

/** Página dos pais: indicou, ganhou desconto no próprio plano. */
export function IndiquePage({ AppShell }: { AppShell: React.ComponentType<{ children: React.ReactNode }> }) {
  const [s, setS] = useState<Statement | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => { api<Statement>('/indicacao').then(setS).catch(e => setErr((e as Error).message)); }, []);
  return <AppShell><div className="stagger"><PageHeader eyebrow="indique e ganhe" title="Indique o ELO" description="Cada família que assinar pelo seu código vira desconto no seu plano, todo mês." />
    <div className="max-w-2xl space-y-4">
      {err && <Card><p className="font-semibold">{err}</p></Card>}
      {!s && !err && <Card><div className="h-28 animate-pulse rounded-2xl bg-foreground/[.05]" /></Card>}
      {s && <>
        <div className="overflow-hidden rounded-[24px] bg-gradient-to-br from-[#9fe5de] via-[#81d8d0] to-[#4fbfb5] p-5 text-[#0b1f1e]">
          <p className="font-display text-[24px] font-bold leading-tight">Indique 2 famílias.<br />Seu plano sai de graça.</p>
          <p className="mt-1.5 text-[14px] text-[#14403c]">No plano mensal, cada família que assinar pelo seu código rende R$&nbsp;9,95 de desconto para você. Duas cobrem os R$&nbsp;19,90 do seu mês. A família indicada paga o mesmo preço.</p>
        </div>
        <Card><ShareBox s={s} /></Card>
        <div className="grid grid-cols-2 gap-3">
          <Stat dark label="Seu crédito" value={money(Math.max(0, s.balanceCents))} hint="Desconto no seu plano" />
          <Stat label="Famílias" value={String(s.families)} hint={`${s.activeThisMonth} rendendo este mês`} />
        </div>
        {s.people.length > 0 && <Card><h2 className="font-display text-[18px] font-bold">Quem assinou pelo seu código</h2>
          <div className="mt-2 divide-y divide-border/70">{s.people.map((x, i) => <div key={i} className="flex items-center gap-3 py-3"><span className="grid h-10 w-10 place-items-center rounded-full bg-gradient-to-br from-[#9fe5de] to-[#4fbfb5] font-bold text-[#0b1f1e]">{x.family.slice(0, 1)}</span><div className="min-w-0 flex-1"><p className="font-semibold">Família {x.family}</p><p className="text-[13px] text-muted-foreground">Plano {x.plan}</p></div><span className="font-semibold">{money(x.totalCents)}</span></div>)}</div>
        </Card>}
        <p className="px-1 text-[12.5px] text-muted-foreground">O crédito vale como desconto no seu plano ELO. Cada mensalidade rende depois de 30 dias do pagamento da família indicada.</p>
      </>}
    </div>
  </div></AppShell>;
}
