import { useEffect, useState } from 'react';
import { Link, useLocation, useSearch } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { origem } from '@/origem';
import { useLogin, useRegister } from '@workspace/api-client-react';
import { pronto } from '@/abertura';
import { Button, Field, Logo } from '@/components/elo-ui';
import { BoasVindas, jaViu } from '@/inicio';
import { fmtPhone } from '@/ficha';
import { Forgot } from '@/senha';
import { tocar } from '@/som';
import { ThemeSwitch } from '@/tema';
import { MarcaApple, MarcaGoogle } from '@/marcas';
import { esquecerViagens } from '@/trajeto';
import { convitePendente, escolaConvidou } from '@/convite-dados';

export function Quadro({ titulo, texto, children, selo, foto = '/inicio/embarque.webp', frase = 'Saiba onde seu filho está.' }: { titulo: string; texto: string; children: React.ReactNode; selo?: string; foto?: string; frase?: string }) {
  useEffect(() => { pronto(); }, []);
  return <div className="grid min-h-[100dvh] bg-background lg:grid-cols-[.9fr_1.1fr]">
    {!frase ? <div className="hidden place-items-center bg-[#FFEEB3] lg:grid"><img src={foto} alt="" className="w-[58%] max-w-[520px]" /></div> : <div className="relative hidden overflow-hidden lg:block"><img src={foto} alt="" className="absolute inset-0 h-full w-full object-cover object-[50%_72%]" /><span aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(200deg,rgba(6,34,38,.3)_0%,rgba(6,34,38,.1)_40%,rgba(6,34,38,.86)_92%)]" /><div className="absolute inset-x-10 bottom-10"><p className="brand-font max-w-[11ch] text-[56px] font-bold leading-[1] tracking-[-.05em] text-white">{frase}</p></div></div>}
    <div className="flex flex-col px-6 pb-[calc(env(safe-area-inset-bottom)+24px)] pt-[calc(env(safe-area-inset-top)+14px)] md:px-12"><div className="flex items-center justify-between"><Logo alfa label={selo} /><ThemeSwitch /></div>
      <div className="mx-auto flex w-full max-w-[420px] flex-1 flex-col justify-center py-9">{!frase && <img src={foto} alt="" width={754} height={680} className="mb-4 h-auto w-[172px] self-center lg:hidden" />}<h1 className="brand-font text-[34px] font-bold leading-[1.08] tracking-[-.045em]">{titulo}</h1><p className="mt-2 text-[16.5px] leading-relaxed text-foreground/75">{texto}</p>{children}</div></div>
  </div>;
}

const AVISO: Record<string, string> = { breve: 'Essa entrada ainda não está ligada. Use seu e-mail e senha.', cancelado: 'Você cancelou a entrada. Tente de novo quando quiser.', erro: 'Não deu para confirmar com o provedor. Tente de novo.', email: 'O provedor não informou um e-mail confirmado. Use seu e-mail e senha.', vincular: 'Já existe uma conta com esse e-mail. Entre com a senha uma vez e a gente liga as duas.' };
function Provedores({ cadastro }: { cadastro?: boolean }) {
  const [liga, setLiga] = useState<{ google: boolean; apple: boolean } | null>(null);
  useEffect(() => { fetch('/api/auth/social').then(r => r.json()).then(setLiga).catch(() => setLiga({ google: false, apple: false })); }, []);
  const botao = (p: 'google' | 'apple', nome: string, marca: React.ReactNode) => liga?.[p] ? <a className="soc" href={`/api/auth/social/${p}/start`} data-testid={`social-${p}`}>{marca}Continuar com {nome}</a> : <button type="button" className="soc falta" disabled data-testid={`social-${p}`}>{marca}Continuar com {nome}{liga && <em>Em breve</em>}</button>;
  return <div className="mt-7"><div className="space-y-2.5">
    {botao('google', 'Google', <MarcaGoogle />)}
    {botao('apple', 'Apple', <MarcaApple />)}
  </div>{cadastro && (liga?.google || liga?.apple) && <p className="mt-3 text-center text-[14px] leading-relaxed text-foreground/70">Ao continuar por aqui, você aceita os <Link href="/termos" className="font-semibold underline underline-offset-4">termos</Link> e a <Link href="/privacidade" className="font-semibold underline underline-offset-4">privacidade</Link>.</p>}
    <div className="mt-6 flex items-center gap-3 text-[14.5px] text-foreground/65"><span className="h-px flex-1 bg-foreground/15" />ou com seu e-mail<span className="h-px flex-1 bg-foreground/15" /></div></div>;
}
export const Erro = ({ children, test }: { children: React.ReactNode; test: string }) => <p className="rounded-[14px] bg-destructive/10 p-3.5 text-[15px] font-medium text-destructive" role="alert" data-testid={test}>{children}</p>;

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
  return <Quadro titulo="Entre na sua conta" texto="Acompanhe o transporte do seu filho no mapa.">
    <Provedores /><form className="mt-5 space-y-4" onSubmit={entrar}>{social && <p className="rounded-[14px] bg-foreground/[.07] p-3.5 text-[15px] font-medium" role="status" data-testid="aviso-social">{social}</p>}<Field label="E-mail" type="email" autoComplete="email" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} placeholder="voce@exemplo.com" required data-testid="input-login-email" /><Field label="Senha" type="password" autoComplete="current-password" value={f.password} onChange={e => setF({ ...f, password: e.target.value })} placeholder="Sua senha" required data-testid="input-login-password" />{erro && <Erro test="status-login-error">{erro}</Erro>}
      <Button className="w-full !rounded-[14px] !py-4 !text-[17px]" disabled={login.isPending} type="submit" data-testid="button-login">{login.isPending ? 'Entrando…' : 'Entrar'}</Button><button type="button" className="w-full py-1.5 text-[15.5px] font-semibold" onClick={() => setEsqueci(true)} data-testid="button-forgot">Esqueci minha senha</button></form>
    <p className="mt-8 text-center text-[15.5px] text-foreground/75">Ainda não tem conta? <Link href="/cadastro" className="font-semibold text-foreground underline underline-offset-4" data-testid="link-register">Criar conta</Link></p><p className="mt-3 text-center text-[14.5px] text-foreground/65">Leva crianças? <Link href="/motorista" className="font-semibold underline underline-offset-4" data-testid="link-motorista">Entre no app do motorista</Link></p></Quadro>;
}

/** Fica só na memória do app aberto: quem abre os termos e volta encontra o que já escreveu. */
let rascunho = { f: { name: '', email: '', phone: '', password: '' }, aceito: false };
export function CadastroPage() {
  const [escolaDoLink] = useState(escolaConvidou), convite = convitePendente(), register = useRegister(), qc = useQueryClient(), [, go] = useLocation();
  const [f, setF] = useState(rascunho.f), [aceito, setAceito] = useState(rascunho.aceito), [erro, setErro] = useState('');
  useEffect(() => { rascunho = { f, aceito }; }, [f, aceito]);
  const criar = (e: React.FormEvent) => {
    e.preventDefault(); setErro('');
    if (f.name.trim().length < 2) { setErro('Informe seu nome.'); return; } if (f.phone.replace(/\D/g, '').length < 10) { setErro('Informe o celular com DDD.'); return; } if (f.password.length < 6) { setErro('A senha precisa ter 6 caracteres ou mais.'); return; } if (!aceito) { setErro('Marque que leu os termos para continuar.'); return; }
    register.mutate({ data: { ...f, name: f.name.trim(), relationship: 'Outro responsável', termsAccepted: true, ...({ origem: origem(), convite: convite?.code ?? escolaDoLink } as object) } }, { onSuccess: () => { rascunho = { f: { name: '', email: '', phone: '', password: '' }, aceito: false }; tocar('sucesso'); qc.clear(); esquecerViagens(); go('/onboarding', { replace: true }); }, onError: e => { const s = (e as { status?: number }).status; setErro(s === 409 ? 'Já existe uma conta com esse e-mail. Entre com ela ou crie outra senha.' : s === 400 ? 'Confira os dados e tente de novo.' : 'Não deu para criar a conta agora. Tente de novo.'); } });
  };
  return <Quadro titulo="Crie sua conta" texto={convite?.segue ? `Leva um minuto. ${convite.motorista} já fica conectado ao seu filho.` : 'Leva um minuto. Depois é só cadastrar seu filho.'}><Provedores cadastro /><form className="mt-5 space-y-4" onSubmit={criar} noValidate><Field label="Seu nome" autoComplete="name" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} placeholder="Nome e sobrenome" required data-testid="input-register-name" /><Field label="Celular" type="tel" inputMode="tel" autoComplete="tel" value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} onBlur={() => setF(v => ({ ...v, phone: fmtPhone(v.phone) }))} placeholder="(71) 90000-0000" required data-testid="input-register-phone" /><Field label="E-mail" type="email" autoComplete="email" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} placeholder="voce@exemplo.com" required data-testid="input-register-email" /><Field label="Senha" type="password" autoComplete="new-password" value={f.password} onChange={e => setF({ ...f, password: e.target.value })} placeholder="6 caracteres ou mais" required data-testid="input-register-password" />
    <label className="flex items-start gap-3 pt-1 text-[15px] leading-relaxed text-foreground/80"><input type="checkbox" checked={aceito} onChange={e => setAceito(e.target.checked)} className="mt-0.5 h-[21px] w-[21px] shrink-0 accent-[#0f8f80]" data-testid="input-register-terms" /><span>Li e aceito os <Link href="/termos" className="font-semibold text-foreground underline underline-offset-4" data-testid="link-register-terms">termos de uso</Link> e a <Link href="/privacidade" className="font-semibold text-foreground underline underline-offset-4">política de privacidade</Link>.</span></label>
    {erro && <Erro test="status-register-error">{erro}</Erro>}<Button className="w-full !rounded-[14px] !py-4 !text-[17px]" disabled={register.isPending} type="submit" data-testid="button-register">{register.isPending ? 'Criando…' : 'Criar conta'}</Button></form>
    <p className="mt-8 text-center text-[15.5px] text-foreground/75">Já tem conta? <Link href="/login" className="font-semibold text-foreground underline underline-offset-4" data-testid="link-login">Entrar</Link></p></Quadro>;
}
