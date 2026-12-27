import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'wouter';
import { Check, Nfc, Search, WifiOff, X } from 'lucide-react';
import { EloSymbol, EloWordmark } from '@/components/brand';
import { useQrCamera } from '@/camera-qr';
import { criaFila } from '@/fila';
import { bandCodeFrom, nfcSupported, useNfc } from '@/nfc';
import { tocar } from '@/som';
import { Face } from '@/trajeto';
import './ponto.css';

/**
 * Ponto do portão da escola. O aparelho fica parado e a criança só encosta a pulseira: NFC do celular, leitor USB
 * (que "digita" o número do chip) ou a câmera da frente. A tela descobre sozinha o que o aparelho tem.
 */
type Passou = { id: number; name: string; time: string; repeated: boolean; tipo: 'entrada' | 'saida'; photoUrl: string | null; /** Transporte da criança e quem os pais autorizaram. */ leva?: Pode | null; busca?: Pode[]; /** Os pais avisaram que hoje não vai na van. */ naoVan?: boolean; recado?: string | null };
type Pode = { nome: string; sub: string };
/** Pulseira pelo código dela; chip do leitor USB pelo número inteiro. */
const chaveDe = (lido: string) => (/\/p\//i.test(lido) ? bandCodeFrom(lido) : lido.trim());
type Tela = { k: 'ok'; r: Passou } | { k: 'guardada'; nome?: string } | { k: 'erro'; msg: string; t: string; para?: boolean; duvida?: boolean } | { k: 'nova'; chip: string } | null;
type Lida = { lido: string; chip?: string };
/** Pulseiras que este aparelho já leu: sem internet, ele ainda diz de quem é. */
const conhecidas = (k: string): Record<string, string> => { try { return JSON.parse(localStorage.getItem(k) ?? '{}') as Record<string, string>; } catch { return {}; } };
const TEMPO = { ok: 2400, guardada: 3200, erro: 2600, para: 6000, nova: 25_000 };

export default function PontoPage() {
  const { code = '' } = useParams<{ code: string }>();
  const C = code.toUpperCase(), GUARDA = `elo.ponto.${C}`, FILA = `elo.ponto.fila.${C}`, CONHECE = `elo.ponto.nomes.${C}`;
  const [key] = useState(() => { const k = new URLSearchParams(window.location.search).get('k'); try { if (k) { localStorage.setItem(GUARDA, k); window.history.replaceState(null, '', window.location.pathname); } return k ?? localStorage.getItem(GUARDA) ?? ''; } catch { return k ?? ''; } });
  const [escola, setEscola] = useState(''); const [entrada, setEntrada] = useState(false); const [morto, setMorto] = useState('');
  const [on, setOn] = useState(false); const [modo, setModo] = useState<'nfc' | 'leitor' | 'camera'>(() => (nfcSupported() ? 'nfc' : 'camera'));
  const [tela, setTela] = useState<Tela>(null); const [hora, setHora] = useState(''); const [fila, setFila] = useState(0);
  const some = useRef(0), nova = useRef(''), ligado = useRef(false), ultima = useRef({ t: '', at: 0 });

  const req = useCallback(async <T,>(path: string, corpo?: unknown, signal?: AbortSignal) => {
    const r = await fetch(`/api/ponto/${encodeURIComponent(C)}${path}`, { method: corpo ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', 'x-ponto-key': key }, body: corpo ? JSON.stringify(corpo) : undefined, signal });
    const j = await r.json().catch(() => ({})) as T & { error?: string; motivo?: string };
    if (r.status === 403) setMorto(j.error ?? 'Sem acesso');
    if (!r.ok) throw Object.assign(new Error(j.error ?? 'Tente de novo'), { status: r.status, motivo: j.motivo });
    return j as T;
  }, [C, key]);
  const mostra = useCallback((t: NonNullable<Tela>) => { window.clearTimeout(some.current); setTela(t); nova.current = t.k === 'nova' ? t.chip : ''; some.current = window.setTimeout(() => { setTela(null); nova.current = ''; }, t.k === 'erro' && (t.para || t.duvida) ? TEMPO.para : t.k === 'ok' && (t.r.leva || t.r.busca?.length) ? 6000 : t.k === 'guardada' && !t.nome ? 4500 : TEMPO[t.k]); }, []);

  // A criança passa e o aviso já está guardado no aparelho. Um pedido que não responde não para o portão.
  const [leituras] = useState(() => criaFila<Lida, Passou>(FILA, () => ({
    manda: (l, signal) => req<Passou>('/ler', { ...l, agora: new Date().toISOString() }, signal), prazo: 5000,
    fica: e => { const s = (e as { status?: number }).status; return s === undefined || s >= 500 || s === 429 || s === 403; }, acesso: e => (e as { status?: number }).status === 403,
  })));
  const [recusas, setRecusas] = useState(leituras.recusas);
  useEffect(() => leituras.ouve(() => { setFila(leituras.quantas()); setRecusas(leituras.recusas()); }), [leituras]);

  const esqueceNome = useCallback((cod: string) => { const c = conhecidas(CONHECE); if (c[cod]) { delete c[cod]; try { localStorage.setItem(CONHECE, JSON.stringify(c)); } catch { /* sem espaço */ } } }, [CONHECE]);
  // A família pode bloquear a pulseira em casa: de tempos em tempos o aparelho confere quais ainda valem.
  const confere = useCallback(() => { const c = Object.keys(conhecidas(CONHECE)); if (c.length) req<{ valem: Record<string, string> }>('/confere', { codigos: c }).then(r => { const novos = conhecidas(CONHECE); localStorage.setItem(CONHECE, JSON.stringify(Object.fromEntries(Object.entries(novos).flatMap(([k, v]) => (r.valem[k] ? [[k, r.valem[k]]] : c.includes(k) ? [] : [[k, v]]))))); }).catch(() => {}); }, [CONHECE, req]);
  const passa = useCallback((lido: string, chip?: string) => {
    if (!ligado.current || !lido.trim()) return;
    // Pulseira encostada no leitor manda o mesmo número várias vezes.
    if (ultima.current.t === lido && Date.now() - ultima.current.at < 4000) return;
    ultima.current = { t: lido, at: Date.now() };
    // Pulseira nova no leitor USB: o QR Code dela ensina de quem é o chip.
    const l: Lida = { lido, chip: chip ?? (nova.current && bandCodeFrom(lido) ? nova.current : undefined) };
    void leituras.entra(l).then(f => {
      tocar(f.tipo === 'recusada' || (f.tipo === 'guardada' && !conhecidas(CONHECE)[chaveDe(lido)]) ? 'leitura_erro' : 'leitura_ok', { sempre: true });
      const cod = chaveDe(lido);
      if (f.tipo === 'ok') { mostra({ k: 'ok', r: f.r }); const c = conhecidas(CONHECE); if (c[cod] !== f.r.name) try { localStorage.setItem(CONHECE, JSON.stringify(Object.fromEntries([...Object.entries(c).filter(([k]) => k !== cod), [cod, f.r.name]].slice(-1500)))); } catch { /* sem espaço */ } }
      else if (f.tipo === 'guardada') mostra({ k: 'guardada', nome: conhecidas(CONHECE)[cod] });
      // Recusada com internet: o nome sai da memória, para não ficar verde quando ela cair.
      else { esqueceNome(cod); if (f.erro.motivo === 'nova' && !nova.current) mostra({ k: 'nova', chip: lido }); else { const m = f.erro.motivo; mostra(m === 'outra' ? { k: 'erro', t: 'Não é daqui', msg: 'Esta pulseira é de um aluno de outra escola. Chame a coordenação.', para: true } : m === 'solta' ? { k: 'erro', t: 'Confira quem é', msg: 'A família ainda não digitou o código da escola no app.', duvida: true } : m === 'inativa' ? { k: 'erro', t: 'Pulseira sem aluno', msg: 'Bloqueada pela família ou ainda não ativada. Chame a coordenação.', para: true } : { k: 'erro', t: 'Encoste de novo', msg: f.erro.message }); } }
    });
  }, [leituras, mostra, CONHECE, esqueceNome]);
  const nfc = useNfc(passa), camera = useQrCamera(passa, 'user');

  useEffect(() => {
    let vivo = true;
    const olha = () => { req<{ escola: string; entrada: boolean }>('').then(r => { if (vivo) { setEscola(r.escola); setEntrada(r.entrada); setMorto(''); } }).catch(() => {}); void leituras.envia(); confere(); };
    const relogio = () => setHora(new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Bahia' }).format(new Date()));
    setFila(leituras.quantas()); olha(); relogio(); const a = window.setInterval(olha, 60_000), b = window.setInterval(() => { relogio(); if (leituras.quantas()) void leituras.envia(); }, 5000); window.addEventListener('online', olha);
    return () => { vivo = false; window.clearInterval(a); window.clearInterval(b); window.removeEventListener('online', olha); };
  }, [leituras, req, confere]);
  // Sem pulseira: o porteiro acha pelo nome. O leitor continua funcionando por trás.
  const [busca, setBusca] = useState(false), [nome, setNome] = useState(''), [achados, setAchados] = useState<{ id: number; name: string; turma: string | null }[] | null>(null), [erroBusca, setErroBusca] = useState('');
  useEffect(() => { if (!busca) { setNome(''); setAchados(null); setErroBusca(''); return; } if (nome.trim().length < 2) { setAchados(null); return; } const c = new AbortController(), t = window.setTimeout(() => { req<{ alunos: { id: number; name: string; turma: string | null }[] }>('/busca', { nome: nome.trim() }, c.signal).then(r => { setAchados(r.alunos); setErroBusca(''); }).catch(e => { if (!c.signal.aborted) setErroBusca(e instanceof TypeError ? 'Sem internet. Anote o nome e marque depois.' : (e as Error).message); }); }, 250); return () => { c.abort(); window.clearTimeout(t); }; }, [busca, nome, req]);
  const marca = (id: number) => { setErroBusca(''); req<Passou>('/marcar', { id }).then(r => { setBusca(false); tocar('leitura_ok', { sempre: true }); mostra({ k: 'ok', r }); }).catch(e => setErroBusca(e instanceof TypeError ? 'Sem internet. Nada foi marcado.' : (e as Error).message)); };
  // Um toque em quem levou: fica no histórico da escola e no aviso dos pais.
  const [com, setCom] = useState<{ chave: string; nome: string; estado: 'indo' | 'ok' | 'erro' } | null>(null);
  const saiuCom = (r: Passou, quem: string) => { const chave = `${r.id}${r.time}`; mostra({ k: 'ok', r }); setCom({ chave, nome: quem, estado: 'indo' }); req('/com', { id: r.id, com: quem }).then(() => { setCom({ chave, nome: quem, estado: 'ok' }); tocar('leitura_ok', { sempre: true }); }).catch(() => setCom({ chave, nome: quem, estado: 'erro' })); };
  // Tela sempre acesa enquanto o ponto está ligado.
  useEffect(() => {
    if (!on) return;
    let lock: { release: () => Promise<void> } | null = null;
    const pede = () => { if (!document.hidden) (navigator as unknown as { wakeLock?: { request: (t: string) => Promise<{ release: () => Promise<void> }> } }).wakeLock?.request('screen').then(l => { lock = l; }).catch(() => {}); };
    pede(); document.addEventListener('visibilitychange', pede);
    return () => { document.removeEventListener('visibilitychange', pede); lock?.release().catch(() => {}); };
  }, [on]);

  const liga = useCallback((m: 'nfc' | 'leitor' | 'camera') => {
    ligado.current = true; setOn(true); setModo(m); tocar('botao');
    document.documentElement.requestFullscreen?.().catch(() => {});
    if (m === 'nfc') void nfc.start(); else if (m === 'camera') void camera.start();
  }, [camera, nfc]);
  // O aparelho tem o navegador certo, mas não tem NFC: usa a câmera.
  useEffect(() => { if (on && modo === 'nfc' && nfc.error && !nfc.on && !camera.on) { setModo('camera'); void camera.start(); } }, [on, modo, nfc.error, nfc.on]); // eslint-disable-line react-hooks/exhaustive-deps
  // Pulseira que o leitor ainda não conhece: abre a câmera só para ver o QR Code dela.
  useEffect(() => { if (modo === 'camera') return; if (tela?.k === 'nova') { if (!camera.on) void camera.start(); } else if (camera.on) camera.stop(); }, [tela, modo]); // eslint-disable-line react-hooks/exhaustive-deps
  // O leitor USB funciona como um teclado muito rápido, com Enter no fim. Escuta uma vez só: a tela muda no meio da leitura seguinte e nada pode se perder.
  const leu = useRef((_: string) => {});
  leu.current = t => { if (!ligado.current) liga('leitor'); else if (modo === 'camera') { camera.stop(); setModo('leitor'); } passa(t); };
  useEffect(() => {
    let txt = '', at = 0;
    const tecla = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.tagName === 'INPUT') return;
      const n = Date.now(); if (n - at > 120) txt = ''; at = n;
      if (e.key === 'Enter' || e.key === 'Tab') { const t = txt; txt = ''; if (t.length >= 8) { e.preventDefault(); leu.current(t); } return; }
      if (e.key.length === 1) txt = (txt + e.key).slice(-200);
    };
    window.addEventListener('keydown', tecla, true); return () => window.removeEventListener('keydown', tecla, true);
  }, []);

  const topo = <header className="pt-topo"><span className="pt-logo" role="img" aria-label="ELO Escola"><EloSymbol className="h-[26px] w-auto" /><EloWordmark className="h-[19px] w-auto" /><b className="brand-font">Escola</b></span><time>{hora}</time></header>;
  if (morto || !key) return <div className="pt"><div className="pt-meio"><EloSymbol className="h-10 w-auto" /><h1>Aparelho sem acesso</h1><p>{morto || 'Abra o painel da escola, toque em Ponto do portão e leia o QR Code com este aparelho.'}</p></div></div>;
  if (!on) return <div className="pt">{topo}<div className="pt-meio"><span className="pt-anel" aria-hidden="true"><i /><i /><i /><Nfc size={64} strokeWidth={1.7} /></span><h1>{escola || 'Ponto do portão'}</h1>
    <button className="pt-bt" onClick={() => liga(nfcSupported() ? 'nfc' : 'camera')} data-testid="ponto-liga">Começar</button><p>Tem leitor USB? Encoste uma pulseira nele.</p></div></div>;
  return <div className={`pt ${tela ? `pt-${tela.k}` : ''} ${(tela?.k === 'guardada' && !tela.nome) || (tela?.k === 'erro' && tela.duvida) ? 'pt-duvida' : ''} ${tela?.k === 'erro' && tela.para ? 'pt-para' : ''}`} data-testid="ponto" data-modo={modo}>{topo}
    <div className={`pt-cam ${camera.on && (tela?.k === 'nova' || !tela) ? 'on' : ''}`}><video ref={camera.video} playsInline muted /></div>
    <div className="pt-meio" aria-live="assertive">
      {tela?.k === 'ok' ? <div className="pt-foto" key={tela.r.id + tela.r.time} data-testid="ponto-ok"><Face kid={{ id: tela.r.id, name: tela.r.name, photoUrl: tela.r.photoUrl } as Parameters<typeof Face>[0]['kid']} size={230} /><em><Check size={40} strokeWidth={3.4} /></em><h1>{tela.r.tipo === 'entrada' ? 'Oi' : 'Tchau'}, {tela.r.name}!</h1><p>{tela.r.repeated ? `Já passou às ${tela.r.time}` : `${tela.r.time} · sua família já sabe`}</p>{tela.r.tipo === 'saida' && tela.r.naoVan && <p className="pt-ordem" data-testid="ponto-nao-van">Hoje não vai na van{tela.r.recado ? `: ${tela.r.recado}` : ''}</p>}{tela.r.tipo === 'saida' && (tela.r.leva || !!tela.r.busca?.length) && (() => { const c = com?.chave === `${tela.r.id}${tela.r.time}` ? com : null; return <div className="pt-leva" data-testid="ponto-leva"><p>{c?.estado === 'ok' ? `Saiu com ${c.nome}` : c?.estado === 'erro' ? 'Não registrou com quem. Toque de novo.' : 'Com quem vai? Toque para registrar'}</p>{c?.estado !== 'ok' && <div>{[...(tela.r.naoVan ? [] : tela.r.leva ? [tela.r.leva] : []), ...(tela.r.busca ?? [])].map(q => <button key={q.nome} type="button" disabled={c?.estado === 'indo'} onClick={() => saiuCom(tela.r, q.nome)}><b>{q.nome}</b><small>{q.sub}</small></button>)}</div>}</div>; })()}</div>
        : tela?.k === 'guardada' ? <div className="pt-foto" data-testid="ponto-guardada"><span className="pt-anel ok">{tela.nome ? <Check size={74} strokeWidth={3} /> : <WifiOff size={68} strokeWidth={2.4} />}</span><h1>{tela.nome ?? 'Confira quem é'}</h1><p>{tela.nome ? 'Sem internet. O aviso sai quando ela voltar.' : 'Sem internet, não dá para saber de quem é esta pulseira. A leitura ficou guardada.'}</p></div>
        : tela?.k === 'erro' ? <div className="pt-foto" data-testid="ponto-erro" data-para={tela.para ? '' : undefined}><h1>{tela.t}</h1><p>{tela.msg}</p></div>
        : tela?.k === 'nova' ? <div className="pt-foto pt-baixo" data-testid="ponto-nova"><h1>Mostre o QR Code</h1><p>É só na primeira vez desta pulseira.</p></div>
        : modo === 'camera' ? <div className="pt-baixo"><h1>Mostre a pulseira</h1><p>{camera.error || 'O QR Code virado para a câmera'}</p></div>
        : <><span className="pt-anel" aria-hidden="true"><i /><i /><i /><Nfc size={84} strokeWidth={1.7} /></span><h1>Encoste a pulseira</h1><p>{entrada ? 'Na chegada e na saída' : 'Antes de sair'}</p></>}
    </div>
    {busca && <div className="pt-busca" role="dialog" aria-label="Sem pulseira" data-testid="ponto-busca"><div className="pt-busca-t"><input autoFocus value={nome} onChange={e => setNome(e.target.value)} placeholder="Nome do aluno" aria-label="Nome do aluno" autoComplete="off" data-testid="ponto-nome" /><button type="button" onClick={() => setBusca(false)} aria-label="Fechar"><X size={24} /></button></div>
      {erroBusca && <p role="alert">{erroBusca}</p>}{achados && !achados.length && !erroBusca && <p>Nenhum aluno com esse nome.</p>}{achados?.map(a => <button key={a.id} type="button" className="pt-aluno" onClick={() => marca(a.id)}><b>{a.name}</b>{a.turma && <small>{a.turma}</small>}</button>)}</div>}
    <footer className="pt-pe"><span>{escola}</span>{!tela && !busca && <button type="button" className="pt-sem" onClick={() => setBusca(true)} data-testid="ponto-sem-pulseira"><Search size={18} />Sem pulseira</button>}{fila > 0 && <span data-testid="ponto-fila"><WifiOff size={16} />{fila} {fila === 1 ? 'aviso guardado' : 'avisos guardados'}</span>}{recusas.length > 0 && <button type="button" className="pt-nao" onClick={leituras.esqueceRecusas} data-testid="ponto-recusas">Leitura das {recusas.at(-1)!.hora} não foi aceita: {recusas.at(-1)!.motivo}{recusas.length > 1 ? ` E mais ${recusas.length - 1}.` : ''}</button>}</footer>
  </div>;
}
