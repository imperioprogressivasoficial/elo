import { useEffect, useState } from 'react';
import { Link, useParams } from 'wouter';
import QRCode from 'qrcode';
import { ArrowLeft, Check, CreditCard, Lock, Nfc } from 'lucide-react';
import { api, Face } from '@/trajeto';

type Card = { childId: number; name: string; code: string; color: string; url: string; people: string[]; photoUrl: string | null; size: string | null; wallet: { apple: boolean; google: boolean } };
const DARK = ['#1c1c1e', '#1f6fd1', '#d93a3a', '#2fa84f'];
const isApple = () => /iPhone|iPad|Macintosh/.test(navigator.userAgent);

/** Cartão da criança no celular dos pais. O QR leva ao mesmo link da pulseira: vale no transporte e na escola. */
export function ChildCardPage({ AppShell }: { AppShell: (p: { children: React.ReactNode; hideHeader?: boolean }) => React.ReactElement }) {
  const { id = '' } = useParams<{ id: string }>();
  const [card, setCard] = useState<Card | null>(null);
  const [qr, setQr] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { api<Card>(`/children/${id}/card`).then(setCard).catch(e => setError((e as Error).message)); }, [id]);
  useEffect(() => { if (card) QRCode.toDataURL(card.url, { margin: 1, width: 520, errorCorrectionLevel: 'M', color: { dark: '#0b1f1e', light: '#ffffff' } }).then(setQr); }, [card]);

  const google = async () => {
    setBusy(true); setError('');
    try { const r = await api<{ url: string }>(`/children/${id}/wallet/google`); window.location.href = r.url; }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  const dark = card ? DARK.includes(card.color) : false;
  const apple = card?.wallet.apple, googleOn = card?.wallet.google;
  const order = typeof navigator !== 'undefined' && isApple() ? ['apple', 'google'] : ['google', 'apple'];

  return <AppShell hideHeader>
    <div className="mx-auto max-w-md px-5 pb-28 pt-[calc(env(safe-area-inset-top)+14px)]">
      <Link href={`/criancas/${id}`} className="inline-flex items-center gap-1.5 text-[15px] font-semibold text-muted-foreground"><ArrowLeft size={18} />Voltar</Link>
      <h1 className="mt-4 font-display text-[28px] font-bold leading-tight">Cartão no celular</h1>
      <p className="mt-1 text-[15px] text-muted-foreground">Mostre o QR ao motorista ou à escola. Vale como a pulseira.</p>
      {error && !card && <p className="mt-6 font-semibold text-destructive">{error}</p>}
      {card && <div className="kid-card mt-6" style={{ ['--kc' as string]: card.color }} data-dark={dark ? '1' : '0'} data-testid="kid-card">
        <div className="flex items-center justify-between"><span className="text-[13px] font-bold tracking-wide opacity-90">ELO Criança</span><span className="flex items-center gap-1.5 text-[12px] font-semibold opacity-85"><Nfc size={14} />Pulseira NFC</span></div>
        <div className="mt-5 flex items-center gap-4">
          <span className="rounded-full ring-4 ring-white/40"><Face kid={{ id: card.childId, name: card.name, photoUrl: card.photoUrl }} size={64} /></span>
          <div className="min-w-0"><p className="truncate font-display text-[26px] font-bold leading-tight">{card.name}</p><p className="font-data text-[14px] tracking-[.16em] opacity-85">{card.code}</p></div>
        </div>
        <div className="mx-auto mt-6 w-[72%] rounded-[20px] bg-white p-3 shadow-[0_18px_40px_-18px_rgba(0,0,0,.45)]">{qr ? <img src={qr} alt={`QR Code da pulseira de ${card.name}`} className="block h-auto w-full" data-testid="kid-card-qr" /> : <div className="aspect-square" />}</div>
        {card.people.length > 0 && <div className="mt-5"><p className="text-[12px] font-semibold uppercase tracking-wider opacity-75">Quem pode buscar</p><p className="mt-0.5 text-[15px] font-semibold">{card.people.slice(0, 4).join(', ')}</p></div>}
      </div>}
      {card && <div className="mt-6 space-y-3">
        {order.map(w => w === 'apple'
          ? <a key="apple" href={apple ? `/api/children/${id}/wallet/apple` : undefined} aria-disabled={!apple} className={`wallet-btn ${apple ? '' : 'wallet-off'}`} data-testid="button-wallet-apple">
              <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M16.37 12.6c.03 2.6 2.28 3.46 2.3 3.47-.02.06-.36 1.23-1.19 2.44-.72 1.04-1.46 2.08-2.63 2.1-1.15.02-1.52-.68-2.83-.68-1.32 0-1.73.66-2.82.7-1.13.04-1.99-1.13-2.71-2.17-1.48-2.13-2.6-6.02-1.09-8.65.75-1.3 2.1-2.13 3.56-2.15 1.11-.02 2.16.75 2.83.75.68 0 1.95-.93 3.29-.79.56.02 2.13.23 3.14 1.7-.08.05-1.87 1.1-1.85 3.28M14.2 4.4c.6-.73 1-1.73.89-2.74-.86.03-1.9.57-2.52 1.3-.55.64-1.04 1.66-.91 2.65.96.07 1.94-.49 2.54-1.21"/></svg>
              <span><small>{apple ? 'Adicionar à' : 'Em breve na'}</small>Carteira Apple</span></a>
          : <button key="google" onClick={googleOn ? google : undefined} disabled={!googleOn || busy} className={`wallet-btn ${googleOn ? '' : 'wallet-off'}`} data-testid="button-wallet-google">
              <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="#4285F4" d="M21.6 12.23c0-.68-.06-1.33-.17-1.96H12v3.7h5.39a4.6 4.6 0 0 1-2 3.02v2.5h3.23c1.9-1.74 2.98-4.3 2.98-7.26"/><path fill="#34A853" d="M12 22c2.7 0 4.96-.9 6.62-2.43l-3.23-2.5c-.9.6-2.04.95-3.39.95-2.6 0-4.81-1.76-5.6-4.12H3.07v2.59A10 10 0 0 0 12 22"/><path fill="#FBBC05" d="M6.4 13.9a6 6 0 0 1 0-3.8V7.51H3.07a10 10 0 0 0 0 8.98z"/><path fill="#EA4335" d="M12 5.98c1.47 0 2.79.5 3.83 1.5l2.87-2.87A9.6 9.6 0 0 0 12 2a10 10 0 0 0-8.93 5.51L6.4 10.1C7.19 7.74 9.4 5.98 12 5.98"/></svg>
              <span><small>{googleOn ? 'Salvar no' : 'Em breve no'}</small>Google Carteira</span></button>)}
        {error && <p className="text-[13.5px] font-semibold text-destructive">{error}</p>}
        <p className="pt-1 text-center text-[12.5px] text-muted-foreground">Aumente o brilho da tela para o motorista ler mais rápido.</p>
      </div>}
      {card && <PhysicalCard card={card} dark={dark} />}
    </div>
  </AppShell>;
}

type Me = { name: string; phone: string; email: string };
const FIELDS: [keyof Addr, string, string?][] = [['name', 'Nome completo'], ['phone', 'Celular com DDD', 'tel'], ['email', 'E-mail', 'email'], ['cep', 'CEP', 'numeric'], ['street', 'Rua'], ['number', 'Número'], ['complement', 'Complemento (opcional)'], ['neighborhood', 'Bairro'], ['city', 'Cidade'], ['state', 'UF']];
type Addr = { name: string; phone: string; email: string; cep: string; street: string; number: string; complement: string; neighborhood: string; city: string; state: string };
const EMPTY: Addr = { name: '', phone: '', email: '', cep: '', street: '', number: '', complement: '', neighborhood: '', city: '', state: '' };
const ADDR_KEY = 'elo.entrega';

type DocCard = { cardCode: string | null; hasPin: boolean; locked: boolean; documents: { id: number; name: string; onCard: boolean }[] };

/** Cartão de documentos (R$ 19,90, pago uma vez): fica com os pais. O QR abre os documentos marcados só com o PIN. */
function PhysicalCard({ card, dark }: { card: Card; dark: boolean }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState<Addr>(() => ({ ...EMPTY, ...JSON.parse(localStorage.getItem(ADDR_KEY) || '{}') }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [dc, setDc] = useState<DocCard | null>(null);
  const [pin, setPin] = useState('');
  const [pinMsg, setPinMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [editPin, setEditPin] = useState(false);
  const load = () => api<DocCard>(`/children/${card.childId}/doc-card`).then(setDc).catch(() => {});
  useEffect(() => { load(); }, [card.childId]);
  useEffect(() => {
    if (!open) return;
    api<Me>('/auth/me').then(u => setF(v => ({ ...v, name: v.name || u.name, phone: v.phone || u.phone, email: v.email || u.email }))).catch(() => {});
  }, [open]);
  const set = (k: keyof Addr, v: string) => setF(x => ({ ...x, [k]: v }));
  const cep = async (v: string) => {
    set('cep', v);
    const d = v.replace(/\D/g, '');
    if (d.length !== 8) return;
    try {
      const a = await (await fetch(`https://viacep.com.br/ws/${d}/json/`)).json();
      if (!a.erro) setF(x => ({ ...x, street: x.street || a.logradouro || '', neighborhood: x.neighborhood || a.bairro || '', city: a.localidade || x.city, state: a.uf || x.state }));
    } catch { /* sem internet: preenche à mão */ }
  };
  const savePin = async () => {
    setPinMsg(null);
    try { await api(`/children/${card.childId}/doc-pin`, { method: 'PUT', body: JSON.stringify({ pin }) }); setPin(''); setEditPin(false); setPinMsg({ ok: true, text: 'PIN salvo. Guarde só com você.' }); load(); }
    catch (e) { setPinMsg({ ok: false, text: (e as Error).message }); }
  };
  const toggleDoc = async (id: number, onCard: boolean) => {
    setDc(d => d && { ...d, documents: d.documents.map(x => x.id === id ? { ...x, onCard } : x) });
    try { await api(`/children/${card.childId}/documents/${id}`, { method: 'PATCH', body: JSON.stringify({ onCard }) }); }
    catch { load(); }
  };
  const order = async () => {
    setBusy(true); setError('');
    try {
      localStorage.setItem(ADDR_KEY, JSON.stringify({ ...f, name: '', phone: '', email: '' }));
      const r = await api<{ code: string; checkoutUrl: string | null }>('/loja/cartao', { method: 'POST', body: JSON.stringify({ childId: card.childId, ...f }) });
      window.location.href = r.checkoutUrl || `/vendas/pedido?c=${r.code}&novo=1`;
    } catch (e) { setError((e as Error).message); setBusy(false); }
  };
  const onCard = dc?.documents.filter(d => d.onCard).length ?? 0;

  return <section className="mt-10" data-testid="physical-card">
    <h2 className="font-display text-[22px] font-bold leading-tight">Cartão de documentos</h2>
    <p className="mt-1 text-[14.5px] text-muted-foreground">Fica com você. O QR abre os documentos de {card.name} só com o seu PIN. Saia sem pasta de documentos.</p>
    <div className="mt-4 flex items-center gap-4 rounded-[24px] bg-card p-4 shadow-[0_1px_2px_rgba(11,31,30,.05),0_16px_34px_-26px_rgba(11,31,30,.5)]">
      <div className="kid-card relative !rounded-[10px] !p-0 h-[58px] w-[92px] shrink-0 -rotate-6" style={{ ['--kc' as string]: card.color }} data-dark={dark ? '1' : '0'} aria-hidden="true">
        <span className="absolute left-2 top-1.5 text-[8px] font-bold tracking-wide opacity-90">ELO</span>
        <span className="absolute bottom-2 left-2 h-[11px] w-[15px] rounded-[2px] bg-gradient-to-br from-[#f6dd8b] to-[#c9a64a]" />
        <span className="absolute bottom-2 right-2 grid h-[22px] w-[22px] place-items-center rounded-[4px] bg-white"><Lock size={13} color="#0b1f1e" /></span>
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-[16px] font-bold leading-tight">{dc?.cardCode ? 'Cartão ativo' : 'Cartão físico com chip'}</p>
        <p className="mt-0.5 text-[13px] leading-snug text-muted-foreground">{dc?.cardCode ? <>Código <span className="font-data tracking-[.12em]">{dc.cardCode}</span> · {onCard} {onCard === 1 ? 'documento' : 'documentos'} no cartão</> : 'Mesmo tamanho de um cartão de banco.'}</p>
        {!dc?.cardCode && <p className="mt-1 text-[15px] font-bold">R$&nbsp;19,90 <span className="text-[12.5px] font-medium text-muted-foreground">pago uma vez</span></p>}
      </div>
    </div>

    {dc && <div className="mt-3 rounded-[24px] bg-card p-4" data-testid="doc-card-setup">
      <div className="flex items-center justify-between gap-3">
        <div><p className="text-[15px] font-bold">PIN do cartão</p><p className="text-[13px] text-muted-foreground">{dc.locked ? 'Bloqueado por tentativas erradas' : dc.hasPin ? 'Definido. Só quem tem o PIN abre.' : '6 números. Sem PIN, o cartão não abre nada.'}</p></div>
        {dc.hasPin && !editPin && <button onClick={() => setEditPin(true)} className="shrink-0 rounded-full border border-border px-3.5 py-1.5 text-[13.5px] font-semibold">Trocar</button>}
      </div>
      {(!dc.hasPin || editPin) && <div className="mt-3 flex gap-2">
        <input value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" type="password" autoComplete="new-password" placeholder="••••••" aria-label="Novo PIN de 6 números"
          className="min-w-0 flex-1 rounded-xl border border-border bg-background px-3 py-2.5 text-center font-data text-[20px] tracking-[.4em] outline-none focus:border-primary" data-testid="input-doc-pin-new" />
        <button onClick={savePin} disabled={pin.length !== 6} className="rounded-xl bg-foreground px-4 text-[15px] font-bold text-background disabled:opacity-40" data-testid="button-save-pin">Salvar</button>
      </div>}
      {pinMsg && <p className={`mt-2 text-[13px] font-semibold ${pinMsg.ok ? 'text-[#0f8f80]' : 'text-destructive'}`}>{pinMsg.text}</p>}

      <p className="mt-5 text-[15px] font-bold">Documentos no cartão</p>
      {dc.documents.length ? <div className="mt-2 divide-y divide-border">{dc.documents.map(d =>
        <label key={d.id} className="flex cursor-pointer items-center gap-3 py-2.5">
          <span className="min-w-0 flex-1 truncate text-[15px]">{d.name}</span>
          <input type="checkbox" checked={d.onCard} onChange={e => toggleDoc(d.id, e.target.checked)} className="peer sr-only" data-testid={`toggle-doc-${d.id}`} />
          <span className="relative h-[26px] w-[44px] shrink-0 rounded-full bg-muted transition-colors after:absolute after:left-[3px] after:top-[3px] after:h-5 after:w-5 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:bg-[#1b8a80] peer-checked:after:translate-x-[18px] peer-focus-visible:ring-2 peer-focus-visible:ring-primary" aria-hidden="true" />
        </label>)}</div>
        : <p className="mt-1 text-[13.5px] text-muted-foreground">Nenhum documento salvo ainda. <Link href={`/criancas/${card.childId}`} className="font-semibold text-[#0f8f80]">Adicionar RG, certidão, vacina, plano de saúde</Link></p>}
    </div>}

    {!open && <button onClick={() => setOpen(true)} className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl bg-foreground py-3.5 text-[16px] font-bold text-background" data-testid="button-order-card"><CreditCard size={18} />{dc?.cardCode ? 'Pedir outro cartão · R$\u00a019,90' : 'Pedir cartão físico · R$\u00a019,90'}</button>}
    {open && <div className="mt-4 rounded-[24px] bg-card p-4">
      <p className="text-[15px] font-bold">Para onde enviamos?</p>
      <div className="mt-2 grid grid-cols-2 gap-x-3">
        {FIELDS.map(([k, label, mode]) => <label key={k} className={`mt-3 block ${['name', 'email', 'street', 'complement'].includes(k) ? 'col-span-2' : ''}`}>
          <span className="text-[12.5px] font-semibold text-muted-foreground">{label}</span>
          <input value={f[k]} onChange={e => k === 'cep' ? cep(e.target.value) : set(k, k === 'state' ? e.target.value.toUpperCase().slice(0, 2) : e.target.value)}
            inputMode={mode === 'numeric' ? 'numeric' : mode === 'tel' ? 'tel' : undefined} type={mode === 'email' ? 'email' : 'text'}
            className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2.5 text-[16px] outline-none focus:border-primary" data-testid={`input-card-${k}`} />
        </label>)}
      </div>
      {error && <p className="mt-3 text-[13.5px] font-semibold text-destructive">{error}</p>}
      <button onClick={order} disabled={busy} className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl bg-foreground py-3.5 text-[16px] font-bold text-background disabled:opacity-60" data-testid="button-pay-card"><Check size={18} />{busy ? 'Enviando…' : 'Ir para o pagamento · R$\u00a019,90'}</button>
      <p className="mt-2 text-center text-[12.5px] text-muted-foreground">Pix ou cartão pela InfinitePay. {dc?.cardCode ? 'Sai com o mesmo QR. Perdeu o antigo? Troque o PIN.' : ''}</p>
    </div>}
  </section>;
}
