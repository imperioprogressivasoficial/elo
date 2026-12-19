import { useEffect, useState } from 'react';
import { useLocation } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { Bell, BellRing, Bus, CircleAlert, FileText, CalendarClock, ScanLine, KeyRound, Trash2, LogOut, Smartphone, RefreshCw, Check } from 'lucide-react';
import { api } from '@/trajeto';
import { Card, SectionTitle, Button, Field, PageHeader } from '@/components/elo-ui';

type Prefs = { van: boolean; band: boolean; missed: boolean; access: boolean; routine: boolean; push: boolean };
type User = { id: number; name: string; email: string; phone: string };

const TOPICS: { key: keyof Prefs; icon: React.ElementType; title: string; text: string }[] = [
  { key: 'van', icon: Bus, title: 'A van saiu e está chegando', text: 'Quando o trajeto começa e uns 5 minutos antes de chegar.' },
  { key: 'band', icon: ScanLine, title: 'Embarque e desembarque', text: 'Cada leitura da pulseira, com o horário.' },
  { key: 'missed', icon: CircleAlert, title: 'Não embarcou', text: 'A van passou pelo ponto e a pulseira não foi lida.' },
  { key: 'access', icon: FileText, title: 'Acessos e documentos', text: 'Escola ou pessoa que abriu o que você liberou.' },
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
function PushCard({ pushKey, devices, onChanged }: { pushKey: string | null; devices: number; onChanged: () => void }) {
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

  return <AppShell><div className="stagger max-w-2xl">
    <PageHeader eyebrow="sua conta" title="Conta e notificações" description="Seus dados, o que você quer receber e a segurança da conta." />

    <section className="mb-7">
      <h2 className="mb-2 px-1 text-[13px] font-semibold uppercase tracking-[.06em] text-muted-foreground">Notificações</h2>
      <div className="group-ios">
        <PushCard pushKey={pushKey} devices={devices} onChanged={() => loadPrefs().catch(() => {})} />
        {prefs && TOPICS.map(t => { const Icon = t.icon; return <div key={t.key} className="flex items-center gap-3.5 px-4 py-3">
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
  </div></AppShell>;
}

/** Pulseira da criança: mostra o código e troca se perder (a antiga deixa de valer na hora). */
export function BandCard({ childId, name }: { childId: number; name: string }) {
  const [code, setCode] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [msg, setMsg] = useState('');
  useEffect(() => { api<{ code: string }>(`/children/${childId}/band`).then(r => setCode(r.code)).catch(() => {}); }, [childId]);
  const replace = async () => {
    try { const r = await api<{ code: string }>(`/children/${childId}/band/replace`, { method: 'POST', body: '{}' }); setCode(r.code); setConfirming(false); setMsg('Pulseira antiga bloqueada. Peça a nova com este código.'); }
    catch (e) { setMsg((e as Error).message); }
  };
  return <Card className="mt-6">
    <SectionTitle title="Pulseira" />
    <div className="flex items-center gap-4">
      <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-[#e9f8f6] text-[#0f8f80] dark:bg-[#12302d] dark:text-[#4fe0c9]"><ScanLine size={24} /></span>
      <div className="min-w-0 flex-1"><p className="text-xs font-semibold text-muted-foreground">Código da pulseira de {name}</p><p className="font-data text-[22px] font-bold tracking-[.18em]" data-testid="text-band-code">{code ?? '········'}</p></div>
    </div>
    {msg && <p className="mt-3 text-[13.5px] font-semibold text-[#0f8f80]">{msg}</p>}
    {!confirming ? <button onClick={() => { setConfirming(true); setMsg(''); }} className="mt-4 inline-flex items-center gap-2 text-[14px] font-semibold text-destructive" data-testid="button-band-lost"><RefreshCw size={15} /> Perdeu a pulseira? Bloquear e trocar</button>
      : <div className="mt-4 rounded-2xl bg-muted/60 p-4"><p className="text-[14px] font-semibold">Bloquear a pulseira atual?</p><p className="mt-1 text-[13px] text-muted-foreground">O motorista não consegue mais bipar a antiga. Um código novo é gerado na hora.</p>
        <div className="mt-3 flex gap-2"><Button variant="danger" onClick={replace} data-testid="button-band-replace">Bloquear e gerar novo</Button><Button variant="ghost" onClick={() => setConfirming(false)}>Cancelar</Button></div></div>}
  </Card>;
}
