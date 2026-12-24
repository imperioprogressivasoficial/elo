import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Camera, Check, Keyboard, Nfc, QrCode, X } from 'lucide-react';
import { Face } from '@/trajeto';
import type { Flash, ScanResult } from '@/driver';

type Props = {
  camera: { video: React.RefObject<HTMLVideoElement | null>; on: boolean; error: string; start: () => Promise<void>; stop: () => void };
  nfc: { on: boolean; error: string; stop: () => void }; hasNfc: boolean;
  modo: 'qr' | 'nfc'; ler: (m: 'qr' | 'nfc') => void; flash: Flash | null; ultimas: ScanResult[]; onCodigo: (c: string) => void; onClose: () => void;
};
/** Leitura da pulseira em tela cheia: câmera ou NFC, com as últimas leituras embaixo. */
export function Leitor({ camera, nfc, hasNfc, modo, ler, flash, ultimas, onCodigo, onClose }: Props) {
  const [digita, setDigita] = useState(false), [v, setV] = useState(''), liga = useRef(ler); liga.current = ler;
  useEffect(() => { const old = document.body.style.overflow; document.body.style.overflow = 'hidden'; liga.current(modo); const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', esc); return () => { document.body.style.overflow = old; window.removeEventListener('keydown', esc); }; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const erro = camera.error || nfc.error;
  return createPortal(<div className="lt" role="dialog" aria-modal="true" aria-label="Ler pulseira" data-testid="scan-box">
    <video ref={camera.video} playsInline muted className={camera.on ? '' : 'hidden'} />
    <div className="lt-t"><h2>Ler pulseira</h2><button onClick={onClose} aria-label="Fechar leitura" data-testid="leitor-fechar"><X size={22} /></button></div>
    <div className="lt-c">
      {modo === 'qr' ? <span className={`lt-q ${camera.on ? 'on' : ''}`} aria-hidden="true"><i /><i /><i /><i />{camera.on ? <b /> : <QrCode size={56} strokeWidth={1.5} />}</span>
        : <span className="lt-n" aria-hidden="true"><i /><i /><i /><img src="/objetos/pulseira.webp" alt="" /></span>}
      <p className="lt-d" data-testid={modo === 'nfc' && !hasNfc ? 'nfc-iphone' : undefined}>{modo === 'qr' ? (camera.on ? 'Aponte para o QR Code da pulseira' : 'Libere a câmera para ler a pulseira') : hasNfc ? 'Encoste o celular na pulseira' : 'Encoste o topo do celular na pulseira e toque no aviso que aparecer'}</p>
      {modo === 'qr' && !camera.on && <button className="lt-b" onClick={() => ler('qr')} data-testid="button-start-scan"><Camera size={20} />Abrir a câmera</button>}
      {modo === 'nfc' && hasNfc && !nfc.on && <button className="lt-b" onClick={() => ler('nfc')} data-testid="button-start-nfc"><Nfc size={20} />Ligar o NFC</button>}
      {erro && <p className="lt-e" role="alert">{erro}</p>}
    </div>
    <div className="lt-p">
      {ultimas.length > 0 && <ul className="lt-u" aria-label="Últimas leituras">{ultimas.slice(0, 3).map((u, i) => <li key={`${u.childId}${u.time}${i}`}><Face kid={{ id: u.childId, name: u.name, photoUrl: u.photoUrl }} size={34} /><span><b>{u.name}</b><small>{u.type === 'board' ? 'Embarcou' : 'Desceu'} às {u.time}</small></span></li>)}</ul>}
      <div className="leitura" data-modo={modo} role="group" aria-label="Como ler a pulseira"><button type="button" aria-pressed={modo === 'qr'} onClick={() => ler('qr')} data-testid="leitura-qr"><QrCode size={18} />QR Code</button><button type="button" aria-pressed={modo === 'nfc'} onClick={() => ler('nfc')} data-testid="leitura-nfc"><Nfc size={18} />NFC</button></div>
      {digita ? <form className="lt-f" onSubmit={e => { e.preventDefault(); if (v.trim()) { onCodigo(v.trim()); setV(''); setDigita(false); } }}><input value={v} onChange={e => setV(e.target.value.toUpperCase())} placeholder="Código da pulseira" aria-label="Código da pulseira" maxLength={20} autoFocus data-testid="input-band-code" /><button data-testid="button-send-code">Registrar</button></form>
        : <button className="lt-k" onClick={() => setDigita(true)} data-testid="button-type-code"><Keyboard size={18} />Digitar o código</button>}
    </div>
    {flash?.kind === 'ok' && <div className={`scan-flash ${flash.result.type === 'board' ? 'scan-flash-board' : 'scan-flash-alight'}`} data-testid="scan-flash" role="status">
      <span className="relative"><Face kid={{ id: flash.result.childId, name: flash.result.name, photoUrl: flash.result.photoUrl }} size={108} /><span className="scan-check"><Check size={18} strokeWidth={3.2} /></span></span>
      <strong>{flash.result.repeated ? `${flash.result.name} já registrado` : `${flash.result.name} ${flash.result.type === 'board' ? 'embarcou' : 'desembarcou'}`}</strong>
      <small>{flash.result.repeated ? `Leitura das ${flash.result.time}` : `${flash.result.time} · os pais já foram avisados`}</small></div>}
    {flash?.kind === 'saved' && <div className="scan-flash scan-flash-saved" data-testid="scan-saved" role="status"><span className="grid h-16 w-16 place-items-center rounded-full bg-white/20"><Check size={30} strokeWidth={3} /></span><strong>Leitura guardada às {flash.time}</strong><small>Sem internet. Envia sozinha quando a conexão voltar.</small></div>}
    {flash?.kind === 'error' && <div className="scan-flash scan-flash-error" data-testid="scan-error" role="alert"><span className="grid h-16 w-16 place-items-center rounded-full bg-white/20"><X size={30} strokeWidth={3} /></span><strong>{flash.message}</strong><small>Confira a pulseira e aproxime de novo</small></div>}
  </div>, document.body);
}
