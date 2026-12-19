import { useEffect, useRef, useState } from 'react';
import { useParams } from 'wouter';
import { FileText, Lock, ShieldCheck } from 'lucide-react';
import { Card, Logo } from '@/components/elo-ui';
import { api } from '@/trajeto';

type Info = { linked: boolean; hasPin: boolean; locked: boolean };
type Opened = { name: string; birthDate: string | null; expiresAt: string; documents: { id: number; name: string; contentType: string; size: number; url: string }[] };
type Kid = { id: number; name: string; preferredName?: string | null };

const fmtSize = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/**
 * QR do cartão de documentos (/d/CÓDIGO). Antes do PIN não mostra nada da criança.
 * Pais logados com cartão novo vinculam aqui; qualquer pessoa com o PIN abre os documentos marcados por 10 minutos.
 */
export function DocCardPage() {
  const { code = '' } = useParams<{ code: string }>();
  const [info, setInfo] = useState<Info | null>(null);
  const [kids, setKids] = useState<Kid[] | null>(null);
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [opened, setOpened] = useState<Opened | null>(null);
  const [linked, setLinked] = useState('');
  const [left, setLeft] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    document.title = 'Cartão de documentos ELO';
    api<Info>(`/d/${code}`).then(i => {
      setInfo(i);
      if (!i.linked) api<Kid[]>('/children').then(setKids).catch(() => setKids(null));
    }).catch(() => setInfo({ linked: false, hasPin: false, locked: false }));
  }, [code]);

  useEffect(() => {
    if (!opened) return;
    const tick = () => { const s = Math.max(0, Math.round((new Date(opened.expiresAt).getTime() - Date.now()) / 1000)); setLeft(s); if (!s) { setOpened(null); setPin(''); } };
    tick(); const t = setInterval(tick, 1000); return () => clearInterval(t);
  }, [opened]);

  const open = async (value: string) => {
    if (value.length !== 6 || busy) return;
    setBusy(true); setError('');
    try { setOpened(await api<Opened>(`/d/${code}/abrir`, { method: 'POST', body: JSON.stringify({ pin: value }) })); }
    catch (e) { setError((e as Error).message); setPin(''); input.current?.focus(); }
    finally { setBusy(false); }
  };
  const link = async (k: Kid) => {
    try { await api(`/children/${k.id}/doc-card/link`, { method: 'POST', body: JSON.stringify({ code }) }); setLinked(k.preferredName || k.name); }
    catch (e) { setError((e as Error).message); }
  };

  const icon = (I: typeof Lock) => <span className="grid h-14 w-14 place-items-center rounded-full bg-[#e9f8f6] text-[#0f8f80] dark:bg-[#12302d] dark:text-[#4fe0c9]"><I size={26} /></span>;

  return <div className="min-h-[100dvh] bg-background px-5 pb-10 pt-[calc(env(safe-area-inset-top)+16px)] text-foreground">
    <div className="mx-auto max-w-md space-y-5">
      <Logo />
      {!info && <Card><p className="font-semibold">Lendo o cartão…</p></Card>}

      {info && !info.linked && <Card data-testid="doc-card-new">
        {icon(ShieldCheck)}
        <h1 className="mt-4 font-display text-[24px] font-bold leading-tight">{linked ? `Cartão de ${linked}` : 'Cartão de documentos ELO'}</h1>
        {linked ? <p className="mt-3 text-[15px] font-semibold text-[#0f8f80]">Vinculado. Agora defina o PIN e escolha os documentos na tela do cartão, no app.</p>
          : kids && kids.length ? <><p className="mt-2 text-[15px] text-muted-foreground">Cartão novo. De quem é?</p>
            <div className="mt-3 space-y-2">{kids.map(k => <button key={k.id} onClick={() => link(k)} className="flex w-full items-center justify-between rounded-2xl border border-border bg-card px-4 py-3.5 text-left text-[16px] font-semibold" data-testid={`button-link-card-${k.id}`}>{k.preferredName || k.name}<span className="text-[#0f8f80]">Vincular</span></button>)}</div></>
          : <p className="mt-2 text-[15px] text-muted-foreground">Este cartão ainda não foi ativado. Os pais ativam pelo app ELO, lendo o QR com o celular.</p>}
        {error && <p className="mt-3 text-[14px] font-semibold text-destructive">{error}</p>}
        {linked && <a href="/criancas" className="mt-5 inline-flex font-semibold text-[#0f8f80] dark:text-[#4fe0c9]">Abrir o ELO</a>}
      </Card>}

      {info?.linked && !info.hasPin && <Card data-testid="doc-card-nopin">
        {icon(Lock)}
        <h1 className="mt-4 font-display text-[24px] font-bold leading-tight">Cartão de documentos ELO</h1>
        <p className="mt-2 text-[15px] text-muted-foreground">Os pais ainda não liberaram documentos neste cartão.</p>
      </Card>}

      {info?.linked && info.hasPin && !opened && <Card data-testid="doc-card-pin">
        {icon(Lock)}
        <h1 className="mt-4 font-display text-[24px] font-bold leading-tight">Documentos protegidos</h1>
        <p className="mt-1 text-[15px] text-muted-foreground">Peça o PIN de 6 números aos pais.</p>
        <label className="relative mt-5 block" onClick={() => input.current?.focus()}>
          <span className="grid grid-cols-6 gap-2" aria-hidden="true">{Array.from({ length: 6 }, (_, i) =>
            <span key={i} className={`grid h-14 place-items-center rounded-2xl border-2 text-[24px] font-bold transition-colors ${i === pin.length && !busy ? 'border-[#0f8f80]' : 'border-border'} ${pin[i] ? 'bg-card' : 'bg-muted/40'}`}>{pin[i] ? '•' : ''}</span>)}</span>
          <input ref={input} value={pin} autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={6} aria-label="PIN de 6 números"
            onChange={e => { const v = e.target.value.replace(/\D/g, '').slice(0, 6); setPin(v); if (v.length === 6) open(v); }}
            className="absolute inset-0 h-full w-full opacity-0" data-testid="input-doc-pin" />
        </label>
        {busy && <p className="mt-3 text-[14px] font-semibold text-muted-foreground">Conferindo…</p>}
        {error && <p className="mt-3 text-[14px] font-semibold text-destructive" data-testid="doc-pin-error">{error}</p>}
        <p className="mt-5 text-[12.5px] text-muted-foreground">Os pais são avisados quando os documentos são abertos. 5 erros bloqueiam o cartão por 15 minutos.</p>
      </Card>}

      {opened && <Card data-testid="doc-card-open">
        {icon(ShieldCheck)}
        <h1 className="mt-4 font-display text-[24px] font-bold leading-tight">Documentos de {opened.name}</h1>
        <p className="mt-1 text-[14px] font-semibold text-muted-foreground">Acesso fecha em {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</p>
        {opened.documents.length ? <div className="mt-4 space-y-2">{opened.documents.map(d =>
          <a key={d.id} href={d.url} target="_blank" rel="noopener" className="flex items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3.5" data-testid={`doc-open-${d.id}`}>
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#e9f8f6] text-[#0f8f80] dark:bg-[#12302d] dark:text-[#4fe0c9]"><FileText size={20} /></span>
            <span className="min-w-0 flex-1"><b className="block truncate text-[15.5px]">{d.name}</b><small className="text-[12.5px] text-muted-foreground">{d.contentType.includes('pdf') ? 'PDF' : 'Imagem'} · {fmtSize(d.size)}</small></span>
            <span className="text-[14px] font-semibold text-[#0f8f80]">Abrir</span>
          </a>)}</div>
          : <p className="mt-4 text-[15px] text-muted-foreground">Nenhum documento marcado para o cartão.</p>}
        <button onClick={() => { setOpened(null); setPin(''); }} className="mt-5 w-full rounded-2xl border border-border py-3 text-[15px] font-semibold">Fechar agora</button>
      </Card>}
    </div>
  </div>;
}
