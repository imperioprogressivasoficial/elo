import { DoorOpen } from 'lucide-react';
import { Passou } from '@/passou';
import { api } from '@/trajeto';

type ExitResult = { ok: boolean; name: string; time: string; pickedUpBy: string | null };
export type ExitPeople = { name: string; role?: string | null }[];

/** Quem recebeu este acesso registra a saída da criança e a família é avisada na hora. */
export function SchoolExit({ token, childName, people }: { token: string; childName: string; people: ExitPeople }) {
  return <section className="rounded-[22px] border border-border bg-card p-5" data-testid="school-exit">
    <div className="mb-4 flex items-center gap-3"><span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#0f8f80] text-white"><DoorOpen size={21} /></span><div><h2 className="text-[19px] font-bold tracking-[-.02em]">Saída da escola</h2><p className="text-[14.5px] text-muted-foreground">A família recebe o aviso na hora, com o horário.</p></div></div>
    <Passou nome={childName} quem={people.map(p => ({ nome: p.name, sub: p.role }))} marca={async (_, com) => { const r = await api<ExitResult>(`/access/${token}/exit`, { method: 'POST', body: JSON.stringify({ pickedUpBy: com }) }); return `Saiu às ${r.time}${r.pickedUpBy ? ` com ${r.pickedUpBy}` : ''}. Os pais já foram avisados.`; }} />
  </section>;
}
