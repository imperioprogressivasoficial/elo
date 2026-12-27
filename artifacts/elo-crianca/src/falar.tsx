import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowUp, Headset } from 'lucide-react';
import { tocar } from '@/som';
import { api } from '@/trajeto';
import '@/falar.css';

type Msg = { id: number; de: 'pessoa' | 'elo'; texto: string; em: string };
const QUANDO = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'America/Bahia' });

/** Quantas respostas do ELO ainda não foram abertas. */
export function useRespostas(url: string, on = true) {
  const [n, setN] = useState(0);
  useEffect(() => { if (!on) return; const ve = () => { if (!document.hidden) api<{ novas: number }>(`${url}/novas`).then(r => setN(r.novas)).catch(() => undefined); }; ve(); document.addEventListener('visibilitychange', ve); return () => document.removeEventListener('visibilitychange', ve); }, [url, on]);
  return n;
}

export function Baloes({ itens, eu }: { itens: Msg[]; eu: Msg['de'] }) {
  return <>{itens.map(m => <div key={m.id} className={`fa-m ${m.de === eu ? 'eu' : ''}`}><p>{m.texto}</p><small>{QUANDO.format(new Date(m.em))}</small></div>)}</>;
}

/** Conversa da conta com a equipe do ELO, igual nos três apps. */
export function Falar({ url }: { url: string }) {
  const [itens, setItens] = useState<Msg[] | null>(null), [t, setT] = useState(() => (new URLSearchParams(window.location.search).get('falar') ?? '').slice(0, 300)), [erro, setErro] = useState(''), [busy, setBusy] = useState(false), fim = useRef<HTMLDivElement>(null);
  const load = useCallback(() => api<{ mensagens: Msg[] }>(url).then(r => { setItens(r.mensagens); setErro(''); }).catch(e => setErro((e as Error).message)), [url]);
  useEffect(() => { void load(); const x = window.setInterval(() => { if (!document.hidden) void load(); }, 15_000); return () => window.clearInterval(x); }, [load]);
  useEffect(() => { if (itens?.length) fim.current?.scrollIntoView({ block: 'nearest' }); }, [itens?.length]);
  const envia = async (e: React.FormEvent) => { e.preventDefault(); const texto = t.trim(); if (texto.length < 2) return; setBusy(true); setErro(''); try { await api(url, { method: 'POST', body: JSON.stringify({ texto }) }); setT(''); tocar('toque'); await load(); } catch (x) { setErro((x as Error).message); } finally { setBusy(false); } };
  return <div className="fa" data-testid="falar">
    {itens && !itens.length && <div className="fa-v"><i><Headset size={26} /></i><p>Escreva a sua dúvida ou o que não funcionou. A equipe do ELO responde por aqui e você recebe um aviso.</p></div>}
    <div className="fa-l" aria-live="polite"><Baloes itens={itens ?? []} eu="pessoa" />{!!itens?.length && itens.at(-1)!.de === 'pessoa' && <p className="fa-e">Recebemos a sua mensagem. A resposta chega aqui.</p>}<div ref={fim} /></div>
    {erro && <p className="fa-erro" role="alert">{erro}</p>}
    <form className="fa-f" onSubmit={envia}><textarea rows={1} maxLength={1000} value={t} onChange={e => setT(e.target.value)} placeholder="Sua mensagem" aria-label="Sua mensagem" data-testid="falar-texto" /><button disabled={busy || t.trim().length < 2} aria-label="Enviar" data-testid="falar-enviar"><ArrowUp size={21} /></button></form>
  </div>;
}
