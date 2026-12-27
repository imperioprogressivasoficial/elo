import { useEffect, useState } from 'react';
import type { NotaPublica } from '@/nota';
import { api } from '@/trajeto';
import type { Veiculo } from '@/veiculo';

/** O que a família vê de quem convidou. */
export type Convite = { code: string; ref: string | null; motorista: string; foto: string | null; tipo: Veiculo; cor?: string | null; modelo: string | null; placa: string | null; empresa: string | null; verificado: boolean; analise?: boolean; nota: NotaPublica; precos: { primeiro: number; mensal: number } };
/** Fica no aparelho até a família terminar: criar a conta no meio do caminho não perde o convite. */
type Guardado = { code: string; motorista: string; segue?: boolean; em: number };
const KEY = 'elo.convite', VALE = 30 * 86_400_000;

export function convitePendente(): Guardado | null {
  try { const c = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Guardado | null; return c && Date.now() - c.em < VALE ? c : null; } catch { return null; }
}
const grava = (c: Guardado) => { try { localStorage.setItem(KEY, JSON.stringify(c)); } catch { /* modo privado */ } };
export const guardaConvite = (c: Convite) => { grava({ code: c.code, motorista: c.motorista, em: Date.now() }); try { if (c.ref) localStorage.setItem('elo.ref', c.ref); } catch { /* modo privado */ } };
export const esqueceConvite = () => { try { localStorage.removeItem(KEY); } catch { /* modo privado */ } };
/** A pessoa saiu do convite para entrar na conta. */
export const segueConvite = () => { const c = convitePendente(); if (c) grava({ ...c, segue: true }); };
export function retomaConvite() { const c = convitePendente(); if (!c?.segue) return null; grava({ ...c, segue: false }); return c.code; }

export function useConvite(code?: string) {
  const [c, setC] = useState<Convite | null>(null);
  useEffect(() => { if (code) api<Convite>(`/convite/${code}`).then(setC).catch(() => setC(null)); }, [code]);
  return c;
}

/** Campo do código: aceita as 6 letras digitadas ou o link inteiro do convite colado. */
export const leCodigo = (t: string) => (t.match(/\/(?:convite|motorista)\/([a-z0-9]{6})/i)?.[1] ?? t.replace(/^https?:\/\/\S*/i, '')).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);

/** Link que a escola manda aos pais (/cadastro?escola=CÓDIGO). Fica no aparelho até a conta ser criada e conta para a escola na compra. */
export function escolaConvidou(): string | undefined {
  try {
    const q = (new URLSearchParams(window.location.search).get('escola') ?? '').toUpperCase();
    if (/^[A-Z0-9]{6}$/.test(q)) { localStorage.setItem('elo.escola.pais', q); if (!localStorage.getItem('elo.ref')) localStorage.setItem('elo.ref', q); return q; }
    return localStorage.getItem('elo.escola.pais') ?? undefined;
  } catch { return undefined; }
}
