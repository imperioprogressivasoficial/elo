import { useEffect, useState } from 'react';
import { Check, Nfc } from 'lucide-react';
import { api, Face } from '@/trajeto';
import { LerPulseira } from '@/ler-pulseira';
import { bandCodeFrom } from '@/nfc';

type ExitResult = { ok: boolean; name: string; time: string; photoUrl: string | null; pickedUpBy: string | null };
export type ExitPeople = { name: string; role?: string | null }[];

/** Celular da escola guardado: encostar na pulseira (link /p/CÓDIGO) registra a saída por este acesso. */
export const SCHOOL_KEY = 'elo.escola';

export async function registerExit(token: string, code: string, pickedUpBy: string) {
  return api<ExitResult>(`/access/${token}/exit`, { method: 'POST', body: JSON.stringify({ code, pickedUpBy }) });
}

export function SchoolExit({ token, childName, people }: { token: string; childName: string; people: ExitPeople }) {
  const [who, setWho] = useState('');
  const [result, setResult] = useState<ExitResult | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { try { localStorage.setItem(SCHOOL_KEY, token); } catch { /* modo privado */ } }, [token]);
  const send = async (text: string) => {
    const code = bandCodeFrom(text);
    if (!code) return;
    setError('');
    try { setResult(await registerExit(token, code, who)); }
    catch (e) { setError((e as Error).message); }
  };

  return <section className="rounded-[22px] border border-[#bfeae4] bg-[linear-gradient(160deg,#effbf9,#ffffff)] p-5" data-testid="school-exit">
    <div className="flex items-center gap-3"><span className="grid h-11 w-11 place-items-center rounded-full bg-[#0f8f80] text-white"><Nfc size={22} /></span><div><h2 className="font-display text-xl font-bold">Saída pela pulseira</h2><p className="text-xs text-muted-foreground">A família recebe o aviso na hora, com o horário.</p></div></div>
    {result ? <div className="mt-4 flex flex-col items-center gap-2 rounded-2xl bg-[radial-gradient(120%_90%_at_50%_0%,#2fe3cd,#0a8f83)] p-6 text-center text-white" data-testid="exit-ok">
      <span className="relative"><Face kid={{ id: 0, name: result.name, photoUrl: result.photoUrl }} size={80} /><span className="scan-check"><Check size={16} strokeWidth={3.2} /></span></span>
      <strong className="mt-2 font-display text-[22px]">{result.name} saiu às {result.time}</strong>
      {result.pickedUpBy && <small className="text-[14px] opacity-90">Com {result.pickedUpBy}</small>}
      <small className="text-[13px] opacity-85">Os pais já foram avisados</small>
      <button onClick={() => setResult(null)} className="mt-2 rounded-full bg-white/20 px-4 py-2 text-[13px] font-semibold">Registrar outra</button>
    </div> : <>
      <label className="mt-4 block text-[13px] font-semibold text-muted-foreground" htmlFor="exit-who">Saiu com</label>
      <select id="exit-who" value={who} onChange={e => setWho(e.target.value)} className="mt-1.5 w-full rounded-xl border border-border bg-card px-3 py-2.5 text-[15px]" data-testid="select-exit-who">
        <option value="">Transporte escolar ou sozinho</option>
        {people.map(p => <option key={p.name} value={p.name}>{p.name}{p.role ? ` · ${p.role}` : ''}</option>)}
      </select>
      <div className="mt-4"><LerPulseira onCode={send} /></div>
    </>}
    {error && <p className="mt-3 text-[13.5px] font-semibold text-destructive" data-testid="exit-error">{error}</p>}
  </section>;
}
