import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'wouter';
import { Check, Nfc, WifiOff } from 'lucide-react';
import { EloSymbol, EloWordmark } from '@/components/brand';
import { useQrCamera } from '@/camera-qr';
import { bandCodeFrom, nfcSupported, useNfc } from '@/nfc';
import { tocar } from '@/som';
import { Face } from '@/trajeto';
import './ponto.css';

/**
 * Ponto do portão da escola. O aparelho fica parado e a criança só encosta a pulseira: NFC do celular, leitor USB
 * (que "digita" o número do chip) ou a câmera da frente. A tela descobre sozinha o que o aparelho tem.
 */
type Passou = { id: number; name: string; time: string; repeated: boolean; tipo: 'entrada' | 'saida'; photoUrl: string | null };
type Tela = { k: 'ok'; r: Passou } | { k: 'guardada' } | { k: 'erro'; msg: string } | { k: 'nova'; chip: string } | null;
type Lida = { lido: string; chip?: string; at?: string };
const TEMPO = { ok: 2400, guardada: 2000, erro: 2600, nova: 25_000 };

export default function PontoPage() {
  const { code = '' } = useParams<{ code: string }>();
  const C = code.toUpperCase(), GUARDA = `elo.ponto.${C}`, FILA = `elo.ponto.fila.${C}`;
  const [key] = useState(() => { const k = new URLSearchParams(window.location.search).get('k'); try { if (k) { localStorage.setItem(GUARDA, k); window.history.replaceState(null, '', window.location.pathname); } return k ?? localStorage.getItem(GUARDA) ?? ''; } catch { return k ?? ''; } });
  const [escola, setEscola] = useState(''); const [entrada, setEntrada] = useState(false); const [morto, setMorto] = useState('');
  const [on, setOn] = useState(false); const [modo, setModo] = useState<'nfc' | 'leitor' | 'camera'>(() => (nfcSupported() ? 'nfc' : 'camera'));
  const [tela, setTela] = useState<Tela>(null); const [hora, setHora] = useState(''); const [fila, setFila] = useState(0);
  const some = useRef(0), nova = useRef(''), vez = useRef<Promise<void>>(Promise.resolve()), ligado = useRef(false), ultima = useRef({ t: '', at: 0 });

  const req = useCallback(async <T,>(path: string, corpo?: unknown) => {
    const r = await fetch(`/api/ponto/${encodeURIComponent(C)}${path}`, { method: corpo ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', 'x-ponto-key': key }, body: corpo ? JSON.stringify(corpo) : undefined });
    const j = await r.json().catch(() => ({})) as T & { error?: string; motivo?: string };
    if (r.status === 403) setMorto(j.error ?? 'Sem acesso');
    if (!r.ok) throw Object.assign(new Error(j.error ?? 'Tente de novo'), { status: r.status, motivo: j.motivo });
    return j as T;
  }, [C, key]);
  const mostra = useCallback((t: NonNullable<Tela>) => { window.clearTimeout(some.current); setTela(t); nova.current = t.k === 'nova' ? t.chip : ''; some.current = window.setTimeout(() => { setTela(null); nova.current = ''; }, TEMPO[t.k]); }, []);

  const lerFila = useCallback((): Lida[] => { try { return JSON.parse(localStorage.getItem(FILA) ?? '[]') as Lida[]; } catch { return []; } }, [FILA]);
  const gravaFila = useCallback((q: Lida[]) => { try { localStorage.setItem(FILA, JSON.stringify(q)); } catch { /* modo privado */ } setFila(q.length); }, [FILA]);
  const semRede = (e: unknown) => { const s = (e as { status?: number }).status; return s === undefined || s >= 500 || s === 429; };
  const enviando = useRef(false);
  const envia = useCallback(async () => {
    if (enviando.current) return; enviando.current = true;
    try { for (let q = lerFila(); q.length; q = lerFila()) { try { await req('/ler', q[0]); } catch (e) { if (semRede(e)) return; } gravaFila(lerFila().slice(1)); } } finally { enviando.current = false; }
  }, [gravaFila, lerFila, req]);

  const passa = useCallback((lido: string, chip?: string) => {
    if (!ligado.current || !lido.trim()) return;
    // Pulseira encostada no leitor manda o mesmo número várias vezes.
    if (ultima.current.t === lido && Date.now() - ultima.current.at < 4000) return;
    ultima.current = { t: lido, at: Date.now() };
    // Pulseira nova no leitor USB: o QR Code dela ensina de quem é o chip.
    const l: Lida = { lido, chip: chip ?? (nova.current && bandCodeFrom(lido) ? nova.current : undefined) }, at = new Date().toISOString();
    vez.current = vez.current.then(async () => {
      try { const r = await req<Passou>('/ler', l); tocar('leitura_ok', { sempre: true }); mostra({ k: 'ok', r }); void envia(); }
      catch (e) {
        if (semRede(e)) { gravaFila([...lerFila(), { ...l, at }]); tocar('leitura_ok', { sempre: true }); mostra({ k: 'guardada' }); return; }
        tocar('leitura_erro', { sempre: true });
        if ((e as { motivo?: string }).motivo === 'nova' && !nova.current) mostra({ k: 'nova', chip: lido }); else mostra({ k: 'erro', msg: (e as Error).message });
      }
    });
  }, [envia, gravaFila, lerFila, mostra, req]);
  const nfc = useNfc(passa), camera = useQrCamera(passa, 'user');

  useEffect(() => {
    let vivo = true;
    const olha = () => { req<{ escola: string; entrada: boolean }>('').then(r => { if (vivo) { setEscola(r.escola); setEntrada(r.entrada); setMorto(''); } }).catch(() => {}); void envia(); };
    const relogio = () => setHora(new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Bahia' }).format(new Date()));
    setFila(lerFila().length); olha(); relogio(); const a = window.setInterval(olha, 60_000), b = window.setInterval(relogio, 5000); window.addEventListener('online', olha);
    return () => { vivo = false; window.clearInterval(a); window.clearInterval(b); window.removeEventListener('online', olha); };
  }, [envia, lerFila, req]);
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
  return <div className={`pt ${tela ? `pt-${tela.k}` : ''}`} data-testid="ponto" data-modo={modo}>{topo}
    <div className={`pt-cam ${camera.on && (tela?.k === 'nova' || !tela) ? 'on' : ''}`}><video ref={camera.video} playsInline muted /></div>
    <div className="pt-meio" aria-live="assertive">
      {tela?.k === 'ok' ? <div className="pt-foto" key={tela.r.id + tela.r.time} data-testid="ponto-ok"><Face kid={{ id: tela.r.id, name: tela.r.name, photoUrl: tela.r.photoUrl } as Parameters<typeof Face>[0]['kid']} size={230} /><em><Check size={40} strokeWidth={3.4} /></em><h1>{tela.r.tipo === 'entrada' ? 'Oi' : 'Tchau'}, {tela.r.name}!</h1><p>{tela.r.repeated ? `Já passou às ${tela.r.time}` : `${tela.r.time} · sua família já sabe`}</p></div>
        : tela?.k === 'guardada' ? <div className="pt-foto" data-testid="ponto-guardada"><span className="pt-anel ok"><Check size={74} strokeWidth={3} /></span><h1>Pode passar!</h1><p>Sem internet. O aviso sai quando ela voltar.</p></div>
        : tela?.k === 'erro' ? <div className="pt-foto" data-testid="ponto-erro"><h1>Encoste de novo</h1><p>{tela.msg}</p></div>
        : tela?.k === 'nova' ? <div className="pt-foto pt-baixo" data-testid="ponto-nova"><h1>Mostre o QR Code</h1><p>É só na primeira vez desta pulseira.</p></div>
        : modo === 'camera' ? <div className="pt-baixo"><h1>Mostre a pulseira</h1><p>{camera.error || 'O QR Code virado para a câmera'}</p></div>
        : <><span className="pt-anel" aria-hidden="true"><i /><i /><i /><Nfc size={84} strokeWidth={1.7} /></span><h1>Encoste a pulseira</h1><p>{entrada ? 'Na chegada e na saída' : 'Antes de sair'}</p></>}
    </div>
    <footer className="pt-pe"><span>{escola}</span>{fila > 0 && <span data-testid="ponto-fila"><WifiOff size={16} />{fila} {fila === 1 ? 'aviso guardado' : 'avisos guardados'}</span>}</footer>
  </div>;
}
