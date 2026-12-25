import { useCallback, useEffect, useRef, useState } from 'react';

/** Leitura NFC pelo navegador (Chrome no Android). No iPhone o próprio sistema lê a pulseira e abre o link /p/CÓDIGO. */
type NdefRecord = { recordType: string; data?: DataView; encoding?: string };
type NdefReaderLike = { scan: (o?: { signal?: AbortSignal }) => Promise<void>; onreading: ((e: { serialNumber: string; message: { records: NdefRecord[] } }) => void) | null; onreadingerror: (() => void) | null };
export const nfcSupported = () => typeof window !== 'undefined' && 'NDEFReader' in window;
export function useNfc(onRead: (text: string, chip?: string) => void) {
  const [on, setOn] = useState(false);
  const [error, setError] = useState('');
  const abort = useRef<AbortController | null>(null);
  const lastRead = useRef({ text: '', at: 0 });
  const stop = useCallback(() => { abort.current?.abort(); abort.current = null; setOn(false); }, []);
  const start = useCallback(async () => {
    setError('');
    try {
      const Reader = (window as unknown as { NDEFReader: new () => NdefReaderLike }).NDEFReader;
      const reader = new Reader();
      const ctrl = new AbortController(); abort.current = ctrl;
      await reader.scan({ signal: ctrl.signal });
      reader.onreading = e => {
        const texts = e.message.records.map(r => {
          if (!r.data) return '';
          try { return new TextDecoder(r.encoding || 'utf-8').decode(r.data); } catch { return ''; }
        }).filter(Boolean);
        const text = texts.join(' ') || e.serialNumber;
        // O chip fica encostado: ignora a mesma pulseira lida de novo em menos de 4 s.
        if (text === lastRead.current.text && Date.now() - lastRead.current.at < 4000) return;
        lastRead.current = { text, at: Date.now() };
        onRead(text, e.serialNumber || undefined);
      };
      reader.onreadingerror = () => setError('Não deu para ler o chip. Encoste de novo, parado, por 1 segundo.');
      setOn(true);
    } catch (e) {
      const name = (e as { name?: string }).name;
      setError(name === 'NotAllowedError' ? 'Permita o NFC para este site e tente de novo.' : name === 'NotReadableError' ? 'Ligue o NFC nas configurações do celular.' : 'NFC indisponível neste aparelho. Use a câmera.');
      setOn(false);
    }
  }, [onRead]);
  useEffect(() => stop, [stop]);
  return { on, error, start, stop };
}

/** O chip e o QR guardam o link /p/CÓDIGO; o código é a última sequência de 8 letras e números. */
export function bandCodeFrom(text: string) {
  const hits = text.toUpperCase().match(/[A-Z0-9]{8}/g);
  return hits ? hits[hits.length - 1] : '';
}
