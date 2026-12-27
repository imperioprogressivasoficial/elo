import { useState } from 'react';
import { ChevronLeft } from 'lucide-react';
import { Baloes } from '@/falar';
import { call, Empty, Head, useLive } from '@/painel-ui';

type Conversa = { id: string; quem: string; nome: string; contato: string; espera: boolean; ultima: string; em: string; mensagens: { id: number; de: 'pessoa' | 'elo'; texto: string; em: string }[] };
const QUANDO = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'America/Bahia' });

/** Mensagens das famílias, dos motoristas e das escolas. Quem espera resposta fica em cima. */
export function AtendimentoTab({ headers, onDenied }: { headers: Record<string, string>; onDenied: () => void }) {
  const { data, reload } = useLive(() => call<{ conversas: Conversa[] }>('/admin/ajuda', { headers }), 10_000, onDenied), [id, setId] = useState(''), [t, setT] = useState(''), [erro, setErro] = useState(''), [busy, setBusy] = useState(false);
  if (!data) return <div className="skeleton h-[50dvh] rounded-[22px]" />;
  const c = data.conversas.find(x => x.id === id);
  const envia = async (e: React.FormEvent) => { e.preventDefault(); setBusy(true); setErro(''); try { await call(`/admin/ajuda/${id}`, { method: 'POST', headers, body: JSON.stringify({ texto: t }) }); setT(''); await reload(); } catch (x) { setErro((x as Error).message); } finally { setBusy(false); } };
  if (c) return <><button className="mb-4 inline-flex min-h-[44px] items-center gap-1 text-[15.5px] font-semibold" onClick={() => { setId(''); setErro(''); }} data-testid="at-voltar"><ChevronLeft size={20} />Atendimento</button><Head title={c.nome} text={[c.quem, c.contato].filter(Boolean).join(' · ')} />
    <div className="pn-card fa !max-w-[720px]"><div className="fa-l"><Baloes itens={c.mensagens} eu="elo" /></div>{erro && <p className="pn-err" role="alert">{erro}</p>}
      <form className="grid gap-3" onSubmit={envia}><textarea className="pn-in w-full !h-auto py-3" rows={3} maxLength={1000} value={t} onChange={e => setT(e.target.value)} aria-label="Resposta" placeholder="Resposta" data-testid="at-texto" /><button className="pn-btn justify-self-start" disabled={busy || t.trim().length < 2} data-testid="at-enviar">{busy ? 'Enviando…' : 'Responder'}</button></form></div></>;
  return <><Head title="Atendimento" text="Quem escreveu pelo app. A resposta chega lá e a pessoa recebe um aviso." /><div className="pn-list">{data.conversas.map(x => <button key={x.id} className="pn-row" onClick={() => setId(x.id)} data-testid={`at-${x.id}`}><span className="tx"><b>{x.nome}</b><small className="truncate">{x.ultima}</small></span><span className="rt"><b>{x.espera ? 'Responder' : 'Respondido'}</b><small>{x.quem} · {QUANDO.format(new Date(x.em))}</small></span></button>)}{!data.conversas.length && <Empty title="Nenhuma mensagem" text="Quando alguém escrever em Falar com o ELO, aparece aqui." />}</div></>;
}
