import { useCallback, useEffect, useRef, useState } from 'react';

type Detector = { detect: (source: CanvasImageSource) => Promise<{ rawValue: string }[]> };
type DetectorCtor = { new (options: { formats: string[] }): Detector; getSupportedFormats?: () => Promise<string[]> };

type JsQR = typeof import('jsqr').default;
let pedido: Promise<JsQR | null> | null = null;
const leitor = () => (pedido ??= import('jsqr').then(m => m.default, () => { pedido = null; return null; }));

/** Câmera traseira lendo QR Code: usa o leitor nativo do aparelho quando existe e o jsQR nos demais (iPhone). */
export function useQrCamera(onCode: (text: string) => void, lado: 'environment' | 'user' = 'environment') {
  const video = useRef<HTMLVideoElement | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const timer = useRef<number | null>(null);
  const lastHit = useRef({ text: '', at: 0 });
  const [on, setOn] = useState(false);
  const [error, setError] = useState('');

  // O leitor do iPhone vem junto com a tela, para funcionar mesmo se o sinal cair depois.
  useEffect(() => { void leitor(); }, []);
  const vez = useRef(0);
  const stop = useCallback(() => {
    vez.current++;
    if (timer.current !== null) window.clearInterval(timer.current);
    timer.current = null;
    stream.current?.getTracks().forEach(track => track.stop());
    stream.current = null;
    setOn(false);
  }, []);

  const start = useCallback(async () => {
    setError('');
    if (!navigator.mediaDevices?.getUserMedia) { setError('Este aparelho não libera a câmera pelo navegador'); return; }
    const minha = ++vez.current;
    try {
      const aberta = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: lado }, width: { ideal: 1280 } }, audio: false });
      // Fechou o leitor enquanto a câmera abria: desliga na hora.
      if (minha !== vez.current) { aberta.getTracks().forEach(track => track.stop()); return; }
      stream.current = aberta;
    } catch {
      if (minha !== vez.current) return;
      setError('Permita o uso da câmera para ler as pulseiras');
      return;
    }
    setOn(true);
    const el = video.current;
    if (!el) return;
    el.srcObject = stream.current;
    await el.play().catch(() => undefined);
    const Native = (window as unknown as { BarcodeDetector?: DetectorCtor }).BarcodeDetector;
    let detector: Detector | null = null;
    if (Native) {
      const formats = (await Native.getSupportedFormats?.().catch(() => [])) ?? [];
      if (formats.includes('qr_code')) detector = new Native({ formats: ['qr_code'] });
    }
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    let busy = false;
    timer.current = window.setInterval(async () => {
      if (busy || !el.videoWidth) return;
      busy = true;
      try {
        let text = '';
        if (detector) {
          text = (await detector.detect(el))[0]?.rawValue ?? '';
        } else if (ctx) {
          const w = 480;
          const h = Math.round((el.videoHeight / el.videoWidth) * w);
          canvas.width = w;
          canvas.height = h;
          ctx.drawImage(el, 0, 0, w, h);
          text = (await leitor())?.(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' })?.data ?? '';
        }
        // A mesma pulseira na frente da câmera não conta duas vezes seguidas.
        if (text && (text !== lastHit.current.text || Date.now() - lastHit.current.at > 4000)) {
          lastHit.current = { text, at: Date.now() };
          onCode(text);
        }
      } catch { /* quadro ilegível */ }
      busy = false;
    }, 220);
  }, [onCode, lado]);

  useEffect(() => stop, [stop]);
  return { video, on, error, start, stop };
}
