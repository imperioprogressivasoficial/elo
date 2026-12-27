import { origem } from '@/origem';
import { useEffect, useState } from 'react';
import { Link, useLocation } from 'wouter';
import { Button, Field } from '@/components/elo-ui';
import { Erro, Quadro } from '@/entrar';
import { fmtPhone } from '@/ficha';
import { Forgot } from '@/senha';
import { EscolheVeiculo, type Veiculo } from '@/veiculo';
import { tocar } from '@/som';
import { api, driverKey } from '@/trajeto';

/** Conta do motorista neste celular: qual veículo está aberto e a chave que o servidor entregou no login. */
type Acesso = { code: string; key: string };
export const guardaAcesso = ({ code, key }: Acesso) => { try { localStorage.setItem(`elo.chave.${code}`, key); localStorage.setItem('elo.motorista', code); } catch { /* modo privado */ } };
export const esqueceAcesso = (code: string) => { try { localStorage.removeItem(`elo.chave.${code}`); localStorage.removeItem('elo.motorista'); } catch { /* modo privado */ } };
const aberto = () => { try { const c = localStorage.getItem('elo.motorista')?.toUpperCase(); return c && driverKey(c) ? c : null; } catch { return null; } };
const MOLDE = { selo: 'Motorista', foto: '/inicio/foto-na-van.webp', frase: 'Sua van, organizada.' };
const botao = 'w-full !rounded-[14px] !py-4 !text-[17px]';

/** Código de ganhos e escola que indicou vêm no link da página de vendas e só são usados quando ele liga os ganhos, na Carteira. */
function guardaLink() {
  const q = new URLSearchParams(window.location.search), ganhos = q.get('ganhos') ?? '', escola = q.get('escola') ?? '';
  try { if (/^[A-Z0-9]{6}\.[0-9a-f]{24}$/i.test(ganhos)) localStorage.setItem('elo.ganhos', ganhos); if (/^[A-Z0-9]{6}$/i.test(escola)) localStorage.setItem('elo.escola', escola.toUpperCase()); } catch { /* bloqueado */ }
}

const NADA = { email: '', password: '', name: '', phone: '', plate: '' };
/** Quem abre os termos no meio do cadastro volta e encontra o que já escreveu. */
let rascunho: { f: typeof NADA; tipo: Veiculo; aceito: boolean } | null = null;
export function MotoristaEntrar() {
  const [, go] = useLocation(), [tela, setTela] = useState<'entrar' | 'criar' | 'senha'>(() => (rascunho || new URLSearchParams(window.location.search).has('criar') ? 'criar' : 'entrar'));
  const [f, setF] = useState(rascunho?.f ?? NADA), [tipo, setTipo] = useState<Veiculo>(rascunho?.tipo ?? 'van'), [aceito, setAceito] = useState(rascunho?.aceito ?? false), [erro, setErro] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { guardaLink(); const antes = document.title; document.title = 'ELO Motorista'; const c = aberto(); if (c) go(`/motorista/${c}`, { replace: true }); return () => { document.title = antes; }; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { rascunho = tela === 'criar' && Object.values(f).some(Boolean) ? { f, tipo, aceito } : null; }, [tela, f, tipo, aceito]);
  const troca = (t: typeof tela) => { setErro(''); setTela(t); window.scrollTo(0, 0); };
  const envia = async (e: React.FormEvent) => {
    e.preventDefault(); setErro(''); setBusy(true);
    try {
      const a = await api<Acesso>(tela === 'criar' ? '/motorista/cadastro' : '/motorista/entrar', { method: 'POST', body: JSON.stringify(tela === 'criar' ? { ...f, tipo, terms: aceito, origem: origem() } : { email: f.email, password: f.password }) });
      rascunho = null; guardaAcesso(a); tocar('abertura'); go(`/motorista/${a.code}${tela === 'criar' ? '/identidade' : ''}`, { replace: true });
    } catch (x) { setErro(x instanceof TypeError ? 'Sem internet. Tente de novo quando a conexão voltar.' : (x as Error).message); setBusy(false); }
  };
  const campo = (k: keyof typeof f, label: string, p: Omit<React.ComponentProps<typeof Field>, 'label'>) => <Field label={label} value={f[k]} onChange={e => setF({ ...f, [k]: e.target.value })} data-testid={`mot-${k}`} {...p} />;
  if (tela === 'senha') return <Quadro {...MOLDE} titulo="Senha nova" texto="Diga o e-mail da conta para criar outra senha."><div className="mt-7"><Forgot kind="motorista" email={f.email} onBack={() => troca('entrar')} /></div></Quadro>;
  if (tela === 'criar') return <Quadro {...MOLDE} titulo="Crie sua conta" texto="Seu transporte pronto para receber as famílias."><form className="mt-7 space-y-4" onSubmit={envia} noValidate>
    {campo('name', 'Seu nome', { autoComplete: 'name', placeholder: 'Nome e sobrenome', maxLength: 80 })}{campo('phone', 'Celular', { type: 'tel', inputMode: 'tel', autoComplete: 'tel', placeholder: '(71) 90000-0000', onBlur: () => setF(v => ({ ...v, phone: fmtPhone(v.phone) })) })}<EscolheVeiculo valor={tipo} onMuda={setTipo} />{campo('plate', 'Placa do veículo', { placeholder: 'Pode colocar depois', maxLength: 10, autoCapitalize: 'characters' })}
    {campo('email', 'E-mail', { type: 'email', autoComplete: 'email', placeholder: 'voce@exemplo.com' })}{campo('password', 'Senha', { type: 'password', autoComplete: 'new-password', placeholder: '8 caracteres ou mais' })}
    <label className="flex items-start gap-3 pt-1 text-[15px] leading-relaxed text-foreground/80"><input type="checkbox" checked={aceito} onChange={e => setAceito(e.target.checked)} className="mt-0.5 h-[21px] w-[21px] shrink-0 accent-[#0f8f80]" data-testid="mot-termos" /><span>Li e aceito os <Link href="/termos" className="font-semibold text-foreground underline underline-offset-4">termos de uso</Link> e a <Link href="/privacidade" className="font-semibold text-foreground underline underline-offset-4">política de privacidade</Link>.</span></label>
    {erro && <Erro test="mot-erro">{erro}</Erro>}<Button className={botao} disabled={busy} data-testid="mot-criar">{busy ? 'Criando…' : 'Criar conta'}</Button></form>
    <p className="mt-8 text-center text-[15.5px] text-foreground/75">Já tem conta? <button className="font-semibold text-foreground underline underline-offset-4" onClick={() => troca('entrar')}>Entrar</button></p></Quadro>;
  return <Quadro {...MOLDE} titulo="Entre no seu transporte" texto="Sua rota, seus alunos e seus ganhos."><form className="mt-7 space-y-4" onSubmit={envia}>
    {campo('email', 'E-mail', { type: 'email', autoComplete: 'email', placeholder: 'voce@exemplo.com', required: true })}{campo('password', 'Senha', { type: 'password', autoComplete: 'current-password', placeholder: 'Sua senha', required: true })}
    {erro && <Erro test="mot-erro">{erro}</Erro>}<Button className={botao} disabled={busy} data-testid="mot-entrar">{busy ? 'Entrando…' : 'Entrar'}</Button>
    <button type="button" className="w-full py-1.5 text-[15.5px] font-semibold" onClick={() => troca('senha')} data-testid="mot-esqueci">Esqueci minha senha</button></form>
    <p className="mt-8 text-center text-[15.5px] text-foreground/75">Ainda não tem conta? <button className="font-semibold text-foreground underline underline-offset-4" onClick={() => troca('criar')} data-testid="mot-ir-criar">Criar conta</button></p>
    <p className="mt-4 text-center text-[14.5px] text-foreground/65">Acompanha um filho? <Link href="/login" className="font-semibold underline underline-offset-4">Entre no app da família</Link></p></Quadro>;
}

/** Formulário de e-mail e senha para quem entrou pelo link, e para trocar os dois depois. */
export function AcessoForm({ code, email, onFeito }: { code: string; email: string | null; onFeito: () => void }) {
  const [f, setF] = useState({ email: email ?? '', current: '', password: '' }), [erro, setErro] = useState(''), [busy, setBusy] = useState(false);
  return <form className="space-y-4" onSubmit={async e => {
    e.preventDefault(); setErro(''); setBusy(true);
    try { guardaAcesso(await api<Acesso>(`/driver/${code}/acesso`, { method: 'PUT', body: JSON.stringify(f) })); tocar('sucesso'); onFeito(); } catch (x) { setErro((x as Error).message); setBusy(false); }
  }}>
    <Field label="E-mail" type="email" autoComplete="email" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} placeholder="voce@exemplo.com" required data-testid="acesso-email" />
    {email && <Field label="Senha atual" type="password" autoComplete="current-password" value={f.current} onChange={e => setF({ ...f, current: e.target.value })} required data-testid="acesso-atual" />}
    <Field label={email ? 'Senha nova' : 'Senha'} type="password" autoComplete="new-password" value={f.password} onChange={e => setF({ ...f, password: e.target.value })} placeholder={email ? 'Deixe vazio para manter a atual' : '8 caracteres ou mais'} required={!email} data-testid="acesso-senha" />
    {erro && <Erro test="acesso-erro">{erro}</Erro>}<Button className={botao} disabled={busy} data-testid="acesso-salvar">{busy ? 'Salvando…' : email ? 'Salvar' : 'Criar meu acesso'}</Button></form>;
}

/** Primeira entrada pelo link: pede e-mail e senha antes de abrir o app. */
export function CriaAcesso({ code, nome, onFeito, onDepois }: { code: string; nome: string; onFeito: () => void; onDepois: () => void }) {
  return <Quadro {...MOLDE} titulo={`Olá, ${nome.split(' ')[0]}`} texto="Crie seu e-mail e senha. Com eles você entra em qualquer celular, sem precisar do link."><div className="mt-7" data-testid="cria-acesso"><AcessoForm code={code} email={null} onFeito={onFeito} /><button className="mt-3 w-full py-2.5 text-[15.5px] font-semibold text-foreground/75" onClick={onDepois} data-testid="acesso-depois">Agora não</button></div></Quadro>;
}
