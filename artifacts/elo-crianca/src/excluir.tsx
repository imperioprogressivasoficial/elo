import { useState } from 'react';
import { Link } from 'wouter';
import { Check, Trash2 } from 'lucide-react';
import { Button, Field, Logo } from '@/components/elo-ui';

const post = async (url: string, method: string, body: unknown) => {
  const r = await fetch(`/api${url}`, { method, credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) throw Object.assign(new Error(((await r.json().catch(() => ({}))) as { error?: string }).error || 'Não deu certo agora. Tente de novo.'), { status: r.status });
};
const Lista = ({ titulo, itens }: { titulo: string; itens: string[] }) => <section className="mt-9"><h2 className="text-[21px] font-bold tracking-[-.025em]">{titulo}</h2><ul className="mt-3 grid gap-2 text-[16px] leading-relaxed text-foreground/80">{itens.map(i => <li key={i} className="flex gap-3"><span className="mt-[10px] h-1.5 w-1.5 shrink-0 rounded-full bg-[#12a392]" />{i}</li>)}</ul></section>;

/** Página pública de exclusão de conta. As lojas de aplicativo pedem um endereço que funcione sem instalar o app. */
export function ExcluirContaPage() {
  const [f, setF] = useState({ email: '', password: '' });
  const [sure, setSure] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(''), [gone, setGone] = useState(false);
  const send = async (e: React.FormEvent) => {
    e.preventDefault(); setError(''); setBusy(true);
    try {
      await post('/auth/login', 'POST', f).catch(() => { throw new Error('E-mail ou senha não conferem.'); });
      await post('/auth/account', 'DELETE', { password: f.password }); setGone(true);
    } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  };
  return <div className="min-h-[100dvh] bg-background"><header className="mx-auto flex max-w-[680px] items-center justify-between px-5 pt-[calc(env(safe-area-inset-top)+22px)]"><Logo /><Link href="/login" className="text-[15px] font-semibold">Entrar</Link></header>
    <main className="mx-auto max-w-[680px] px-5 pb-20 pt-10">
      <h1 className="text-[36px] font-bold leading-[1.05] tracking-[-.04em] [text-wrap:balance] md:text-[46px]">Excluir a conta do ELO</h1>
      <p className="mt-3 text-[17px] leading-relaxed text-foreground/80">A conta do ELO Criança e do ELO Educação é a mesma. Você pode apagar por aqui ou no app, em Conta › Excluir conta. A exclusão é feita na hora e não dá para desfazer.</p>
      {gone ? <div className="mt-8 rounded-[24px] bg-[#e3f6f3] p-6 text-[#0b3a35]" role="status" data-testid="excluir-ok"><Check size={28} /><p className="mt-3 text-[20px] font-bold tracking-[-.02em]">Conta excluída.</p><p className="mt-1 text-[16px]">Seus dados saíram do ELO Criança e do ELO Educação.</p></div>
        : <form onSubmit={send} className="mt-8 space-y-4 rounded-[24px] bg-card p-5 shadow-[0_1px_2px_rgba(11,31,30,.04),0_22px_44px_-32px_rgba(11,31,30,.5)] md:p-7">
          <Field label="E-mail da conta" type="email" autoComplete="email" required value={f.email} onChange={e => setF({ ...f, email: e.target.value })} data-testid="excluir-email" />
          <Field label="Senha" type="password" autoComplete="current-password" required value={f.password} onChange={e => setF({ ...f, password: e.target.value })} data-testid="excluir-senha" />
          <label className="flex items-start gap-3 text-[15.5px] leading-snug"><input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-[#0f8f80]" checked={sure} onChange={e => setSure(e.target.checked)} data-testid="excluir-certeza" />Entendo que a conta e os dados serão apagados de vez.</label>
          {error && <p className="rounded-xl bg-destructive/10 p-3 text-[15px] text-destructive" role="alert" data-testid="excluir-erro">{error}</p>}
          <Button variant="danger" type="submit" className="w-full py-3.5 text-[16px]" disabled={!sure || busy || !f.email || !f.password} data-testid="excluir-enviar"><Trash2 size={17} />{busy ? 'Excluindo…' : 'Excluir minha conta'}</Button>
          <p className="text-[14.5px] text-muted-foreground">Não lembra a senha? Crie outra em <Link href="/login" className="font-semibold underline">Entrar › Esqueci minha senha</Link>.</p>
        </form>}
      <Lista titulo="O que é apagado" itens={['Nome, e-mail, celular, foto e senha da conta', 'Perfis, fotos e documentos das crianças, com o histórico de embarques e a localização dos trajetos ligados a elas', 'No ELO Educação: regras, aparelhos ligados, tempo de uso, aulas e acertos', 'Avisos, links de acesso e as contas das pessoas que o titular convidou', 'Quem foi convidado e não é o titular apaga só a própria conta']} />
      <Lista titulo="O que continua guardado" itens={['Pedidos já feitos: nome, contato e endereço de entrega informados na compra, e o registro do pagamento', 'Os registros do transporte que pertencem ao motorista']} />
      <p className="mt-9 text-[15px] text-muted-foreground">Excluir a conta não cancela sozinho uma assinatura ativa. Cancele antes pelo e-mail de compra. Veja também a <Link href="/privacidade" className="font-semibold underline">política de privacidade</Link>.</p>
    </main></div>;
}
