import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'wouter';
import { Check, ChevronLeft, Search, WifiOff, X } from 'lucide-react';
import { EloSymbol, EloWordmark } from '@/components/brand';
import { Desliza } from '@/desliza';
import { criaFila } from '@/fila';
import { tocar } from '@/som';
import { Face } from '@/trajeto';
import './ponto.css';

/**
 * Portão da escola, no celular do porteiro: a lista dos alunos, o nome de quem passa e um deslizar.
 * A lista fica guardada no aparelho; sem internet o registro espera na fila com a hora certa.
 */
type Tipo = 'entrada' | 'saida';
type Pode = { nome: string; sub: string };
type Aluno = { id: number; name: string; turma: string | null; hoje: { tipo: Tipo; time: string; com: string | null } | null; /** Os pais avisaram que hoje não vai na van. */ naoVan: boolean; recado: string | null; leva: Pode | null; busca: Pode[]; photoUrl: string | null };
type Lista = { dia: string; alunos: Aluno[] };
type Marca = { kid: number; tipo: Tipo; com: string };
type Passou = { id: number; name: string; time: string; repeated: boolean; tipo: Tipo };
const HORA = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Bahia' }), DIA = new Intl.DateTimeFormat('sv', { timeZone: 'America/Bahia' });
const plano = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const rosto = (a: Aluno) => ({ id: a.id, name: a.name, photoUrl: a.photoUrl }) as Parameters<typeof Face>[0]['kid'];
/** Lista de outro dia: o que valia só ontem sai dela. */
const deHoje = (l: Lista | null): Lista | null => (!l || l.dia === DIA.format(new Date()) ? l : { ...l, alunos: l.alunos.map(a => ({ ...a, hoje: null, naoVan: false, recado: null, busca: [] })) });

export default function PontoPage() {
  const { code = '' } = useParams<{ code: string }>();
  const C = code.toUpperCase(), GUARDA = `elo.ponto.${C}`, FILA = `elo.ponto.fila2.${C}`, LISTA = `elo.ponto.lista.${C}`;
  const [key] = useState(() => { const k = new URLSearchParams(window.location.search).get('k'); try { if (k) { localStorage.setItem(GUARDA, k); window.history.replaceState(null, '', window.location.pathname); } return k ?? localStorage.getItem(GUARDA) ?? ''; } catch { return k ?? ''; } });
  const [escola, setEscola] = useState(''), [entrada, setEntrada] = useState(false), [morto, setMorto] = useState(''), [hora, setHora] = useState(''), [fila, setFila] = useState(0), [semRede, setSemRede] = useState(false);
  const [lista, setLista] = useState<Lista | null>(() => { try { return deHoje(JSON.parse(localStorage.getItem(LISTA) ?? 'null') as Lista | null); } catch { return null; } });
  const [nome, setNome] = useState(''), [aberto, setAberto] = useState<number | null>(null), [feito, setFeito] = useState<{ a: Aluno; tipo: Tipo; time: string; com: string; guardada: boolean; repetida: boolean } | null>(null);
  const some = useRef(0);

  const req = useCallback(async <T,>(path: string, corpo?: unknown, signal?: AbortSignal) => {
    const r = await fetch(`/api/ponto/${encodeURIComponent(C)}${path}`, { method: corpo ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', 'x-ponto-key': key }, body: corpo ? JSON.stringify(corpo) : undefined, signal });
    const j = await r.json().catch(() => ({})) as T & { error?: string };
    // Aparelho desligado pela escola: a lista dos alunos sai dele.
    if (r.status === 403) { setMorto(j.error ?? 'Sem acesso'); try { localStorage.removeItem(LISTA); } catch { /* bloqueado */ } }
    if (!r.ok) throw Object.assign(new Error(j.error ?? 'Tente de novo'), { status: r.status });
    return j as T;
  }, [C, key, LISTA]);
  const [marcas] = useState(() => criaFila<Marca, Passou>(FILA, () => ({
    manda: ({ kid, tipo, com, at }, signal) => req<Passou>('/marcar', { id: kid, tipo, com, at, agora: new Date().toISOString() }, signal), prazo: 5000,
    fica: e => { const s = (e as { status?: number }).status; return s === undefined || s >= 500 || s === 429 || s === 403; }, acesso: e => (e as { status?: number }).status === 403,
  })));
  const [recusas, setRecusas] = useState(marcas.recusas);
  useEffect(() => marcas.ouve(() => { setFila(marcas.quantas()); setRecusas(marcas.recusas()); }), [marcas]);
  useEffect(() => { if (lista && !morto) try { localStorage.setItem(LISTA, JSON.stringify(lista)); } catch { /* sem espaço */ } }, [lista, morto, LISTA]);

  const olha = useCallback(async () => {
    if (!key) return;
    try {
      const [e, l] = await Promise.all([req<{ escola: string; entrada: boolean }>(''), req<Lista>('/alunos')]);
      setEscola(e.escola); setEntrada(e.entrada); setMorto(''); setSemRede(false);
      // O que ainda espera na fila vale mais que a resposta do servidor.
      const espera = marcas.quantas() > 0;
      setLista(v => ({ ...l, alunos: l.alunos.map(a => { const h = espera && v?.dia === l.dia ? v.alunos.find(x => x.id === a.id)?.hoje : null; return h && (!a.hoje || h.time > a.hoje.time) ? { ...a, hoje: h } : a; }) }));
    } catch (e) { if ((e as { status?: number }).status === undefined) setSemRede(true); setLista(deHoje); }
  }, [key, req, marcas]);
  useEffect(() => {
    const vai = () => { if (document.hidden) return; void marcas.envia().then(olha); }, relogio = () => setHora(HORA.format(new Date()));
    setFila(marcas.quantas()); vai(); relogio(); const a = window.setInterval(vai, 30_000), b = window.setInterval(() => { relogio(); if (marcas.quantas()) void marcas.envia(); }, 5000); window.addEventListener('online', vai); document.addEventListener('visibilitychange', vai);
    return () => { window.clearInterval(a); window.clearInterval(b); window.removeEventListener('online', vai); document.removeEventListener('visibilitychange', vai); };
  }, [marcas, olha]);
  // Tela acesa na hora da saída.
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null;
    const pede = () => { if (!document.hidden) (navigator as unknown as { wakeLock?: { request: (t: string) => Promise<{ release: () => Promise<void> }> } }).wakeLock?.request('screen').then(l => { lock = l; }).catch(() => {}); };
    pede(); document.addEventListener('visibilitychange', pede);
    return () => { document.removeEventListener('visibilitychange', pede); lock?.release().catch(() => {}); };
  }, []);

  const passou = async (a: Aluno, tipo: Tipo, com: string) => {
    const f = await marcas.entra({ kid: a.id, tipo, com });
    if (f.tipo === 'recusada') { tocar('leitura_erro', { sempre: true }); throw f.erro; }
    const time = f.tipo === 'ok' ? f.r.time : f.hora;
    tocar('leitura_ok', { sempre: true });
    setLista(l => l && { ...l, alunos: l.alunos.map(x => (x.id === a.id ? { ...x, hoje: { tipo, time, com: com || null } } : x)) });
    setAberto(null); setNome(''); setFeito({ a, tipo, time, com, guardada: f.tipo === 'guardada', repetida: f.tipo === 'ok' && f.r.repeated });
    window.clearTimeout(some.current); some.current = window.setTimeout(() => setFeito(null), 2600);
  };

  const vistos = useMemo(() => { const q = plano(nome).trim(), fim = (a: Aluno) => (a.hoje?.tipo === 'saida' ? 1 : 0); return (lista?.alunos ?? []).filter(a => !q || plano(`${a.name} ${a.turma ?? ''}`).includes(q)).sort((a, b) => fim(a) - fim(b) || a.name.localeCompare(b.name, 'pt-BR')); }, [lista, nome]);
  const aluno = lista?.alunos.find(a => a.id === aberto);

  if (morto || !key) return <div className="pt pt-fora"><EloSymbol className="h-10 w-auto" /><h1>Celular sem acesso</h1><p>{morto || 'Peça à coordenação o link do portão. Ele fica no painel da escola, em Portão.'}</p></div>;
  return <div className="pt" data-testid="ponto">
    <header className="pt-topo"><div><span className="pt-logo" role="img" aria-label="ELO Escola"><EloSymbol className="h-[24px] w-auto" /><EloWordmark className="h-[17px] w-auto" /><b className="brand-font">Escola</b></span><time>{hora}</time></div>
      <h1>{escola || 'Portão'}</h1>
      <label className="pt-acha"><Search size={21} aria-hidden="true" /><input value={nome} onChange={e => setNome(e.target.value)} placeholder="Nome ou turma" aria-label="Nome ou turma do aluno" autoComplete="off" enterKeyHint="search" data-testid="ponto-nome" />{nome && <button type="button" onClick={() => setNome('')} aria-label="Limpar"><X size={20} /></button>}</label></header>
    <main className="pt-lista">
      {(semRede || fila > 0) && <p className="pt-aviso" role="status" data-testid="ponto-fila"><WifiOff size={18} />{fila > 0 ? `${fila} ${fila === 1 ? 'registro guardado' : 'registros guardados'}. Sai sozinho quando a internet voltar.` : 'Sem internet. Pode registrar normalmente.'}</p>}
      {recusas.length > 0 && <button type="button" className="pt-aviso nao" onClick={marcas.esqueceRecusas} data-testid="ponto-recusas">O registro das {recusas.at(-1)!.hora} não foi aceito: {recusas.at(-1)!.motivo}{recusas.length > 1 ? ` E mais ${recusas.length - 1}.` : ''}</button>}
      {!lista ? <div className="skeleton h-72 rounded-[22px]" /> : !lista.alunos.length ? <p className="pt-vazio">Nenhum aluno conectado ainda. Eles aparecem aqui quando a família digita o código da escola no app.</p> : !vistos.length ? <p className="pt-vazio">Nenhum aluno com esse nome.</p>
        : <ul>{vistos.map(a => <li key={a.id}><button type="button" className={a.hoje?.tipo ?? ''} onClick={() => { tocar('toque'); setFeito(null); setAberto(a.id); }} data-testid={`ponto-aluno-${a.id}`}><Face kid={rosto(a)} size={52} /><span><b>{a.name}</b><small>{[a.turma, a.hoje && `${a.hoje.tipo === 'entrada' ? 'Chegou' : 'Saiu'} às ${a.hoje.time}`].filter(Boolean).join(' · ') || 'Toque para registrar'}</small></span>{a.naoVan && a.hoje?.tipo !== 'saida' ? <em>Não vai na van</em> : a.hoje?.tipo === 'saida' && <Check size={22} strokeWidth={3} aria-hidden="true" />}</button></li>)}</ul>}
    </main>
    {aluno && <Cartao key={aluno.id} a={aluno} entrada={entrada} onVolta={() => setAberto(null)} onPassou={passou} />}
    {feito && <button type="button" className="pt-ok" onClick={() => setFeito(null)} aria-live="assertive" data-testid="ponto-ok"><span><Face kid={rosto(feito.a)} size={148} /><i><Check size={30} strokeWidth={3.4} /></i></span><strong>{feito.a.name}</strong><p>{feito.repetida ? 'Já estava registrado' : `${feito.tipo === 'entrada' ? 'Chegou' : 'Saiu'} às ${feito.time}${feito.com ? ` com ${feito.com}` : ''}`}</p><small>{feito.guardada ? 'Sem internet. A família recebe o aviso quando ela voltar.' : 'A família já sabe'}</small></button>}
  </div>;
}

/** O aluno escolhido: quem pode levar e o deslizar. */
function Cartao({ a, entrada, onVolta, onPassou }: { a: Aluno; entrada: boolean; onVolta: () => void; onPassou: (a: Aluno, tipo: Tipo, com: string) => Promise<void> }) {
  const [tipo, setTipo] = useState<Tipo>(() => { if (!entrada || a.hoje?.tipo === 'entrada') return 'saida'; const h = HORA.format(new Date()); return h < '10:00' || (h >= '12:30' && h < '14:00') ? 'entrada' : 'saida'; });
  const quem = [...(a.leva ? [a.leva] : []), ...a.busca], [com, setCom] = useState<string | null>(quem.length === 1 ? quem[0]!.nome : quem.length ? null : ''), [erro, setErro] = useState('');
  const primeiro = a.name.split(' ')[0], falta = tipo === 'saida' && com === null;
  useEffect(() => { const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onVolta(); }; window.addEventListener('keydown', esc); return () => window.removeEventListener('keydown', esc); }, [onVolta]);
  return <div className="pt-cartao" role="dialog" aria-modal="true" aria-label={a.name} data-testid="ponto-cartao">
    <button type="button" className="pt-volta" onClick={onVolta} aria-label="Voltar para a lista"><ChevronLeft size={26} /></button>
    <div className="pt-meio"><Face kid={rosto(a)} size={148} /><h2>{a.name}</h2>{(a.turma || a.hoje) && <p>{[a.turma, a.hoje && `${a.hoje.tipo === 'entrada' ? 'chegou' : 'saiu'} às ${a.hoje.time}`].filter(Boolean).join(' · ')}</p>}
      {entrada && <div className="pt-seg" role="group" aria-label="O que registrar">{(['entrada', 'saida'] as const).map(t => <button key={t} type="button" aria-pressed={tipo === t} onClick={() => { tocar('toque'); setErro(''); setTipo(t); }} data-testid={`ponto-${t}`}>{t === 'entrada' ? 'Chegada' : 'Saída'}</button>)}</div>}
      {tipo === 'saida' && a.naoVan && <p className="pt-ordem" data-testid="ponto-nao-van">Hoje não vai na van{a.recado ? `: ${a.recado}` : ''}</p>}
      {tipo === 'saida' && (quem.length ? <div className="pt-leva" data-testid="ponto-leva"><p>Com quem vai?</p>{[...quem, { nome: '', sub: '' }].map(q => <button key={q.nome || 'sem'} type="button" role="radio" aria-checked={com === q.nome} onClick={() => { tocar('toque'); setErro(''); setCom(q.nome); }}><span><b>{q.nome || 'Sem dizer com quem'}</b>{q.sub && <small>{q.sub}</small>}</span><i>{com === q.nome && <Check size={16} strokeWidth={3.4} />}</i></button>)}</div>
        : <p className="pt-nota">Os pais não deixaram ninguém autorizado para hoje.</p>)}</div>
    <div className="pt-desliza">{erro && <p role="alert">{erro}</p>}<Desliza tom="claro" texto={falta ? 'Escolha com quem vai' : tipo === 'entrada' ? `${primeiro} chegou` : `${primeiro} saiu`} feito="Registrado" disabled={falta} onFim={async () => { setErro(''); try { await onPassou(a, tipo, tipo === 'saida' ? com ?? '' : ''); return true; } catch (e) { setErro((e as Error).message); return false; } }} test="ponto-desliza" /></div>
  </div>;
}
