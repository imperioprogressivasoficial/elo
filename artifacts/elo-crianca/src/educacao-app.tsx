import { useEffect, useState } from 'react';
import { Link } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { LogOut, UserRound } from 'lucide-react';
import { getGetCurrentUserQueryKey, useGetCurrentUser, useLogin, useLogout, useRegister } from '@workspace/api-client-react';
import { pronto } from '@/abertura';
import { cadastraAparelho, esqueceAparelho, ouveApp } from '@/app-loja';
import { religaAvisos, soltaAvisos } from '@/avisos';
import { Button, Field, Logo } from '@/components/elo-ui';
import { Erro, Quadro } from '@/entrar';
import EducacaoPage from '@/educacao';
import { fmtPhone } from '@/ficha';
import { Folha } from '@/folha';
import { origem } from '@/origem';
import { Forgot } from '@/senha';
import { tocar } from '@/som';
import { ThemeSwitch } from '@/tema';
import { Carregando } from '@/casca';

/** ELO Educação é um app à parte: endereço, ícone, entrada e topo próprios. A conta é a mesma do ELO dos pais. */
export function EducacaoApp() {
  const qc = useQueryClient(), sai = useLogout(), [conta, setConta] = useState(false);
  const { data: u, error } = useGetCurrentUser({ query: { queryKey: getGetCurrentUserQueryKey(), retry: false, staleTime: 60_000, refetchInterval: q => ((q.state.error as { status?: number } | null)?.status === 401 ? false : q.state.status === 'error' ? 4000 : false) } });
  const fora = (error as { status?: number } | null)?.status === 401;
  useEffect(() => { document.title = 'ELO Educação'; if (u || fora) pronto(); if (u) try { localStorage.setItem(JA, '1'); } catch { /* sem memória no navegador */ } }, [u, fora]);
  useEffect(() => { if (!u) return; const f = () => void cadastraAparelho(); f(); void religaAvisos().catch(() => undefined); return ouveApp(f); }, [u?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (fora) return <Entrar depois={() => void qc.resetQueries()} />;
  if (!u) return <Carregando aviso={error ? 'Sem internet. Tentando de novo…' : undefined} />;
  return <div className="ea"><header className="topo"><div className="topo-in"><div className="logo-topo"><Logo alfa pequeno label="Educação" href="/educacao" /></div><div className="ml-auto flex items-center gap-2"><ThemeSwitch /><button type="button" className="topo-bt" aria-label="Conta" onClick={() => { tocar('toque'); setConta(true); }} data-testid="ea-conta"><UserRound size={20} /></button></div></div></header>
    <main><EducacaoPage /></main>
    {conta && <Folha titulo={u.name || 'Sua conta'} onClose={() => setConta(false)} test="f-conta"><p className="ed-p">{u.email}</p><p className="ed-p">É a mesma conta do ELO Criança. Senha, privacidade e exclusão ficam nela.</p>
      <Link href="/configuracoes" className="ed-bt2">Abrir minha conta</Link><Link href="/privacidade" className="ed-bt2" style={{ marginTop: 0 }}>Política de privacidade</Link><button type="button" className="fol-b" style={{ marginTop: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }} onClick={() => void esqueceAparelho().then(soltaAvisos).catch(() => undefined).finally(() => sai.mutate(undefined, { onSuccess: () => { window.location.replace('/educacao'); } }))} data-testid="ea-sair"><LogOut size={18} />Sair</button></Folha>}
  </div>;
}

const JA = 'elo.edu.conta', guardou = () => { try { return !!localStorage.getItem(JA); } catch { return false; } };
const MOLDE = { selo: 'Educação', foto: '/edu/turma/grupo.webp', frase: '' }, BT = 'w-full !rounded-[14px] !py-4 !text-[17px]';
function Entrar({ depois }: { depois: () => void }) {
  const [tela, setTela] = useState<'pergunta' | 'entrar' | 'criar' | 'senha'>(() => (guardou() ? 'entrar' : 'pergunta')), [f, setF] = useState({ email: '', password: '', name: '', phone: '' }), [aceito, setAceito] = useState(false), [erro, setErro] = useState(''), entra = useLogin(), cria = useRegister();
  const muda = (t: typeof tela) => { setErro(''); setTela(t); window.scrollTo(0, 0); }, st = (e: unknown) => (e as { status?: number }).status;
  const envia = (e: React.FormEvent) => {
    e.preventDefault(); setErro('');
    if (tela === 'entrar') { entra.mutate({ data: { email: f.email, password: f.password } }, { onSuccess: () => { tocar('abertura'); depois(); }, onError: x => setErro(st(x) === 401 ? 'E-mail ou senha não conferem.' : 'Não deu para entrar agora. Confira a internet e tente de novo.') }); return; }
    if (f.name.trim().length < 2) { setErro('Informe seu nome.'); return; } if (f.phone.replace(/\D/g, '').length < 10) { setErro('Informe o celular com DDD.'); return; } if (f.password.length < 6) { setErro('A senha precisa ter 6 caracteres ou mais.'); return; } if (!aceito) { setErro('Marque que leu os termos para continuar.'); return; }
    cria.mutate({ data: { ...f, name: f.name.trim(), relationship: 'Outro responsável', termsAccepted: true, ...({ origem: origem() } as object) } }, { onSuccess: () => { tocar('sucesso'); depois(); }, onError: x => setErro(st(x) === 409 ? 'Já existe uma conta com esse e-mail. Entre com ela.' : st(x) === 400 ? 'Confira os dados e tente de novo.' : 'Não deu para criar a conta agora. Tente de novo.') });
  };
  if (tela === 'senha') return <Quadro {...MOLDE} titulo="Senha nova" texto="Diga o e-mail da conta para criar outra senha."><div className="mt-7"><Forgot kind="familia" email={f.email} onBack={() => muda('entrar')} /></div></Quadro>;
  if (tela === 'pergunta') return <Quadro {...MOLDE} titulo="Você já usa o ELO?" texto="O ELO Educação faz parte do Grupo ELO. Quem já usa o ELO Criança entra com o mesmo e-mail e a mesma senha, e os filhos já aparecem aqui.">
    <div className="mt-7 grid gap-3"><Button className={BT} onClick={() => muda('entrar')} data-testid="ea-tenho">Já tenho conta</Button><button type="button" className="min-h-[54px] rounded-[14px] text-[17px] font-semibold shadow-[inset_0_0_0_1.5px_hsl(var(--foreground)/.2)]" onClick={() => muda('criar')} data-testid="ea-nao-tenho">Ainda não tenho</button></div></Quadro>;
  const novo = tela === 'criar';
  return <Quadro {...MOLDE} titulo={novo ? 'Crie sua conta' : 'Entre no ELO Educação'} texto={novo ? 'Depois é só dizer quem vai aprender.' : 'Use o mesmo e-mail e a mesma senha do ELO Criança.'}>
    <form className="mt-6 space-y-4" onSubmit={envia} noValidate={novo}>{novo && <><Field label="Seu nome" autoComplete="name" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} placeholder="Nome e sobrenome" data-testid="ea-nome" /><Field label="Celular" type="tel" inputMode="tel" autoComplete="tel" value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} onBlur={() => setF(v => ({ ...v, phone: fmtPhone(v.phone) }))} placeholder="(71) 90000-0000" data-testid="ea-fone" /></>}
      <Field label="E-mail" type="email" autoComplete="email" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} placeholder="voce@exemplo.com" required data-testid="ea-email" /><Field label="Senha" type="password" autoComplete={novo ? 'new-password' : 'current-password'} value={f.password} onChange={e => setF({ ...f, password: e.target.value })} placeholder={novo ? '6 caracteres ou mais' : 'Sua senha'} required data-testid="ea-senha" />
      {novo && <label className="flex items-start gap-3 pt-1 text-[15px] leading-relaxed text-foreground/80"><input type="checkbox" checked={aceito} onChange={e => setAceito(e.target.checked)} className="mt-0.5 h-[21px] w-[21px] shrink-0 accent-[#0f8f80]" data-testid="ea-termos" /><span>Li e aceito os <Link href="/termos" className="font-semibold text-foreground underline underline-offset-4">termos de uso</Link> e a <Link href="/privacidade" className="font-semibold text-foreground underline underline-offset-4">política de privacidade</Link>.</span></label>}
      {erro && <Erro test="ea-erro">{erro}</Erro>}<Button className={BT} type="submit" disabled={entra.isPending || cria.isPending} data-testid="ea-envia">{novo ? 'Criar conta' : 'Entrar'}</Button>{!novo && <button type="button" className="w-full py-1.5 text-[15.5px] font-semibold" onClick={() => muda('senha')}>Esqueci minha senha</button>}</form>
    <p className="mt-7 text-center text-[15.5px] text-foreground/75">{novo ? 'Já tem conta no ELO? ' : 'Ainda não tem conta? '}<button type="button" className="font-semibold text-foreground underline underline-offset-4" onClick={() => muda(novo ? 'entrar' : 'criar')} data-testid="ea-troca">{novo ? 'Entrar' : 'Criar conta'}</button></p></Quadro>;
}
