import { useState } from 'react';
import { Link } from 'wouter';
import { Button, Field, Logo } from '@/components/elo-ui';
import { api } from '@/trajeto';

/** "Esqueci minha senha", usado no login da família e no painel. */
export function Forgot({ kind, email: initial = '', onBack }: { kind: 'familia' | 'painel' | 'motorista'; email?: string; onBack: () => void }) {
  const [email, setEmail] = useState(initial); const [sent, setSent] = useState<null | boolean>(null); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  if (sent !== null) return <div data-testid="forgot-sent"><p className="text-[17px] font-bold">Pedido recebido</p><p className="mt-1.5 text-[15.5px] leading-relaxed text-muted-foreground">{sent ? 'Se este e-mail tiver conta, o link para criar outra senha chega em instantes. Veja também o spam.' : 'Se este e-mail tiver conta, a equipe do ELO manda o link pelo WhatsApp do cadastro.'}</p><Button className="mt-5" type="button" onClick={onBack}>Voltar para entrar</Button></div>;
  return <form className="space-y-4" onSubmit={async e => { e.preventDefault(); setBusy(true); setError(''); try { setSent((await api<{ byEmail: boolean }>('/auth/esqueci', { method: 'POST', body: JSON.stringify({ kind, email }) })).byEmail); } catch (err) { setError((err as Error).message); } finally { setBusy(false); } }}>
    <Field label="E-mail da conta" type="email" value={email} onChange={e => setEmail(e.target.value)} required autoComplete="username" data-testid="forgot-email" />
    {error && <p className="text-[15px] font-semibold text-destructive" role="alert">{error}</p>}
    <Button className="w-full !py-3.5" disabled={busy} data-testid="forgot-send">{busy ? 'Enviando…' : 'Pedir nova senha'}</Button><button type="button" className="w-full py-2 text-[15px] font-semibold underline" onClick={onBack}>Voltar</button></form>;
}

export function NovaSenhaPage() {
  const [token] = useState(() => new URLSearchParams(window.location.search).get('t') ?? '');
  const [a, setA] = useState(''); const [b, setB] = useState(''); const [error, setError] = useState(''); const [done, setDone] = useState(''); const [busy, setBusy] = useState(false);
  return <div className="grid min-h-[100dvh] place-items-center bg-background px-6 py-10"><div className="w-full max-w-[400px]"><Logo href="/login" />
    {done ? <><h1 className="mt-8 text-[30px] font-bold tracking-[-.03em]">Senha trocada</h1><p className="mt-2 text-[16px] text-muted-foreground">Entre com a senha nova. As outras telas abertas foram desconectadas.</p><Link href={done === 'painel' ? '/painel' : done === 'motorista' ? '/motorista' : '/login'} className="mt-6 inline-flex rounded-xl bg-primary px-5 py-3.5 font-semibold text-primary-foreground" data-testid="reset-done">Entrar</Link></>
      : <><h1 className="mt-8 text-[30px] font-bold tracking-[-.03em]">Crie uma senha nova</h1><form className="mt-6 space-y-4" onSubmit={async e => { e.preventDefault(); setError(''); if (a !== b) { setError('As duas senhas estão diferentes.'); return; } setBusy(true); try { setDone((await api<{ kind: string }>('/auth/nova-senha', { method: 'POST', body: JSON.stringify({ token, password: a }) })).kind); } catch (err) { setError((err as Error).message); } finally { setBusy(false); } }}>
        <Field label="Senha nova" type="password" minLength={8} required autoComplete="new-password" placeholder="Pelo menos 8 caracteres" value={a} onChange={e => setA(e.target.value)} data-testid="reset-a" /><Field label="Repita a senha" type="password" minLength={8} required autoComplete="new-password" value={b} onChange={e => setB(e.target.value)} data-testid="reset-b" />
        {error && <p className="text-[15px] font-semibold text-destructive" role="alert">{error}</p>}<Button className="w-full !py-3.5" disabled={busy} data-testid="reset-save">{busy ? 'Salvando…' : 'Salvar senha'}</Button></form></>}
  </div></div>;
}
