import { useEffect, useState } from 'react';
import { useLocation } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { nfcSupported, useNfc, bandCodeFrom } from '@/nfc';
import { Bell, BellRing, Bus, CircleAlert, FileText, CalendarClock, ScanLine, KeyRound, Trash2, LogOut, Smartphone, RefreshCw, Check, Nfc, Wallet, ChevronRight } from 'lucide-react';
import { ThemeSwitch } from '@/tema';
import { api, photoSrc } from '@/trajeto';
import { LostModeCard } from '@/achados';
import { SO_TRANSPORTE } from '@/foco';
import { Card, SectionTitle, Button, Field, PageHeader } from '@/components/elo-ui';

type Prefs = { van: boolean; band: boolean; missed: boolean; access: boolean; routine: boolean; push: boolean };
type User = { id: number; name: string; email: string; phone: string; photoUrl?: string | null };

const TOPICS: { key: keyof Prefs; icon: React.ElementType; title: string; text: string }[] = [
  { key: 'van', icon: Bus, title: 'A van saiu e está chegando', text: 'Quando o trajeto começa e uns 5 minutos antes de chegar.' },
  { key: 'band', icon: ScanLine, title: 'Embarque e desembarque', text: 'Cada leitura da pulseira, com o horário.' },
  { key: 'missed', icon: CircleAlert, title: 'Não embarcou', text: 'A van passou pelo ponto e a pulseira não foi lida.' },
  { key: 'access', icon: FileText, title: 'Acessos e documentos', text: 'Quando alguém abre o que você liberou.' },
  { key: 'routine', icon: CalendarClock, title: 'Lembretes e rotina', text: 'Os lembretes que você criou.' },
];

function b64ToBytes(value: string) {
  const pad = '='.repeat((4 - (value.length % 4)) % 4);
  const raw = atob((value + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;

function Switch({ on, onChange, testId }: { on: boolean; onChange: (v: boolean) => void; testId: string }) {
  return <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} data-testid={testId}
    className={`relative h-[31px] w-[51px] shrink-0 rounded-full transition-colors ${on ? 'bg-[#34c759]' : 'bg-foreground/15'}`}>
    <span className={`absolute left-0 top-[2px] h-[27px] w-[27px] rounded-full bg-white shadow-[0_3px_8px_rgba(0,0,0,.15)] transition-transform ${on ? 'translate-x-[22px]' : 'translate-x-[2px]'}`} />
  </button>;
}

/** Aviso no celular (Web Push): pede permissão, inscreve o aparelho e manda um teste. */
export function PushCard({ pushKey, devices, onChanged }: { pushKey: string | null; devices: number; onChanged: () => void }) {
  const [state, setState] = useState<'checking' | 'on' | 'off' | 'blocked' | 'unsupported' | 'ios-install'>('checking');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  useEffect(() => {
    (async () => {
      if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) { setState(isIos() && !isStandalone() ? 'ios-install' : 'unsupported'); return; }
      if (Notification.permission === 'denied') { setState('blocked'); return; }
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      setState(sub ? 'on' : 'off');
    })().catch(() => setState('unsupported'));
  }, []);
  const enable = async () => {
    if (!pushKey) return;
    setBusy(true); setMsg('');
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') { setState(permission === 'denied' ? 'blocked' : 'off'); return; }
      const reg = (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register('/sw.js'));
      await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(pushKey) }));
      await api('/push/subscribe', { method: 'POST', body: JSON.stringify(sub.toJSON()) });
      await api('/push/test', { method: 'POST', body: '{}' });
      setState('on'); setMsg('Pronto. Mandamos um aviso de teste.'); onChanged();
    } catch (e) { setMsg((e as Error).message || 'Não foi possível ligar os avisos'); }
    finally { setBusy(false); }
  };
  const disable = async () => {
    setBusy(true);
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      if (sub) { await api('/push/unsubscribe', { method: 'POST', body: JSON.stringify({ endpoint: sub.endpoint }) }); await sub.unsubscribe(); }
      setState('off'); setMsg(''); onChanged();
    } finally { setBusy(false); }
  };
  return <div className="flex items-start gap-3.5 px-4 py-3.5">
    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[12px] bg-[#0b1f1e] text-white dark:bg-[#4fe0c9] dark:text-[#0b1f1e]">{state === 'on' ? <BellRing size={19} /> : <Smartphone size={19} />}</span>
    <div className="min-w-0 flex-1">
      <p className="text-[16px] font-semibold">Avisos neste celular</p>
      <p className="mt-0.5 text-[13.5px] text-muted-foreground">
        {state === 'on' && `Ligado${devices > 1 ? ` · ${devices} aparelhos` : ''}. Os avisos chegam mesmo com o app fechado.`}
        {state === 'off' && 'Receba na tela do celular, como mensagem, mesmo com o app fechado.'}
        {state === 'blocked' && 'Bloqueado nos ajustes do celular. Libere as notificações do ELO nos ajustes do navegador.'}
        {state === 'ios-install' && 'No iPhone: toque em Compartilhar e "Adicionar à Tela de Início". Abra o ELO pelo ícone e ligue aqui.'}
        {state === 'unsupported' && 'Este navegador não recebe avisos. Use o Chrome no Android ou o app na tela de início do iPhone.'}
        {state === 'checking' && 'Verificando…'}
      </p>
      {msg && <p className="mt-1.5 text-[13px] font-semibold text-[#0f8f80]">{msg}</p>}
      {(state === 'off' || state === 'on') && <div className="mt-2.5 flex gap-2">
        {state === 'off' ? <Button onClick={enable} disabled={busy || !pushKey} className="px-4 py-2 text-[14px]" data-testid="button-push-on"><Bell size={15} /> {busy ? 'Ligando…' : 'Ligar avisos'}</Button>
          : <><Button variant="secondary" onClick={() => api('/push/test', { method: 'POST', body: '{}' }).then(() => setMsg('Aviso de teste enviado.'))} className="px-4 py-2 text-[14px]" data-testid="button-push-test">Testar</Button><Button variant="ghost" onClick={disable} disabled={busy} className="px-3 py-2 text-[14px]" data-testid="button-push-off">Desligar</Button></>}
      </div>}
    </div>
  </div>;
}

async function sendPhoto(file: File) {
  const { uploadURL, objectPath } = await api<{ uploadURL: string; objectPath: string }>('/storage/uploads/request-url', { method: 'POST', body: JSON.stringify({ name: file.name, size: file.size, contentType: file.type }) });
  if (!(await fetch(uploadURL, { method: 'PUT', headers: { 'Content-Type': file.type }, body: file })).ok) throw new Error('Não foi possível enviar a foto.');
  return objectPath;
}

export function AccountPage({ AppShell }: { AppShell: React.ComponentType<{ children: React.ReactNode }> }) {
  const [, setLocation] = useLocation();
  const qc = useQueryClient();
  const [user, setUser] = useState<User | null>(null);
  const [form, setForm] = useState({ name: '', phone: '', email: '' });
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [devices, setDevices] = useState(0);
  const [pushKey, setPushKey] = useState<string | null>(null);
  const [pw, setPw] = useState({ current: '', next: '' });
  const [del, setDel] = useState({ open: false, password: '' });
  const [note, setNote] = useState<{ ok: boolean; text: string; where: string } | null>(null);
  const [saving, setSaving] = useState('');

  const loadPrefs = () => api<{ prefs: Prefs; devices: number; pushKey: string | null }>('/auth/notify-prefs').then(r => { setPrefs(r.prefs); setDevices(r.devices); setPushKey(r.pushKey); });
  useEffect(() => {
    api<User>('/auth/me').then(u => { setUser(u); setForm({ name: u.name, phone: u.phone, email: u.email }); }).catch(() => setLocation('/login'));
    loadPrefs().catch(() => {});
  }, []);

  const run = async (where: string, fn: () => Promise<string>) => {
    setSaving(where); setNote(null);
    try { setNote({ ok: true, text: await fn(), where }); }
    catch (e) { setNote({ ok: false, text: (e as Error).message, where }); }
    finally { setSaving(''); }
  };
  const Note = ({ where }: { where: string }) => note?.where === where ? <p className={`mt-3 text-[13.5px] font-semibold ${note.ok ? 'text-[#0f8f80]' : 'text-destructive'}`}>{note.ok && <Check size={14} className="mr-1 inline" />}{note.text}</p> : null;
  const setPref = async (key: keyof Prefs, value: boolean) => {
    setPrefs(p => p && { ...p, [key]: value });
    try { const r = await api<{ prefs: Prefs }>('/auth/notify-prefs', { method: 'PUT', body: JSON.stringify({ [key]: value }) }); setPrefs(r.prefs); }
    catch { setPrefs(p => p && { ...p, [key]: !value }); }
  };

  return <AppShell><div className="stagger">
    <PageHeader title="Conta" description="Sua foto, seus dados, os avisos e a segurança." />
    <div className="grid items-start gap-6 lg:grid-cols-2"><div>
    <Card className="mb-6"><div className="flex items-center gap-4"><label className="relative grid h-[84px] w-[84px] shrink-0 cursor-pointer place-items-center overflow-hidden rounded-full bg-foreground text-[30px] font-bold text-background">{user?.photoUrl ? <img src={photoSrc(user.photoUrl)} alt="Sua foto" className="h-full w-full object-cover" /> : (user?.name ?? '').slice(0, 1).toUpperCase()}<input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" aria-label="Trocar foto" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) run('photo', async () => { if (!/^image\/(jpeg|png|webp)$/.test(f.type) || f.size > 5 * 1024 * 1024) throw new Error('Use uma foto JPG, PNG ou WebP de até 5 MB.'); const objectPath = await sendPhoto(f); const u = await api<User>('/auth/profile/photo', { method: 'POST', body: JSON.stringify({ objectPath }) }); setUser(u); qc.invalidateQueries(); return 'Foto salva.'; }); }} data-testid="input-account-photo" /></label><div className="min-w-0"><p className="truncate text-[20px] font-bold tracking-[-.02em]">{user?.name}</p><p className="text-[14.5px] text-muted-foreground">{saving === 'photo' ? 'Enviando a foto…' : 'Toque na foto para trocar'}</p></div></div><Note where="photo" /><div className="mt-5"><p className="mb-2 text-[13px] font-semibold text-muted-foreground">Aparência</p><ThemeSwitch /></div></Card>

    <section className="mb-7">
      <h2 className="mb-2 px-1 text-[13px] font-semibold uppercase tracking-[.06em] text-muted-foreground">Notificações</h2>
      <div className="group-ios">
        <PushCard pushKey={pushKey} devices={devices} onChanged={() => loadPrefs().catch(() => {})} />
        {prefs && TOPICS.filter(t => !SO_TRANSPORTE || t.key !== 'routine').map(t => { const Icon = t.icon; return <div key={t.key} className="flex items-center gap-3.5 px-4 py-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[12px] bg-[#e9f8f6] text-[#0f8f80] dark:bg-[#12302d] dark:text-[#4fe0c9]"><Icon size={18} /></span>
          <div className="min-w-0 flex-1"><p className="text-[16px] font-semibold">{t.title}</p><p className="text-[13px] text-muted-foreground">{t.text}</p></div>
          <Switch on={prefs[t.key]} onChange={v => setPref(t.key, v)} testId={`switch-${t.key}`} />
        </div>; })}
        {prefs && <div className="flex items-center gap-3.5 px-4 py-3">
          <div className="min-w-0 flex-1"><p className="text-[16px] font-semibold">Mandar para a tela do celular</p><p className="text-[13px] text-muted-foreground">Desligado, os avisos ficam só dentro do app.</p></div>
          <Switch on={prefs.push} onChange={v => setPref('push', v)} testId="switch-push" />
        </div>}
      </div>
      <p className="mt-2 px-1 text-[12.5px] text-muted-foreground">Cada responsável escolhe os próprios avisos, no próprio celular. Mudanças de segurança da conta sempre avisam.</p>
    </section>

    </div><div>
    <Card className="mb-6"><SectionTitle title="Seus dados" />
      <div className="space-y-3.5">
        <Field label="Nome" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} autoComplete="name" data-testid="input-account-name" />
        <Field label="Celular" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} inputMode="tel" autoComplete="tel" data-testid="input-account-phone" />
        <Field label="E-mail" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} type="email" autoComplete="email" data-testid="input-account-email" />
      </div>
      <Button className="mt-4" disabled={saving === 'profile' || !user} onClick={() => run('profile', async () => { const u = await api<User>('/auth/profile', { method: 'PATCH', body: JSON.stringify(form) }); setUser(u); qc.invalidateQueries(); return 'Dados salvos.'; })} data-testid="button-save-account">{saving === 'profile' ? 'Salvando…' : 'Salvar'}</Button>
      <Note where="profile" />
    </Card>

    <Card className="mb-6"><SectionTitle title="Senha" />
      <div className="space-y-3.5">
        <Field label="Senha atual" type="password" value={pw.current} onChange={e => setPw({ ...pw, current: e.target.value })} autoComplete="current-password" data-testid="input-password-current" />
        <Field label="Nova senha" type="password" value={pw.next} onChange={e => setPw({ ...pw, next: e.target.value })} autoComplete="new-password" placeholder="Ao menos 6 caracteres" data-testid="input-password-next" />
      </div>
      <Button className="mt-4" variant="secondary" disabled={!pw.current || pw.next.length < 6 || saving === 'pw'} onClick={() => run('pw', async () => { await api('/auth/password', { method: 'POST', body: JSON.stringify(pw) }); setPw({ current: '', next: '' }); return 'Senha alterada.'; })} data-testid="button-change-password"><KeyRound size={15} /> Trocar senha</Button>
      <Note where="pw" />
    </Card>

    <div className="group-ios mb-6">
      <button onClick={() => api('/auth/logout', { method: 'POST', body: '{}' }).finally(() => { qc.clear(); setLocation('/login'); })} className="flex w-full items-center gap-3.5 px-4 py-3.5 text-left" data-testid="button-account-logout"><LogOut size={18} className="text-muted-foreground" /><span className="text-[16px] font-semibold">Sair da conta</span></button>
      <button onClick={() => setDel({ open: !del.open, password: '' })} className="flex w-full items-center gap-3.5 px-4 py-3.5 text-left text-destructive" data-testid="button-open-delete"><Trash2 size={18} /><span className="text-[16px] font-semibold">Excluir conta</span></button>
    </div>
    {del.open && <Card className="mb-8 border border-destructive/25">
      <p className="text-[15px] font-semibold">Excluir conta de vez</p>
      <p className="mt-1 text-[13.5px] text-muted-foreground">Se você é o titular, saem junto as crianças, o histórico, os documentos, os acessos e as pessoas da família. Não dá para desfazer.</p>
      <div className="mt-3"><Field label="Confirme com sua senha" type="password" value={del.password} onChange={e => setDel({ ...del, password: e.target.value })} autoComplete="current-password" data-testid="input-delete-password" /></div>
      <Button variant="danger" className="mt-3" disabled={!del.password || saving === 'del'} onClick={() => run('del', async () => { await api('/auth/account', { method: 'DELETE', body: JSON.stringify({ password: del.password }) }); qc.clear(); setLocation('/login'); return 'Conta excluída.'; })} data-testid="button-delete-account"><Trash2 size={15} /> Excluir minha conta</Button>
      <Note where="del" />
    </Card>}
  </div></div>  </div></AppShell>;
}

/** Pulseira da criança: mostra o código e troca se perder (a antiga deixa de valer na hora). */
const BAND_COLORS: { id: string; label: string; hex: string }[] = [
  { id: 'amarelo', label: 'Amarelo', hex: '#f5c518' },
  { id: 'verde', label: 'Verde', hex: '#2fa84f' },
  { id: 'preto', label: 'Preto', hex: '#1c1c1e' },
  { id: 'azul', label: 'Azul', hex: '#1f6fd1' },
  { id: 'vermelho', label: 'Vermelho', hex: '#d93a3a' },
  { id: 'tiffany', label: 'Tiffany', hex: '#5fd3c4' },
];
const BAND_SIZES: { id: string; label: string; hint: string }[] = [
  { id: '180', label: '180 mm', hint: 'pulso fino' },
  { id: '202', label: '202 mm', hint: 'médio' },
  { id: '210', label: '210 mm', hint: 'maior' },
];

export function BandCard({ childId, name }: { childId: number; name: string }) {
  const [code, setCode] = useState<string | null>(null);
  const [color, setColor] = useState<string | null>(null);
  const [size, setSize] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [linking, setLinking] = useState(false);
  const [typed, setTyped] = useState('');
  const [msg, setMsg] = useState('');
  type Band = { code: string; color: string | null; size: string | null };
  const apply = (r: Band) => { setCode(r.code); setColor(r.color); setSize(r.size); };
  useEffect(() => { api<Band>(`/children/${childId}/band`).then(apply).catch(() => {}); }, [childId]);
  const save = async (body: { color?: string; size?: string }) => {
    if (body.color) setColor(body.color); if (body.size) setSize(body.size);
    try { apply(await api<Band>(`/children/${childId}/band`, { method: 'PATCH', body: JSON.stringify(body) })); } catch (e) { setMsg((e as Error).message); }
  };
  const replace = async () => {
    try { apply(await api<Band>(`/children/${childId}/band/replace`, { method: 'POST', body: '{}' })); setConfirming(false); setMsg('Pulseira antiga bloqueada. Peça a nova com este código.'); }
    catch (e) { setMsg((e as Error).message); }
  };
  const link = async (value = typed) => {
    try { apply(await api<Band>(`/children/${childId}/band/link`, { method: 'POST', body: JSON.stringify({ code: value }) })); setLinking(false); setTyped(''); setMsg('Pulseira vinculada. Já pode aproximar.'); }
    catch (e) { setMsg((e as Error).message); }
  };
  const [hasNfc] = useState(nfcSupported);
  const nfc = useNfc(text => { const c = bandCodeFrom(text); if (c) { nfc.stop(); setTyped(c); link(c); } });
  const hex = BAND_COLORS.find(c => c.id === color)?.hex ?? '#5fd3c4';
  return <Card className="mt-6">
    <SectionTitle title="Pulseira NFC" />
    <div className="flex items-center gap-4">
      <span className="relative grid h-14 w-14 shrink-0 place-items-center rounded-full" style={{ background: hex }} data-testid="band-swatch">
        <span className="grid h-9 w-9 place-items-center rounded-full bg-card"><Nfc size={18} className="text-foreground" /></span>
      </span>
      <div className="min-w-0 flex-1"><p className="text-xs font-semibold text-muted-foreground">Pulseira de {name}{size ? ` · ${size} mm` : ''}</p><p className="font-data text-[22px] font-bold tracking-[.18em]" data-testid="text-band-code">{code ?? '········'}</p></div>
    </div>
    <a href={`/criancas/${childId}/cartao`} className="mt-4 flex items-center gap-3 rounded-2xl bg-foreground px-4 py-3.5 text-background" data-testid="link-kid-card"><Wallet size={20} /><span className="flex-1"><b className="block text-[15px]">Cartão no celular</b><small className="text-[12.5px] opacity-80">QR que vale como a pulseira · Apple e Google Carteira</small></span><ChevronRight size={18} /></a>
    <p className="mt-4 text-[13px] font-semibold text-muted-foreground">Cor</p>
    <div className="mt-2 flex flex-wrap gap-2.5" role="radiogroup" aria-label="Cor da pulseira">
      {BAND_COLORS.map(c => <button key={c.id} role="radio" aria-checked={color === c.id} aria-label={c.label} title={c.label} onClick={() => save({ color: c.id })} data-testid={`band-color-${c.id}`}
        className={`h-9 w-9 rounded-full ring-offset-2 ring-offset-card transition ${color === c.id ? 'ring-2 ring-foreground' : 'ring-1 ring-black/10'}`} style={{ background: c.hex }} />)}
    </div>
    <p className="mt-4 text-[13px] font-semibold text-muted-foreground">Tamanho</p>
    <div className="mt-2 grid grid-cols-3 gap-2" role="radiogroup" aria-label="Tamanho da pulseira">
      {BAND_SIZES.map(s => <button key={s.id} role="radio" aria-checked={size === s.id} onClick={() => save({ size: s.id })} data-testid={`band-size-${s.id}`}
        className={`rounded-2xl border px-2 py-2.5 text-center transition ${size === s.id ? 'border-foreground bg-foreground text-background' : 'border-border bg-card'}`}>
        <span className="block text-[14px] font-bold">{s.label}</span><span className={`block text-[11.5px] ${size === s.id ? 'opacity-80' : 'text-muted-foreground'}`}>{s.hint}</span></button>)}
    </div>
    {msg && <p className="mt-3 text-[13.5px] font-semibold text-[#0f8f80]">{msg}</p>}
    {linking ? <div className="mt-4 rounded-2xl bg-muted/60 p-4"><p className="text-[14px] font-semibold">Código que veio na pulseira</p><p className="mt-1 text-[13px] text-muted-foreground">{hasNfc ? 'Encoste o celular na pulseira ou digite o código do cartão da embalagem.' : 'No iPhone, encoste o celular na pulseira e toque no aviso que aparece. Ou digite o código do cartão da embalagem.'} A pulseira atual deixa de valer.</p>
        {hasNfc && <button onClick={nfc.on ? nfc.stop : nfc.start} className={`mt-3 flex w-full items-center justify-center gap-2 rounded-xl px-3 py-3 text-[15px] font-semibold ${nfc.on ? 'bg-[#0f8f80] text-white' : 'bg-foreground text-background'}`} data-testid="button-band-nfc"><Nfc size={18} />{nfc.on ? 'Encoste o celular na pulseira…' : 'Encostar o celular na pulseira'}</button>}
        {nfc.error && <p className="mt-2 text-[13px] font-medium text-destructive">{nfc.error}</p>}
        {hasNfc && <p className="mt-3 text-center text-[12.5px] text-muted-foreground">ou digite o código</p>}
        <input value={typed} onChange={e => setTyped(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8))} placeholder="ABCD1234" inputMode="text" autoCapitalize="characters" className="mt-3 w-full rounded-xl border border-border bg-card px-3 py-2.5 font-data text-[18px] tracking-[.18em]" data-testid="input-band-link" />
        <div className="mt-3 flex gap-2"><Button onClick={() => link()} disabled={typed.length !== 8} data-testid="button-band-link">Vincular</Button><Button variant="ghost" onClick={() => setLinking(false)}>Cancelar</Button></div></div>
      : !confirming && <button onClick={() => { setLinking(true); setMsg(''); }} className="mt-4 flex items-center gap-2 text-[14px] font-semibold" data-testid="button-band-new"><Nfc size={15} /> Chegou a pulseira? Vincular código</button>}
    {!confirming ? !linking && <button onClick={() => { setConfirming(true); setMsg(''); }} className="mt-3 flex items-center gap-2 text-[14px] font-semibold text-destructive" data-testid="button-band-lost"><RefreshCw size={15} /> Perdeu a pulseira? Bloquear e trocar</button>
      : <div className="mt-4 rounded-2xl bg-muted/60 p-4"><p className="text-[14px] font-semibold">Bloquear a pulseira atual?</p><p className="mt-1 text-[13px] text-muted-foreground">O motorista não consegue mais ler a antiga. Um código novo é gerado na hora.</p>
        <div className="mt-3 flex gap-2"><Button variant="danger" onClick={replace} data-testid="button-band-replace">Bloquear e gerar novo</Button><Button variant="ghost" onClick={() => setConfirming(false)}>Cancelar</Button></div></div>}
    <LostModeCard childId={childId} name={name} />
  </Card>;
}
