import { Camera, Nfc, QrCode, X } from 'lucide-react';
import { useState } from 'react';
import { useQrCamera } from '@/camera-qr';
import { nfcSupported, useNfc } from '@/nfc';
import './motorista.css';

/** Leitor da pulseira para a escola: a pessoa escolhe QR Code (câmera) ou NFC. */
export function LerPulseira({ onCode }: { onCode: (text: string) => void }) {
  const camera = useQrCamera(onCode), nfc = useNfc(onCode);
  const [tem] = useState(nfcSupported);
  const [modo, setModo] = useState<'qr' | 'nfc'>('qr');
  const ler = (m: 'qr' | 'nfc') => { setModo(m); if (m === 'qr') { nfc.stop(); if (!camera.on) void camera.start(); } else { camera.stop(); if (tem && !nfc.on) void nfc.start(); } };
  return <div data-testid="ler-pulseira">
    <div className="leitura" data-modo={modo} role="group" aria-label="Como ler a pulseira"><button type="button" aria-pressed={modo === 'qr'} onClick={() => ler('qr')} data-testid="escola-qr"><QrCode size={18} />QR Code</button><button type="button" aria-pressed={modo === 'nfc'} onClick={() => ler('nfc')} data-testid="escola-nfc"><Nfc size={18} />NFC</button></div>
    <div className="scan-box">
      <video ref={camera.video} playsInline muted className={camera.on ? 'block' : 'hidden'} />
      {!camera.on && <div className="scan-idle" aria-hidden="true"><span className="nfc-rings"><i /><i /><i />{modo === 'nfc' ? <Nfc size={44} strokeWidth={1.8} /> : <QrCode size={44} strokeWidth={1.8} />}</span></div>}
      {camera.on && <><span className="scan-frame" aria-hidden="true"><i /><i /><i /><i /><b className="scan-line" /></span><button type="button" onClick={camera.stop} className="scan-close" aria-label="Fechar câmera"><X size={18} /></button><p className="scan-hint">Aponte para o QR Code da pulseira</p></>}
      {!camera.on && (modo === 'nfc' ? <p className="scan-hint px-5">{nfc.on ? 'Encoste o celular na pulseira' : tem ? 'Toque em NFC para começar' : 'Encoste o topo do celular na pulseira e toque no aviso que aparecer'}</p>
        : <div className="scan-ctas"><button type="button" onClick={() => ler('qr')} className="scan-cta" data-testid="escola-ler"><Camera size={20} />Ler QR Code</button></div>)}
    </div>
    {(camera.error || nfc.error) && <p className="mt-2 text-[13.5px] font-medium text-destructive">{camera.error || nfc.error}</p>}
  </div>;
}
