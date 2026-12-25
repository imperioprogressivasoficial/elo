import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, VideoOff } from 'lucide-react';
import { falta, leitorDeRosto, type Leitura, type Passo } from '@/rosto';
import { tocar } from '@/som';
import { api } from '@/trajeto';

const PEDE: Record<Passo, string> = { frente: 'Olhe para a câmera', esquerda: 'Vire o rosto para a esquerda', direita: 'Vire o rosto para a direita', perto: 'Aproxime o rosto' };
export type Rosto = { ver: string; path: string };
type Situacao = 'abrindo' | 'lendo' | 'mao' | 'sem-camera' | 'enviando';

/** Rosto ao vivo: a câmera acompanha os movimentos que o servidor sorteou e guarda uma foto de cada. */
export function RostoVivo({ base, onPronto, envia }: { base: string; envia: (b: Blob) => Promise<string>; onPronto: (fotos: Rosto[], sozinho: boolean) => void }) {
  const video = useRef<HTMLVideoElement>(null), [passos, setPassos] = useState<Passo[]>(['frente']), [n, setN] = useState(0), [dica, setDica] = useState(''), [sit, setSit] = useState<Situacao>('abrindo'), [erro, setErro] = useState(''), [vez, setVez] = useState(0);
  const fotos = useRef<{ blob: Blob; ver: string }[]>([]), sozinho = useRef(false), passo = useRef(0), lista = useRef<Passo[]>(['frente']), vivo = useRef(true);
  const fim = useCallback(async () => {
    setSit('enviando'); setErro('');
    try { const r: Rosto[] = []; for (const f of fotos.current) r.push({ ver: f.ver, path: await envia(f.blob) }); if (vivo.current) { tocar('sucesso'); onPronto(r, sozinho.current); } }
    catch (e) { if (vivo.current) setErro((e as Error).message || 'As fotos não chegaram. Tente de novo.'); }
  }, [envia, onPronto]);
  const bate = useCallback(async () => {
    const v = video.current; if (!v?.videoWidth) return false;
    const k = Math.min(1, 1100 / Math.max(v.videoWidth, v.videoHeight)), c = document.createElement('canvas'); c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k); c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob | null>(r => c.toBlob(r, 'image/jpeg', .88)); if (!blob) return false;
    fotos.current.push({ blob, ver: c.toDataURL('image/jpeg', .7) }); passo.current++; setN(passo.current); setDica('');
    if (passo.current >= lista.current.length) { void fim(); return true; }
    tocar('toque'); return false;
  }, [fim]);

  useEffect(() => {
    vivo.current = true; let fluxo: MediaStream | null = null, relogio = 0, ultima = Date.now(), firme = 0, base0 = .4;
    fotos.current = []; passo.current = 0; sozinho.current = false; setN(0); setErro(''); setSit('abrindo');
    (async () => {
      try {
        fluxo = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 960 } }, audio: false });
        if (!vivo.current) { fluxo.getTracks().forEach(t => t.stop()); return; }
        const v = video.current!; v.srcObject = fluxo; await v.play().catch(() => undefined);
      } catch { setSit('sem-camera'); return; }
      try { const d = await api<{ passos: Passo[] }>(`${base}/identidade/desafio`, { method: 'POST', body: '{}' }); lista.current = d.passos; setPassos(d.passos); }
      catch (e) { setErro((e as Error).message); return; }
      const naMao = () => { if (vivo.current && passo.current < lista.current.length) { sozinho.current = true; setSit('mao'); setDica(''); } };
      const prazo = window.setTimeout(naMao, 25_000);
      let le: (v: HTMLVideoElement) => Promise<Leitura | null>;
      try { le = await leitorDeRosto(); } catch { window.clearTimeout(prazo); naMao(); return; }
      window.clearTimeout(prazo); if (!vivo.current || sozinho.current) return;
      setSit('lendo'); ultima = Date.now();
      const olha = async () => {
        if (!vivo.current || sozinho.current || passo.current >= lista.current.length) return;
        const p = lista.current[passo.current]; let l: Leitura | null = null;
        try { l = await le(video.current!); } catch { naMao(); return; }
        if (!vivo.current) return;
        const f = falta(p, l, base0); setDica(f);
        if (f) firme = 0; else if (++firme >= 3) { firme = 0; if (p === 'frente') base0 = l!.tamanho; ultima = Date.now(); if (await bate()) return; await new Promise(r => setTimeout(r, 450)); }
        // 45 segundos sem conseguir ler o mesmo movimento: a pessoa tira no botão e quem confere fica sabendo.
        if (Date.now() - ultima > 45_000) { naMao(); return; }
        relogio = window.setTimeout(() => void olha(), 90);
      };
      void olha();
    })();
    return () => { vivo.current = false; window.clearTimeout(relogio); fluxo?.getTracks().forEach(t => t.stop()); };
  }, [vez, base]); // eslint-disable-line react-hooks/exhaustive-deps

  if (sit === 'sem-camera') return <div className="rv-sem" data-testid="rosto-sem-camera"><VideoOff size={34} /><b>A câmera está bloqueada</b><p>Libere a câmera para o ELO nas configurações do aparelho e toque em tentar de novo.</p><button type="button" className="fol-b" onClick={() => setVez(v => v + 1)}>Tentar de novo</button></div>;
  const p = passos[Math.min(n, passos.length - 1)], feito = n >= passos.length && sit !== 'abrindo', pede = sit === 'abrindo' ? 'Abrindo a câmera' : feito ? 'Pronto' : PEDE[p];
  return <div className="rv" data-testid="rosto-vivo" data-sit={sit} data-passo={feito ? 'fim' : p}>
    <div className={`rv-c ${dica || sit !== 'lendo' ? '' : 'ok'} ${p === 'perto' && !feito ? 'perto' : ''}`}>
      <video ref={video} playsInline muted aria-label="Sua câmera" />
      <svg viewBox="0 0 100 100" aria-hidden="true">{passos.map((x, i) => { const g = 360 / passos.length, c = Math.PI * 97 / passos.length; return <circle key={x} cx="50" cy="50" r="48.5" className={i < n ? 'on' : ''} strokeDasharray={`${c - 3} 400`} transform={`rotate(${i * g - 88} 50 50)`} />; })}</svg>
      {!feito && p === 'esquerda' && sit !== 'abrindo' && <i className="rv-s e"><ArrowLeft size={30} strokeWidth={2.6} /></i>}{!feito && p === 'direita' && sit !== 'abrindo' && <i className="rv-s d"><ArrowRight size={30} strokeWidth={2.6} /></i>}
      {feito && <i className="rv-ok"><Check size={52} strokeWidth={3} /></i>}
    </div>
    <div className="rv-t" role="status" aria-live="polite"><b key={pede}>{pede}</b><span>{erro || (sit === 'enviando' ? 'Guardando as fotos…' : sit === 'mao' ? 'Faça o movimento e toque no botão' : sit === 'abrindo' ? 'Fique em um lugar claro' : dica || 'Segure assim')}</span></div>
    {sit === 'mao' && !feito && <button type="button" className="fol-b" onClick={() => void bate()} data-testid="rosto-mao">Tirar foto</button>}
    {erro && <button type="button" className="fol-b" onClick={() => (feito ? void fim() : setVez(v => v + 1))}>Tentar de novo</button>}
  </div>;
}
