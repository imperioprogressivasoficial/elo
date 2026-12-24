import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation, useParams } from 'wouter';
import { ArrowLeft, Camera, Check, ChevronRight, HandHelping, RotateCcw, Undo2, Users, X } from 'lucide-react';
import { useVoltar } from '@/casca';
import { EmptyState, Skeleton } from '@/components/elo-ui';
import { TopoTela } from '@/folha';
import { shrink, type LogItem } from '@/ocorrencias';
import { tocar } from '@/som';
import { api, driverKey, Face } from '@/trajeto';
import '@/esquecido.css';

/** Alguém esqueceu algo na van: o motorista fotografa, diz de quem é, a família combina a entrega e ele marca que devolveu. */
type Quem = { id: number; name: string; photoUrl: string | null; last?: { type: string } | null };
const COISAS = ['Mochila', 'Garrafa', 'Lancheira', 'Casaco', 'Estojo', 'Caderno', 'Brinquedo', 'Guarda-chuva'];
const quando = (i: { date: string; time: string }) => { const f = (d: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bahia' }).format(new Date(Date.now() - d * 86_400_000)); return `${i.date === f(0) ? 'Hoje' : i.date === f(1) ? 'Ontem' : i.date.split('-').reverse().slice(0, 2).join('/')} às ${i.time}`; };

export function AcheiAlgo({ code, kids, onClose, onEnviado }: { code: string; kids: Quem[]; onClose: () => void; onEnviado: () => void }) {
  const [passo, setPasso] = useState(0), [foto, setFoto] = useState<{ ver: string; path?: string; erro?: string } | null>(null);
  const [oque, setOque] = useState(''), [quem, setQuem] = useState<number | 'todos' | null>(null), [busy, setBusy] = useState(false), [erro, setErro] = useState('');
  const arq = useRef<HTMLInputElement>(null), url = useRef('');
  const solta = () => { if (url.current) URL.revokeObjectURL(url.current); url.current = ''; if (arq.current) arq.current.value = ''; };
  useEffect(() => { const antes = document.body.style.overflow; document.body.style.overflow = 'hidden'; const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); addEventListener('keydown', esc); return () => { document.body.style.overflow = antes; removeEventListener('keydown', esc); solta(); }; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const tira = async (f?: File) => {
    if (!f) return;
    let blob: Blob; try { blob = await shrink(f); } catch (e) { setErro((e as Error).message); return; }
    solta(); const ver = URL.createObjectURL(blob); url.current = ver; setErro(''); setFoto({ ver }); setPasso(1);
    // A foto sobe enquanto o motorista responde o resto.
    try {
      const { uploadURL, objectPath } = await api<{ uploadURL: string; objectPath: string }>(`/driver/${code}/ocorrencias/foto-url`, { method: 'POST', body: '{}' });
      if (!(await fetch(uploadURL, { method: 'PUT', headers: { 'Content-Type': 'image/jpeg' }, body: blob })).ok) throw new Error();
      setFoto(x => (x?.ver === ver ? { ver, path: objectPath } : x));
    } catch { setFoto(x => (x?.ver === ver ? { ver, erro: 'A foto não subiu' } : x)); }
  };
  const enviar = async () => {
    setBusy(true); setErro('');
    try { await api(`/driver/${code}/ocorrencias`, { method: 'POST', body: JSON.stringify({ kind: 'objeto', note: oque.trim(), childIds: quem === 'todos' ? [] : [quem], photo: foto?.path }) }); tocar('sucesso'); setPasso(3); onEnviado(); }
    catch (e) { setErro((e as Error).message); } finally { setBusy(false); }
  };
  // Quem andou por último aparece primeiro.
  const lista = [...kids].sort((a, b) => Number(!!b.last) - Number(!!a.last)), dono = kids.find(k => k.id === quem);
  const TIT = ['Tire uma foto', 'O que é?', 'De quem é?'], subindo = !!foto && !foto.path && !foto.erro;
  return createPortal(<div className="es" role="dialog" aria-modal="true" aria-label="Achei algo na van" data-testid="achei-algo">
    <header className="es-t"><button onClick={() => (passo === 0 || passo === 3 ? onClose() : setPasso(passo - 1))} className="topo-bt" aria-label={passo === 0 || passo === 3 ? 'Fechar' : 'Voltar'} data-testid="achei-voltar">{passo === 0 || passo === 3 ? <X size={21} /> : <ArrowLeft size={21} />}</button>
      {passo < 3 && <span className="es-p" role="img" aria-label={`Passo ${passo + 1} de 3`}>{[0, 1, 2].map(i => <i key={i} className={i <= passo ? 'on' : ''} />)}</span>}</header>
    <input ref={arq} type="file" accept="image/*" capture="environment" className="hidden" onChange={e => void tira(e.target.files?.[0])} data-testid="achei-arquivo" />
    <div className="es-c" key={passo}>
      {passo < 3 && <h2>{TIT[passo]}</h2>}
      {passo === 0 && <><p>Os pais reconhecem na hora.</p><button className="es-cam" onClick={() => arq.current?.click()} data-testid="achei-foto"><img src="/home/mochila.webp" alt="" /><span><Camera size={22} />Abrir a câmera</span></button></>}
      {passo === 1 && <>{foto && <div className="es-foto"><img src={foto.ver} alt="Foto do objeto" /><button onClick={() => arq.current?.click()}><RotateCcw size={16} />Tirar outra</button></div>}
        <div className="es-op">{COISAS.map(c => <button key={c} aria-pressed={oque === c} onClick={() => { tocar('toque'); setOque(c); }}>{c}</button>)}</div>
        <input className="es-txt" value={oque} onChange={e => setOque(e.target.value.slice(0, 120))} placeholder="Ou escreva: casaco azul" aria-label="O que é" data-testid="achei-oque" /></>}
      {passo === 2 && <div className="dv-seg">{lista.map(k => <button key={k.id} className="dv-seg-i" aria-pressed={quem === k.id} onClick={() => { tocar('toque'); setQuem(k.id); }} data-testid={`achei-kid-${k.id}`}><Face kid={k} size={48} /><span className="min-w-0 flex-1"><b>{k.name}</b></span><em className="es-m">{quem === k.id && <Check size={16} strokeWidth={3.4} />}</em></button>)}
        {kids.length > 1 && <button className="dv-seg-i" aria-pressed={quem === 'todos'} onClick={() => { tocar('toque'); setQuem('todos'); }} data-testid="achei-todos"><span className="es-n"><Users size={23} /></span><span className="min-w-0 flex-1"><b>Não sei de quem é</b><small>Todas as famílias da van recebem</small></span><em className="es-m">{quem === 'todos' && <Check size={16} strokeWidth={3.4} />}</em></button>}</div>}
      {passo === 3 && <div className="es-fim" data-testid="achei-ok"><span className="es-ok"><Check size={44} strokeWidth={3} /></span><h2>{dono ? `A família de ${dono.name} foi avisada` : 'As famílias foram avisadas'}</h2><p>Guarde com você. A resposta aparece em Ocorrências.</p></div>}
      {erro && <p className="es-e" role="alert">{erro}</p>}
    </div>
    <footer className="es-r">
      {passo === 0 && <button className="es-l" onClick={() => { solta(); setFoto(null); setPasso(1); }} data-testid="achei-sem-foto">Continuar sem foto</button>}
      {passo === 1 && <button className="fol-b" disabled={oque.trim().length < 3} onClick={() => setPasso(2)} data-testid="achei-continuar">Continuar</button>}
      {passo === 2 && <>{foto?.erro && <p className="es-e">{foto.erro}. O aviso vai sem ela.</p>}<button className="fol-b" disabled={quem === null || busy || subindo} onClick={() => void enviar()} data-testid="achei-enviar">{busy ? 'Avisando…' : subindo ? 'Enviando a foto…' : 'Avisar os pais'}</button></>}
      {passo === 3 && <button className="fol-b" onClick={onClose} data-testid="achei-fechar">Pronto</button>}
    </footer></div>, document.body);
}

const RESPOSTA: Record<string, string> = { leva: 'Pediram para levar na próxima viagem', busca: 'A família vai buscar. Ligue para combinar' };
/** O que está guardado com o motorista, com a resposta da família. */
export function useGuardados(code: string, liga: boolean) {
  const [itens, setItens] = useState<LogItem[]>([]);
  const recarrega = useCallback(() => api<{ guardados: LogItem[] }>(`/driver/${code}/guardados`).then(d => setItens(d.guardados)).catch(() => undefined), [code]);
  useEffect(() => { if (!liga) return; void recarrega(); const t = window.setInterval(() => { if (!document.hidden) void recarrega(); }, 30_000); return () => window.clearInterval(t); }, [liga, recarrega]);
  return { itens, recarrega };
}
export function Guardados({ code, itens, recarrega }: { code: string; itens: LogItem[]; recarrega: () => unknown }) {
  const [indo, setIndo] = useState(0), [erro, setErro] = useState('');
  if (!itens.length) return null;
  const devolvi = async (id: number) => { setIndo(id); setErro(''); try { await api(`/driver/${code}/ocorrencias/${id}/devolvido`, { method: 'POST', body: '{}' }); tocar('sucesso'); } catch (e) { setErro((e as Error).message); } await recarrega(); setIndo(0); };
  return <section data-testid="guardados"><h2 className="dv-h !mt-0">Guardado com você</h2>{erro && <p className="es-e" role="alert">{erro}</p>}
    <div className="dv-seg">{itens.map(i => <div key={i.id} className="dv-seg-i" data-testid={`guardado-${i.id}`}>
      <span className="es-mini">{i.hasPhoto ? <img src={`/api/driver/${code}/ocorrencias/${i.id}/foto?k=${encodeURIComponent(driverKey(code) ?? '')}`} alt="" loading="lazy" /> : <img src="/home/mochila.webp" alt="" className="sem" />}</span>
      <span className="min-w-0 flex-1"><b>{i.note}</b><small>{i.childName ? `De ${i.childName}` : 'Sem dono ainda'} · {quando(i)}</small><small className={i.wish ? 'es-sim' : ''}>{i.wish ? RESPOSTA[i.wish] : 'Aguardando resposta'}</small></span>
      <button className="pil shrink-0" disabled={indo === i.id} onClick={() => void devolvi(i.id)} data-testid={`devolvi-${i.id}`}>Devolvi</button></div>)}</div></section>;
}
/** Porta de entrada do aviso, no Início e em Ocorrências. */
export const AcheiBotao = ({ onClick, test }: { onClick: () => void; test: string }) => <button type="button" onClick={onClick} className="dv-meta toca w-full text-left" data-testid={test}><span className="dv-peca-i"><img src="/home/mochila.webp" alt="" /></span><span className="min-w-0 flex-1"><b>Achei algo na van</b><small>Avise os pais de quem esqueceu</small></span><ChevronRight size={21} className="shrink-0 opacity-45" /></button>;

/* ---------------------------------------------------------------- Família */
type Achado = { dono: 'meu' | null; item: LogItem; criancas: Quem[] } | { dono: 'outro' };
export function EsquecidoPage() {
  const id = Number(useParams<{ id: string }>().id), voltar = useVoltar(), [, go] = useLocation(), qc = useQueryClient(), chave = ['esquecido', id];
  const { data, error } = useQuery({ queryKey: chave, queryFn: () => api<Achado>(`/ocorrencias/${id}`), refetchInterval: 20_000, retry: 1 });
  const [kid, setKid] = useState<number | null>(null), [busy, setBusy] = useState(''), [erro, setErro] = useState('');
  const topo = <TopoTela titulo="Achado na van" onFechar={voltar} seta />;
  if (error && !data) return <div className="max-w-2xl">{topo}<div className="pt-6"><EmptyState title="Aviso não encontrado" text="Ele pode ter sido apagado junto com o cadastro da criança." action={<button className="pil" onClick={() => go('/', { replace: true })}>Ir para o início</button>} /></div></div>;
  if (!data) return <div className="max-w-2xl">{topo}<div className="space-y-4 pt-1"><Skeleton className="h-[270px] !rounded-[28px]" /><Skeleton className="h-28" /></div></div>;
  if (data.dono === 'outro') return <div className="max-w-2xl">{topo}<div className="pt-6"><EmptyState title="Já acharam o dono" text="Outra família disse que o objeto é dela." action={<button className="pil" onClick={() => go('/', { replace: true })}>Ir para o início</button>} /></div></div>;
  const { item, criancas, dono } = data, falta = !dono && criancas.length > 1 && kid === null, motorista = item.driverName.split(' ')[0];
  const responde = async (como: 'leva' | 'busca') => { setBusy(como); setErro(''); try { qc.setQueryData(chave, await api<Achado>(`/ocorrencias/${id}/devolucao`, { method: 'POST', body: JSON.stringify({ como, childId: kid ?? undefined }) })); tocar('sucesso'); } catch (e) { setErro((e as Error).message); void qc.invalidateQueries({ queryKey: chave }); } finally { setBusy(''); } };
  return <div className="max-w-2xl" data-testid="esquecido">{topo}
    <section className="elo-c es-cartao mt-1"><div className={`es-grande ${item.hasPhoto ? '' : 'sem'}`}><img src={item.hasPhoto ? `/api/ocorrencias/${item.id}/foto` : '/home/mochila.webp'} alt={item.hasPhoto ? `Foto: ${item.note}` : ''} /></div>
      <h1>{item.note}</h1><p>{item.driverName} achou na van. {quando(item)}.</p></section>
    {item.returnedAt ? <p className="es-st" data-testid="esquecido-estado"><Check size={20} strokeWidth={3} /><span><b>Devolvido</b>{motorista} marcou como entregue.</span></p>
      : item.wish ? <><p className="es-st" data-testid="esquecido-estado"><Check size={20} strokeWidth={3} /><span><b>{item.wish === 'leva' ? `${motorista} leva na próxima viagem` : `Você busca com ${motorista}`}</b>A resposta já está no app do motorista.</span></p>
        <button className="es-l mt-3 w-full" disabled={!!busy} onClick={() => void responde(item.wish === 'leva' ? 'busca' : 'leva')} data-testid="esquecido-trocar">{item.wish === 'leva' ? 'Prefiro buscar' : 'Prefiro que leve na próxima viagem'}</button></>
        : <>{!dono && criancas.length > 1 && <><h2 className="vt">De qual criança é?</h2><div className="es-op">{criancas.map(k => <button key={k.id} aria-pressed={kid === k.id} onClick={() => setKid(k.id)} data-testid={`esquecido-kid-${k.id}`}><Face kid={k} size={30} />{k.name}</button>)}</div></>}
          <h2 className="vt">{dono ? 'Como você quer receber?' : `É ${criancas.length === 1 ? `de ${criancas[0].name}` : 'de um deles'}? Como quer receber?`}</h2>
          <div className="grid gap-3"><button className="es-b" disabled={!!busy || falta} onClick={() => void responde('leva')} data-testid="esquecido-leva"><Undo2 size={23} /><span><b>{busy === 'leva' ? 'Enviando…' : 'Leve na próxima viagem'}</b><small>Entregue para {item.childName ?? (criancas.length === 1 ? criancas[0].name : 'a criança')}</small></span></button>
            <button className="es-b claro" disabled={!!busy || falta} onClick={() => void responde('busca')} data-testid="esquecido-busca"><HandHelping size={23} /><span><b>{busy === 'busca' ? 'Enviando…' : 'Eu vou buscar'}</b><small>{motorista} liga para combinar o lugar</small></span></button></div>
          {!dono && <button className="es-l mt-3 w-full" onClick={voltar} data-testid="esquecido-nao">Não é nosso</button>}</>}
    {erro && <p className="es-e" role="alert">{erro}</p>}</div>;
}
