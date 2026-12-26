import { useEffect, useState } from 'react';
import { Megaphone, X } from 'lucide-react';
import { api } from '@/trajeto';
import '@/recado.css';
type R = { id: number; titulo: string; texto: string };
const lidos = (): number[] => { try { return JSON.parse(localStorage.getItem('elo.recados') ?? '[]'); } catch { return []; } };
/** Recado do ELO dentro do painel e do app do motorista. A pessoa fecha e ele não volta. */
export function Recado({ url }: { url: string }) {
  const [l, setL] = useState<R[]>([]);
  useEffect(() => { api<{ recados: R[] }>(url).then(d => { const f = lidos(); setL(d.recados.filter(x => !f.includes(x.id))); }).catch(() => undefined); }, [url]);
  const r = l[0]; if (!r) return null;
  const fecha = () => { try { localStorage.setItem('elo.recados', JSON.stringify([...lidos(), r.id].slice(-60))); } catch { /* modo privado */ } setL(l.slice(1)); };
  return <div className="recado" role="status" data-testid="recado"><i><Megaphone size={18} /></i><div><b>{r.titulo}</b><p>{r.texto}</p></div><button type="button" onClick={fecha} aria-label="Fechar recado"><X size={18} /></button></div>;
}
