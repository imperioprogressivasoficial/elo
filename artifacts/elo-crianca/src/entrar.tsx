import { useEffect, useState } from 'react';
import { Link, useLocation, useSearch } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { useLogin, useRegister } from '@workspace/api-client-react';
import { pronto } from '@/abertura';
import { Button, Field, Logo } from '@/components/elo-ui';
import { BoasVindas, jaViu } from '@/inicio';
import { Forgot } from '@/senha';
import { tocar } from '@/som';
import { ThemeSwitch } from '@/tema';
import { esquecerViagens } from '@/trajeto';

function Quadro({ titulo, texto, children }: { titulo: string; texto: string; children: React.ReactNode }) {
  useEffect(() => { pronto(); }, []);
  return <div className="grid min-h-[100dvh] bg-background lg:grid-cols-[.9fr_1.1fr]">
    <div className="relative hidden overflow-hidden lg:block"><img src="/inicio/foto-embarque.webp" alt="" className="absolute inset-0 h-full w-full object-cover object-[50%_72%]" /><span aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(200deg,rgba(6,34,38,.3)_0%,rgba(6,34,38,.1)_40%,rgba(6,34,38,.86)_92%)]" /><div className="absolute inset-x-10 bottom-10"><p className="brand-font max-w-[11ch] text-[56px] font-bold leading-[1] tracking-[-.05em] text-white">Saiba onde seu filho está.</p></div></div>
    <div className="flex flex-col px-6 pb-[calc(env(safe-area-inset-bottom)+24px)] pt-[calc(env(safe-area-inset-top)+14px)] md:px-12"><div className="flex items-center justify-between"><Logo alfa /><ThemeSwitch /></div>
      <div className="mx-auto flex w-full max-w-[420px] flex-1 flex-col justify-center py-9"><h1 className="brand-font text-[34px] font-bold leading-[1.08] tracking-[-.045em]">{titulo}</h1><p className="mt-2 text-[16.5px] leading-relaxed text-foreground/75">{texto}</p>{children}</div></div>
  </div>;
}

const AVISO: Record<string, string> = { breve: 'Essa entrada ainda não está ligada. Use seu e-mail e senha.', cancelado: 'Você cancelou a entrada. Tente de novo quando quiser.', erro: 'Não deu para confirmar com o provedor. Tente de novo.', email: 'O provedor não informou um e-mail confirmado. Use seu e-mail e senha.', vincular: 'Já existe uma conta com esse e-mail. Entre com a senha uma vez e a gente liga as duas.' };
function Provedores({ cadastro }: { cadastro?: boolean }) {
  const [liga, setLiga] = useState<{ google: boolean; apple: boolean } | null>(null);
  useEffect(() => { fetch('/api/auth/social').then(r => r.json()).then(setLiga).catch(() => setLiga({ google: false, apple: false })); }, []);
  const botao = (p: 'google' | 'apple', nome: string, marca: React.ReactNode) => liga?.[p] ? <a className="soc" href={`/api/auth/social/${p}/start`} data-testid={`social-${p}`}>{marca}Continuar com {nome}</a> : <button type="button" className="soc falta" disabled data-testid={`social-${p}`}>{marca}Continuar com {nome}{liga && <em>Em breve</em>}</button>;
  return <div className="mt-7"><div className="space-y-2.5">
    {botao('google', 'Google', <svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true"><path fill="#4285F4" d="M21.6 12.23c0-.68-.06-1.33-.17-1.96H12v3.7h5.39a4.6 4.6 0 0 1-2 3.02v2.5h3.23c1.9-1.74 2.98-4.3 2.98-7.26" /><path fill="#34A853" d="M12 22c2.7 0 4.96-.9 6.62-2.43l-3.23-2.5c-.9.6-2.04.95-3.39.95-2.6 0-4.81-1.76-5.6-4.12H3.07v2.59A10 10 0 0 0 12 22" /><path fill="#FBBC05" d="M6.4 13.9a6 6 0 0 1 0-3.8V7.51H3.07a10 10 0 0 0 0 8.98z" /><path fill="#EA4335" d="M12 5.98c1.47 0 2.79.5 3.83 1.5l2.87-2.87A9.97 9.97 0 0 0 3.07 7.51L6.4 10.1C7.19 7.74 9.4 5.98 12 5.98" /></svg>)}
    {botao('apple', 'Apple', <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M16.37 12.6c.03 2.6 2.28 3.46 2.3 3.47-.02.06-.36 1.23-1.19 2.44-.72 1.04-1.46 2.08-2.63 2.1-1.15.02-1.52-.68-2.83-.68-1.32 0-1.73.66-2.82.7-1.13.04-1.99-1.13-2.71-2.17-1.48-2.13-2.6-6.02-1.09-8.65.75-1.3 2.1-2.13 3.56-2.15 1.11-.02 2.16.75 2.83.75.68 0 1.95-.93 3.29-.79.56.02 2.13.23 3.14 1.7-.08.05-1.87 1.1-1.85 3.28M14.2 4.4c.6-.73 1-1.73.89-2.74-.86.03-1.9.57-2.52 1.3-.55.64-1.04 1.67-.91 2.65.96.08 1.94-.49 2.54-1.21" /></svg>)}
  </div>{cadastro && (liga?.google || liga?.apple) && <p className="mt-3 text-center text-[14px] leading-relaxed text-foreground/70">Ao continuar por aqui, você aceita os <Link href="/termos" className="font-semibold underline underline-offset-4">termos</Link> e a <Link href="/privacidade" className="font-semibold underline underline-offset-4">privacidade</Link>.</p>}
    <div className="mt-6 flex items-center gap-3 text-[14.5px] text-foreground/65"><span className="h-px flex-1 bg-foreground/15" />ou com seu e-mail<span className="h-px flex-1 bg-foreground/15" /></div></div>;
}
const Erro = ({ children, test }: { children: React.ReactNode; test: string }) => <p className="rounded-[14px] bg-destructive/10 p-3.5 text-[15px] font-medium text-destructive" role="alert" data-testid={test}>{children}</p>;

export function LoginPage() {
  const login = useLogin(), qc = useQueryClient(), [, go] = useLocation(), busca = new URLSearchParams(useSearch());
  const [f, setF] = useState({ email: '', password: '' }), [erro, setErro] = useState(''), [esqueci, setEsqueci] = useState(false);
  const social = AVISO[busca.get('social') ?? ''] ?? '';
  const [intro, setIntro] = useState(() => !jaViu() && ['', '?volta=%2F'].includes(window.location.search) && window.matchMedia('(max-width: 1023px)').matches);
  const entrar = (e: React.FormEvent) => {
    e.preventDefault(); setErro('');
    login.mutate({ data: f }, { onSuccess: () => { tocar('abertura'); qc.clear(); esquecerViagens(); const v = busca.get('volta'); go(v && v.startsWith('/') && !v.startsWith('//') ? v : '/', { replace: true }); }, onError: e => setErro((e as { status?: number }).status === 401 ? 'E-mail ou senha não conferem.' : 'Não deu para entrar agora. Confira a internet e tente de novo.') });
  };
  // Primeira vez no celular: apresenta o app antes de pedir e-mail e senha.
  if (intro) return <BoasVindas principal={{ texto: 'Criar minha conta', fazer: () => go('/cadastro') }} secundario={{ texto: 'Já tenho conta', fazer: () => setIntro(false) }} />;
  if (esqueci) return <Quadro titulo="Senha nova" texto="Diga o e-mail da conta para criar outra senha."><div className="mt-7"><Forgot kind="familia" email={f.email} onBack={() => setEsqueci(false)} /></div></Quadro>;
  return <Quadro titulo="Entre na sua conta" texto="Acompanhe a van do seu filho no mapa.">
    <Provedores /><form className="mt-5 space-y-4" onSubmit={entrar}>{social && <p className="rounded-[14px] bg-foreground/[.07] p-3.5 text-[15px] font-medium" role="status" data-testid="aviso-social">{social}</p>}<Field label="E-mail" type="email" autoComplete="email" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} placeholder="voce@exemplo.com" required data-testid="input-login-email" /><Field label="Senha" type="password" autoComplete="current-password" value={f.password} onChange={e => setF({ ...f, password: e.target.value })} placeholder="Sua senha" required data-testid="input-login-password" />{erro && <Erro test="status-login-error">{erro}</Erro>}
      <Button className="w-full !rounded-[14px] !py-4 !text-[17px]" disabled={login.isPending} type="submit" data-testid="button-login">{login.isPending ? 'Entrando…' : 'Entrar'}</Button><button type="button" className="w-full py-1.5 text-[15.5px] font-semibold" onClick={() => setEsqueci(true)} data-testid="button-forgot">Esqueci minha senha</button></form>
    <p className="mt-8 text-center text-[15.5px] text-foreground/75">Ainda não tem conta? <Link href="/cadastro" className="font-semibold text-foreground underline underline-offset-4" data-testid="link-register">Criar conta</Link></p></Quadro>;
}

export function CadastroPage() {
  const register = useRegister(), qc = useQueryClient(), [, go] = useLocation();
  const [f, setF] = useState({ name: '', email: '', phone: '', password: '' }), [aceito, setAceito] = useState(false), [erro, setErro] = useState('');
  const criar = (e: React.FormEvent) => {
    e.preventDefault(); setErro('');
    if (f.name.trim().length < 2) { setErro('Informe seu nome.'); return; } if (f.phone.replace(/\D/g, '').length < 10) { setErro('Informe o celular com DDD.'); return; } if (f.password.length < 6) { setErro('A senha precisa ter 6 caracteres ou mais.'); return; } if (!aceito) { setErro('Marque que leu os termos para continuar.'); return; }
    register.mutate({ data: { ...f, name: f.name.trim(), relationship: 'Outro responsável', termsAccepted: true } }, { onSuccess: () => { tocar('sucesso'); qc.clear(); esquecerViagens(); go('/onboarding', { replace: true }); }, onError: e => { const s = (e as { status?: number }).status; setErro(s === 409 ? 'Já existe uma conta com esse e-mail. Entre com ela ou crie outra senha.' : s === 400 ? 'Confira os dados e tente de novo.' : 'Não deu para criar a conta agora. Tente de novo.'); } });
  };
  return <Quadro titulo="Crie sua conta" texto="Leva um minuto. Depois é só cadastrar seu filho."><Provedores cadastro /><form className="mt-5 space-y-4" onSubmit={criar} noValidate><Field label="Seu nome" autoComplete="name" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} placeholder="Nome e sobrenome" required data-testid="input-register-name" /><Field label="Celular" type="tel" inputMode="tel" autoComplete="tel" value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} placeholder="(71) 90000-0000" required data-testid="input-register-phone" /><Field label="E-mail" type="email" autoComplete="email" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} placeholder="voce@exemplo.com" required data-testid="input-register-email" /><Field label="Senha" type="password" autoComplete="new-password" value={f.password} onChange={e => setF({ ...f, password: e.target.value })} placeholder="6 caracteres ou mais" required data-testid="input-register-password" />
    <label className="flex items-start gap-3 pt-1 text-[15px] leading-relaxed text-foreground/80"><input type="checkbox" checked={aceito} onChange={e => setAceito(e.target.checked)} className="mt-0.5 h-[21px] w-[21px] shrink-0 accent-[#0f8f80]" data-testid="input-register-terms" /><span>Li e aceito os <Link href="/termos" className="font-semibold text-foreground underline underline-offset-4" data-testid="link-register-terms">termos de uso</Link> e a <Link href="/privacidade" className="font-semibold text-foreground underline underline-offset-4">política de privacidade</Link>.</span></label>
    {erro && <Erro test="status-register-error">{erro}</Erro>}<Button className="w-full !rounded-[14px] !py-4 !text-[17px]" disabled={register.isPending} type="submit" data-testid="button-register">{register.isPending ? 'Criando…' : 'Criar conta'}</Button></form>
    <p className="mt-8 text-center text-[15.5px] text-foreground/75">Já tem conta? <Link href="/login" className="font-semibold text-foreground underline underline-offset-4" data-testid="link-login">Entrar</Link></p></Quadro>;
}
