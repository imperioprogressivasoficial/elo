import { useEffect, useState } from 'react';
import { call, CopyButton, Empty, Head } from '@/painel-ui';

type Ask = { id: number; kind: 'familia' | 'painel'; name: string; email: string; phone: string; createdAt: string; sentBy: string | null };
type Mail = { host: string; port: number; user: string; from: string; hasPass: boolean } | null;
const when = (iso: string) => new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'America/Bahia' }).format(new Date(iso));

/** E-mail do sistema e pedidos de senha nova. Enquanto não há e-mail, o link vai pelo WhatsApp. */
export function AjustesTab({ headers }: { headers: Record<string, string> }) {
  const [asks, setAsks] = useState<Ask[] | null>(null); const [mail, setMail] = useState<Mail>(null); const [links, setLinks] = useState<Record<number, string>>({});
  const [f, setF] = useState({ host: 'smtp.hostinger.com', port: '465', user: '', pass: '', from: '' }); const [msg, setMsg] = useState(''); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const load = () => Promise.all([call<{ items: Ask[] }>('/admin/senhas', { headers }), call<Mail>('/admin/email', { headers })]).then(([a, m]) => { setAsks(a.items); setMail(m); if (m) setF({ host: m.host, port: String(m.port), user: m.user, pass: '', from: m.from }); }).catch(e => setError((e as Error).message));
  useEffect(() => { load(); }, []);
  if (!asks) return error ? <p className="pn-err">{error}</p> : <div className="skeleton h-72 rounded-[22px]" />;
  const link = async (a: Ask) => { setError(''); try { const r = await call<{ url: string }>(`/admin/senhas/${a.id}/link`, { method: 'POST', headers }); setLinks({ ...links, [a.id]: r.url }); } catch (e) { setError((e as Error).message); } };
  const drop = async (a: Ask) => { if (!confirm(`Apagar o pedido de ${a.name}?`)) return; try { await call(`/admin/senhas/${a.id}`, { method: 'DELETE', headers }); load(); } catch (e) { setError((e as Error).message); } };
  const save = async (e: React.FormEvent) => { e.preventDefault(); setBusy(true); setMsg(''); setError(''); try { setMail(await call<Mail>('/admin/email', { method: 'PUT', headers, body: JSON.stringify({ ...f, port: Number(f.port) }) })); setF({ ...f, pass: '' }); setMsg('E-mail ligado. O teste chegou na própria caixa.'); } catch (err) { setError((err as Error).message); } setBusy(false); };
  const off = async () => { if (!confirm('Desligar o envio de e-mail?')) return; await call('/admin/email', { method: 'PUT', headers, body: JSON.stringify({ clear: true }) }); setMail(null); setMsg('E-mail desligado.'); };
  const field = (k: keyof typeof f, label: string, type = 'text') => <label><span className="mb-1.5 block text-[13.5px] font-semibold">{label}</span><input className="pn-in w-full" type={type} autoComplete="off" value={f[k]} placeholder={k === 'pass' && mail ? 'Mantém a atual' : ''} onChange={e => setF({ ...f, [k]: e.target.value })} data-testid={`mail-${k}`} /></label>;
  return <><Head title="Ajustes" text={mail ? 'E-mail ligado: senha e renovação saem sozinhas.' : 'Sem e-mail ligado, mande o link de senha pelo WhatsApp.'} />{error && <p className="pn-err mb-3" role="alert">{error}</p>}{msg && <p className="mb-3 text-[14.5px] font-semibold text-primary" role="status">{msg}</p>}
    <div className="pn-grid items-start"><Infra headers={headers} /><section className="pn-list w7"><h2 className="px-4 pb-1 pt-4 text-[19px] font-bold tracking-tight">Pedidos de senha nova</h2>{asks.map(a => { const url = links[a.id], tel = a.phone.replace(/\D/g, ''); return <div key={a.id} className="pn-row flex-wrap"><span className="tx"><b>{a.name}</b><small>{[a.kind === 'familia' ? 'Família' : 'Escola ou empresa', a.email, when(a.createdAt), a.sentBy === 'email' ? 'enviado por e-mail' : ''].filter(Boolean).join(' · ')}</small></span>{url ? <>{tel && <a className="pn-btn !px-3.5 !py-2 !text-[14px]" target="_blank" rel="noreferrer" href={`https://wa.me/${tel.length <= 11 ? '55' : ''}${tel}?text=${encodeURIComponent(`Oi, ${a.name.split(' ')[0]}. Aqui está o link para criar sua senha nova no ELO, vale por 24 horas: ${url}`)}`}>WhatsApp</a>}<CopyButton text={url} label="Copiar link" className="pn-btn alt !px-3.5 !py-2 !text-[14px]" /></> : <><button className="pn-btn !px-3.5 !py-2 !text-[14px]" onClick={() => link(a)} data-testid={`ask-link-${a.id}`}>Gerar link</button><button className="pn-btn alt !px-3.5 !py-2 !text-[14px]" onClick={() => drop(a)}>Apagar</button></>}</div>; })}{!asks.length && <Empty title="Nenhum pedido" text="Quem tocar em “Esqueci minha senha” aparece aqui." />}</section>
      <form className="pn-card w5 grid gap-3" onSubmit={save}><h2>E-mail do sistema</h2><p className="text-[14.5px] text-muted-foreground">Use a caixa do seu domínio. Antes de salvar, o ELO manda um teste.</p>{field('host', 'Servidor de saída (SMTP)')}{field('port', 'Porta')}{field('user', 'E-mail')}{field('pass', 'Senha da caixa', 'password')}{field('from', 'Remetente (se for diferente)')}<div className="flex flex-wrap gap-2"><button className="pn-btn" disabled={busy} data-testid="mail-save">{busy ? 'Testando…' : 'Testar e salvar'}</button>{mail && <button type="button" className="pn-btn alt" onClick={off}>Desligar</button>}</div></form><Provedores headers={headers} /><Transito headers={headers} /><ChavesLojas headers={headers} /></div></>;
}

type Social = { google: string; apple: string; volta: { google: string; apple: string } };
/** Entrar com Google e com Apple: basta colar o código de cada um. O endereço de retorno vai no painel deles. */
function Provedores({ headers }: { headers: Record<string, string> }) {
  const [s, setS] = useState<Social | null>(null), [f, setF] = useState({ google: '', apple: '' }), [msg, setMsg] = useState(''), [erro, setErro] = useState('');
  const usar = (r: Social) => { setS(r); setF({ google: r.google ?? '', apple: r.apple ?? '' }); };
  useEffect(() => { call<Social>('/admin/social', { headers }).then(usar).catch(e => setErro((e as Error).message)); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const salvar = async (e: React.FormEvent) => { e.preventDefault(); setMsg(''); setErro(''); try { usar(await call<Social>('/admin/social', { method: 'PUT', headers, body: JSON.stringify(f) })); setMsg('Salvo. Os botões ligados já funcionam no app.'); } catch (err) { setErro((err as Error).message); } };
  const campo = (k: 'google' | 'apple', nome: string, ex: string) => <div className="grid gap-2"><label><span className="mb-1.5 block text-[13.5px] font-semibold">{nome}</span><input className="pn-in w-full" autoComplete="off" value={f[k]} placeholder={ex} onChange={e => setF({ ...f, [k]: e.target.value.trim() })} data-testid={`social-id-${k}`} /></label>{s && <p className="flex flex-wrap items-center gap-2 text-[13.5px] text-muted-foreground"><span className="min-w-0 break-all">Endereço de retorno: {s.volta[k]}</span><CopyButton text={s.volta[k]} label="Copiar" className="pn-btn alt !px-3 !py-1.5 !text-[13.5px]" /></p>}</div>;
  return <form className="pn-card w5 grid gap-4" onSubmit={salvar}><h2>Entrar com Google e Apple</h2>{campo('google', 'Google: ID do cliente OAuth', '000-abc.apps.googleusercontent.com')}{campo('apple', 'Apple: Services ID', 'com.exemplo.elo.web')}{erro && <p className="pn-err" role="alert">{erro}</p>}{msg && <p className="text-[14.5px] font-semibold text-primary" role="status">{msg}</p>}<div><button className="pn-btn" data-testid="social-salvar">Salvar</button></div></form>;
}

type Tr = { ligado: boolean; usado: number; limite: number };
/** Trânsito ao vivo (TomTom): a chave é colada aqui, testada na hora e nunca volta para a tela. */
function Transito({ headers }: { headers: Record<string, string> }) {
  const [t, setT] = useState<Tr | null>(null), [chave, setChave] = useState(''), [msg, setMsg] = useState(''), [erro, setErro] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { call<Tr>('/admin/trafego', { headers }).then(setT).catch(e => setErro((e as Error).message)); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const manda = async (body: object, ok: string) => { setBusy(true); setMsg(''); setErro(''); try { setT(await call<Tr>('/admin/trafego', { method: 'PUT', headers, body: JSON.stringify(body) })); setChave(''); setMsg(ok); } catch (e) { setErro((e as Error).message); } setBusy(false); };
  return <form className="pn-card w5 grid gap-3" onSubmit={e => { e.preventDefault(); void manda({ chave }, 'Trânsito ligado. O engarrafamento já aparece em rosa.'); }}><h2>Trânsito ao vivo</h2><p className="text-[14.5px] text-muted-foreground">{t?.ligado ? `Ligado. ${t.usado.toLocaleString('pt-BR')} de ${t.limite.toLocaleString('pt-BR')} consultas neste mês. Ao chegar no limite, o app volta ao tempo sem trânsito.` : 'Crie uma conta grátis em developer.tomtom.com, copie a chave (API key) e cole aqui.'}</p>
    <label><span className="mb-1.5 block text-[13.5px] font-semibold">Chave da TomTom</span><input className="pn-in w-full" type="password" autoComplete="off" value={chave} placeholder={t?.ligado ? 'Mantém a atual' : ''} onChange={e => setChave(e.target.value.trim())} data-testid="trafego-chave" /></label>
    {erro && <p className="pn-err" role="alert">{erro}</p>}{msg && <p className="text-[14.5px] font-semibold text-primary" role="status">{msg}</p>}<div className="flex flex-wrap gap-2"><button className="pn-btn" disabled={busy || !chave} data-testid="trafego-salvar">{busy ? 'Testando…' : 'Testar e ligar'}</button>{t?.ligado && <button type="button" className="pn-btn alt" onClick={() => confirm('Desligar o trânsito ao vivo?') && void manda({ clear: true }, 'Trânsito desligado.')}>Desligar</button>}</div></form>;
}

type Assina = Partial<Record<'pais' | 'motorista' | 'escola' | 'educacao', string[]>>;
type Lojas = { apple: boolean; google: boolean; assinatura?: Assina };
const QUATRO = [['pais', 'ELO Criança'], ['motorista', 'ELO Motorista'], ['escola', 'ELO Escola'], ['educacao', 'ELO Educação']] as const;
/** Prova para o Android que o app e o site são do mesmo dono. Sem o código, o app abre com a barra de endereço. */
function Assinaturas({ ja, busy, guarda }: { ja: Assina; busy: boolean; guarda: (v: Record<string, string>) => void }) {
  const [v, setV] = useState<Record<string, string>>(() => Object.fromEntries(QUATRO.map(([k]) => [k, (ja[k] ?? []).join(', ')])));
  return <form className="grid gap-3" onSubmit={e => { e.preventDefault(); guarda(v); }}><div><h3 className="text-[16px] font-semibold">Tela cheia no Android</h3><p className="mt-1 text-[14.5px] text-muted-foreground">Depois do primeiro envio de cada app, copie o SHA-256 em Play Console, Integridade do app, Assinatura de apps.</p></div>
    <div className="grid gap-3 lg:grid-cols-2">{QUATRO.map(([k, nome]) => <label key={k}><span className="mb-1.5 block text-[13.5px] font-semibold">{nome}</span><input className="pn-in w-full" autoComplete="off" spellCheck={false} placeholder="AA:BB:CC..." value={v[k]} onChange={e => setV({ ...v, [k]: e.target.value })} data-testid={`lojas-sha-${k}`} /></label>)}</div>
    <div><button className="pn-btn" disabled={busy} data-testid="lojas-assinatura">Guardar</button></div></form>;
}
/** Chaves das contas de desenvolvedor: ligam o cartão da viagem na tela bloqueada dos apps das lojas. */
function ChavesLojas({ headers }: { headers: Record<string, string> }) {
  const [t, setT] = useState<Lojas | null>(null), [f, setF] = useState({ chave: '', id: '', time: '', conta: '' }), [msg, setMsg] = useState(''), [erro, setErro] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { call<Lojas>('/admin/lojas', { headers }).then(setT).catch(e => setErro((e as Error).message)); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const manda = async (qual: 'apple' | 'google' | 'assinatura', body: object, ok: string) => { setBusy(true); setMsg(''); setErro(''); try { setT(await call<Lojas>(`/admin/lojas/${qual}`, { method: 'PUT', headers, body: JSON.stringify(body) })); setF({ chave: '', id: '', time: '', conta: '' }); setMsg(ok); } catch (e) { setErro((e as Error).message); } setBusy(false); };
  const arquivo = (k: 'chave' | 'conta', label: string, aceita: string) => <label><span className="mb-1.5 block text-[13.5px] font-semibold">{label}</span><input type="file" accept={aceita} className="pn-in w-full" onChange={async e => { const a = e.target.files?.[0]; if (a && a.size < 20_000) { const v = await a.text(); setF(x => ({ ...x, [k]: v })); } }} data-testid={`lojas-${k}`} /></label>;
  const campo = (k: 'id' | 'time', label: string) => <label className="flex-1"><span className="mb-1.5 block text-[13.5px] font-semibold">{label}</span><input className="pn-in w-full" maxLength={10} autoCapitalize="characters" value={f[k]} onChange={e => setF({ ...f, [k]: e.target.value.trim().toUpperCase() })} data-testid={`lojas-${k}`} /></label>;
  const situacao = (on?: boolean) => <span className={`text-[14px] font-semibold ${on ? 'text-primary' : 'text-muted-foreground'}`}>{on ? 'Ligado' : 'Falta a chave'}</span>;
  return <section className="pn-card w12 grid gap-5" data-testid="chaves-lojas"><div><h2>Apps das lojas</h2><p className="mt-1 text-[14.5px] text-muted-foreground">Com as chaves das contas de desenvolvedor, o cartão da viagem anda na tela bloqueada do iPhone e do Android.</p></div>
    <div className="grid gap-6 lg:grid-cols-2">
      <form className="grid content-start gap-3" onSubmit={e => { e.preventDefault(); void manda('apple', { chave: f.chave, id: f.id, time: f.time }, 'Chave da Apple guardada.'); }}><h3 className="flex items-center justify-between text-[16px] font-semibold">iPhone {t && situacao(t.apple)}</h3>
        {arquivo('chave', 'Arquivo .p8 (Apple Developer, Keys, APNs)', '.p8')}<div className="flex gap-3">{campo('id', 'Key ID')}{campo('time', 'Team ID')}</div>
        <div className="flex gap-2"><button className="pn-btn" disabled={busy || !f.chave || !f.id || !f.time} data-testid="lojas-apple">Guardar</button>{t?.apple && <button type="button" className="pn-btn alt" onClick={() => confirm('Desligar o cartão nos iPhones?') && void manda('apple', { clear: true }, 'Chave da Apple apagada.')}>Desligar</button>}</div></form>
      <form className="grid content-start gap-3" onSubmit={e => { e.preventDefault(); void manda('google', { conta: f.conta }, 'Conta do Google guardada.'); }}><h3 className="flex items-center justify-between text-[16px] font-semibold">Android {t && situacao(t.google)}</h3>
        {arquivo('conta', 'Arquivo .json (Firebase, Contas de serviço)', '.json')}
        <div className="flex gap-2"><button className="pn-btn" disabled={busy || !f.conta} data-testid="lojas-google">Guardar</button>{t?.google && <button type="button" className="pn-btn alt" onClick={() => confirm('Desligar o cartão nos Androids?') && void manda('google', { clear: true }, 'Conta do Google apagada.')}>Desligar</button>}</div></form></div>
    {t && <Assinaturas ja={t.assinatura ?? {}} busy={busy} guarda={v => void manda('assinatura', v, 'Códigos guardados. Os apps do Android abrem em tela cheia em alguns minutos.')} />}
    {erro && <p className="pn-err" role="alert">{erro}</p>}{msg && <p className="text-[14.5px] font-semibold text-primary" role="status">{msg}</p>}</section>;
}

type Infra = { status: 'ok' | 'alerta' | 'grave'; itens: { nome: string; ok: boolean; texto: string }[]; copias: { dia: string; bytes: number }[]; ligadoHa: number };
/** O que o n8n vigia de fora, visto daqui de dentro. */
function Infra({ headers }: { headers: Record<string, string> }) {
  const [d, setD] = useState<Infra | null>(null);
  useEffect(() => { const f = () => call<Infra>('/infra/painel', { headers }).then(setD).catch(() => undefined); void f(); const t = window.setInterval(f, 30_000); return () => window.clearInterval(t); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!d) return <div className="skeleton h-40 w12 rounded-[22px]" />;
  const ruins = d.itens.filter(i => !i.ok).length, tam = (b: number) => (b > 1_048_576 ? `${(b / 1_048_576).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
  return <section className="pn-card w12" data-testid="infra" data-status={d.status}><h2>{ruins ? `${ruins} ${ruins === 1 ? 'ponto pede' : 'pontos pedem'} atenção` : 'Tudo funcionando'}</h2>
    <dl className="mt-3 grid gap-x-8 sm:grid-cols-2">{d.itens.map(i => <div key={i.nome} className="flex items-center gap-3 border-t border-border/60 py-2.5"><i className={`h-2.5 w-2.5 shrink-0 rounded-full ${i.ok ? 'bg-[#1f9d6b]' : 'bg-destructive'}`} aria-hidden /><dt className="min-w-0 flex-1 text-[14.5px] font-semibold">{i.nome}</dt><dd className="text-right text-[14px] text-muted-foreground">{i.texto}</dd></div>)}</dl>
    <p className="mt-3 text-[14px] text-muted-foreground">{d.copias.length ? `Última cópia do banco em ${d.copias[0].dia.split('-').reverse().join('/')}, com ${tam(d.copias[0].bytes)}. ${d.copias.length} ${d.copias.length === 1 ? 'guardada' : 'guardadas'}.` : 'A primeira cópia do banco sai em instantes.'}</p></section>;
}
