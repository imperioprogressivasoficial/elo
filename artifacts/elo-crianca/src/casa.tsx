import { useEffect, useMemo, useState } from 'react';
import { Bath, BookOpen, Check, ChevronRight, CircleDot, ClipboardList, MessageCircle, Moon, Pill, Plus, Stethoscope, Trash2, Utensils, X, Bike, Pencil, UserRound } from 'lucide-react';
import { Face, type Kid } from '@/trajeto';
import { Button, Card, EmptyState, Field, LoadingPage, PageHeader, SectionTitle } from '@/components/elo-ui';

/* ---------- Tipos e API ---------- */

export type HomeItem = {
  day: string; taskId: number; childId: number; childName: string; title: string; notes: string; category: string; time: string;
  repeats: number[]; assigneeId: number | null; assigneeName: string | null; status: 'pending' | 'done' | 'skipped'; note: string;
  doneByName: string | null; doneAt: string | null;
};
type Person = { id: number; name: string; role: string; relationship: string };
type Agenda = { today: string; from: string; to: string; me: { id: number; caregiver: boolean }; children: Kid[]; people: Person[]; items: HomeItem[]; notes: { id: number; day: string; childId: number; childName: string; note: string; byName: string | null; time: string }[] };
type Task = { id: number; childId: number; title: string; notes: string; category: string; time: string; days: number[]; date: string | null; assigneeId: number | null };
type Member = { id: number; name: string; email: string; phone: string; relationship: string; role: string };

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${url}`, { credentials: 'include', headers: init?.body ? { 'Content-Type': 'application/json' } : undefined, ...init });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error || 'Não deu certo agora. Tente de novo.');
  return data as T;
}

export const CATEGORIES: { id: string; label: string; Icon: React.ElementType; tile: string }[] = [
  { id: 'refeicao', label: 'Refeição', Icon: Utensils, tile: 'tile-amber' },
  { id: 'banho', label: 'Banho', Icon: Bath, tile: 'tile-blue' },
  { id: 'sono', label: 'Sono', Icon: Moon, tile: 'tile-violet' },
  { id: 'remedio', label: 'Remédio', Icon: Pill, tile: 'tile-red' },
  { id: 'escola', label: 'Escola', Icon: BookOpen, tile: 'tile-teal' },
  { id: 'atividade', label: 'Atividade', Icon: Bike, tile: 'tile-green' },
  { id: 'consulta', label: 'Consulta', Icon: Stethoscope, tile: 'tile-coral' },
  { id: 'tarefa', label: 'Tarefa', Icon: ClipboardList, tile: 'tile-ink' },
  { id: 'outro', label: 'Outro', Icon: CircleDot, tile: 'tile-gray' },
];
const catOf = (id: string) => CATEGORIES.find(c => c.id === id) ?? CATEGORIES[CATEGORIES.length - 1];
const WEEK = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const CAREGIVER_ROLES = ['Babá', 'Cuidador(a)', 'Avó/Avô', 'Tio/Tia', 'Diarista', 'Motorista particular', 'Outro'];

/** Rotina pronta para começar (os pais ajustam depois). */
export const STARTER: { title: string; category: string; time: string }[] = [
  { title: 'Café da manhã', category: 'refeicao', time: '07:00' },
  { title: 'Lanche da manhã', category: 'refeicao', time: '09:30' },
  { title: 'Almoço', category: 'refeicao', time: '12:00' },
  { title: 'Soneca', category: 'sono', time: '13:30' },
  { title: 'Lanche da tarde', category: 'refeicao', time: '15:30' },
  { title: 'Banho', category: 'banho', time: '18:00' },
  { title: 'Jantar', category: 'refeicao', time: '19:00' },
  { title: 'Hora de dormir', category: 'sono', time: '20:30' },
];
export async function createStarterRoutine(childId: number) {
  for (const item of STARTER) await api('/casa/tarefas', { method: 'POST', body: JSON.stringify({ childId, ...item, days: [0, 1, 2, 3, 4, 5, 6] }) });
}
export async function addCaregiver(data: { name: string; email: string; phone: string; password: string; relationship: string }) {
  return api<Member>('/casa/equipe', { method: 'POST', body: JSON.stringify(data) });
}

function addDays(day: string, n: number) { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
const weekday = (day: string) => new Date(`${day}T12:00:00Z`).getUTCDay();
const period = (time: string) => (time < '12:00' ? 'Manhã' : time < '18:00' ? 'Tarde' : 'Noite');
const repeatText = (days: number[], date: string | null) => days.length === 7 ? 'Todo dia' : days.join() === '1,2,3,4,5' ? 'Dias úteis' : days.length ? days.map(d => WEEK[d]).join(', ') : date ? `Só em ${date.split('-').reverse().slice(0, 2).join('/')}` : '';

/* ---------- Peças ---------- */

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => { const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', esc); return () => window.removeEventListener('keydown', esc); }, [onClose]);
  return <div className="fixed inset-0 z-50 flex items-end justify-center bg-foreground/25 sm:items-center" onClick={onClose} role="dialog" aria-modal="true" aria-label={title}>
    <div style={{ background: 'hsl(var(--background))' }} className="sheet max-h-[92dvh] w-full max-w-[520px] overflow-y-auto rounded-t-[28px] p-5 pb-[max(20px,env(safe-area-inset-bottom))] sm:rounded-[28px]" onClick={e => e.stopPropagation()}>
      <div className="mb-4 flex items-center justify-between"><h2 className="text-[22px] font-bold tracking-[-.02em]">{title}</h2><button onClick={onClose} className="grid h-9 w-9 place-items-center rounded-full bg-foreground/[.07]" aria-label="Fechar"><X size={17} /></button></div>
      {children}
    </div>
  </div>;
}

function Chip({ on, onClick, children, testId }: { on: boolean; onClick: () => void; children: React.ReactNode; testId?: string }) {
  return <button type="button" onClick={onClick} className={`shrink-0 rounded-full px-3.5 py-2 text-[14px] font-semibold transition ${on ? 'bg-foreground text-background' : 'bg-foreground/[.06] text-foreground/70'}`} data-testid={testId}>{children}</button>;
}

function CatTile({ category, size = 40 }: { category: string; size?: number }) {
  const c = catOf(category);
  return <span className={`tile ${c.tile} shrink-0`} style={{ width: size, height: size }}><c.Icon size={size * 0.46} strokeWidth={2.1} /></span>;
}

/* ---------- Página ---------- */

export function CasaPage({ AppShell }: { AppShell: React.ComponentType<{ children: React.ReactNode }> }) {
  const [day, setDay] = useState('');
  const [kid, setKid] = useState(0);
  const [data, setData] = useState<Agenda | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [open, setOpen] = useState<HomeItem | null>(null);
  const [editing, setEditing] = useState<Task | 'new' | null>(null);
  const [noteOpen, setNoteOpen] = useState(false);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [team, setTeam] = useState<Member[] | null>(null);
  const [teamOpen, setTeamOpen] = useState(false);
  const [starting, setStarting] = useState(false);

  const flash = (text: string) => { setNotice(text); window.setTimeout(() => setNotice(''), 2600); };
  const load = async (target = day) => {
    try {
      const from = target || undefined;
      const res = await api<Agenda>(`/casa/agenda${from ? `?from=${from}&to=${from}` : ''}`);
      setData(res); setError('');
      if (!target) setDay(res.today);
      if (!res.me.caregiver) {
        setTasks(await api<Task[]>('/casa/tarefas'));
        setTeam(await api<Member[]>('/casa/equipe'));
      }
    } catch (e) { setError(e instanceof Error ? e.message : 'Erro'); }
  };
  useEffect(() => { void load(''); const t = window.setInterval(() => void load(), 20_000); return () => window.clearInterval(t); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (day) void load(day); }, [day]); // eslint-disable-line react-hooks/exhaustive-deps

  const items = useMemo(() => (data?.items ?? []).filter(i => !kid || i.childId === kid), [data, kid]);
  if (error && !data) return <AppShell><EmptyState title="Não deu para abrir a rotina" text={error} action={<Button onClick={() => void load()}>Tentar de novo</Button>} /></AppShell>;
  if (!data || !day) return <AppShell><LoadingPage /></AppShell>;

  const caregiver = data.me.caregiver;
  const me = data.people.find(p => p.id === data.me.id);
  const isToday = day === data.today;
  const future = day > data.today;
  const done = items.filter(i => i.status === 'done').length;
  const days = Array.from({ length: 7 }, (_, i) => addDays(data.today, i - 1));
  const groups = (['Manhã', 'Tarde', 'Noite'] as const).map(name => ({ name, list: items.filter(i => period(i.time) === name) })).filter(g => g.list.length);
  const notes = data.notes.filter(n => n.day === day && (!kid || n.childId === kid));

  const mark = async (item: HomeItem, status: 'done' | 'skipped' | 'undo', note = '') => {
    // Atualiza na hora; o servidor confirma em seguida.
    setData(d => d && { ...d, items: d.items.map(i => i.taskId === item.taskId && i.day === item.day ? { ...i, status: status === 'undo' ? 'pending' : status, note, doneByName: status === 'undo' ? null : me?.name ?? null, doneAt: status === 'undo' ? null : new Date().toTimeString().slice(0, 5) } : i) });
    try { await api(`/casa/tarefas/${item.taskId}/marcar`, { method: 'POST', body: JSON.stringify({ day: item.day, status, note }) }); if (status === 'done') flash('Marcado. Os pais já foram avisados.'); }
    catch (e) { flash(e instanceof Error ? e.message : 'Erro'); }
    void load();
  };

  const startRoutine = async () => {
    const target = kid || data.children[0]?.id;
    if (!target) return;
    setStarting(true);
    try { await createStarterRoutine(target); flash('Rotina criada. Ajuste o que quiser.'); await load(); } catch (e) { flash(e instanceof Error ? e.message : 'Erro'); } finally { setStarting(false); }
  };

  return <AppShell><div className="stagger" data-testid="casa-page">
    <PageHeader eyebrow={caregiver ? `olá, ${me?.name.split(' ')[0] ?? ''}` : 'rotina da casa'} title="Casa"
      description={caregiver ? 'Marque o que já foi feito. Os pais recebem o aviso na hora.' : 'Rotina, agenda e tarefas de quem cuida em casa. Cada item marcado chega para você.'}
      action={<div className="flex gap-2"><Button variant="ghost" className="!rounded-full bg-foreground/[.06]" onClick={() => setNoteOpen(true)} disabled={!data.children.length} data-testid="button-casa-note"><MessageCircle size={16} /> Recado</Button>{!caregiver && <Button className="!rounded-full" onClick={() => setEditing('new')} disabled={!data.children.length} data-testid="button-casa-new"><Plus size={17} /> Nova</Button>}</div>} />

    {!data.children.length ? <EmptyState title="Cadastre uma criança primeiro" text="A rotina da casa é montada por criança." action={<a href="/criancas" className="text-sm font-semibold text-primary">Ir para crianças</a>} /> : <>
      <div className="-mx-5 mb-4 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none]" data-testid="casa-days">
        {days.map(d => { const on = d === day; const label = d === data.today ? 'Hoje' : d === addDays(data.today, -1) ? 'Ontem' : d === addDays(data.today, 1) ? 'Amanhã' : WEEK[weekday(d)]; return <button key={d} onClick={() => setDay(d)} className={`flex min-w-[62px] shrink-0 flex-col items-center rounded-[18px] px-2 py-2.5 transition ${on ? 'bg-foreground text-background shadow-lg' : 'bg-card text-foreground/70 shadow-[0_1px_2px_rgba(11,31,30,.06)]'}`} data-testid={`casa-day-${d}`}><span className="text-[11.5px] font-semibold">{label}</span><span className="text-[20px] font-bold tabular-nums leading-tight">{Number(d.slice(8))}</span></button>; })}
      </div>

      {data.children.length > 1 && <div className="mb-5 flex gap-1 overflow-x-auto rounded-full bg-foreground/[.06] p-1 [scrollbar-width:none] sm:w-fit">
        <button onClick={() => setKid(0)} className={`shrink-0 rounded-full px-4 py-1.5 text-[15px] font-semibold ${!kid ? 'bg-card shadow' : 'text-foreground/60'}`}>Todas</button>
        {data.children.map(c => <button key={c.id} onClick={() => setKid(c.id)} className={`flex shrink-0 items-center gap-2 rounded-full py-1 pl-1 pr-3.5 text-[15px] font-semibold ${kid === c.id ? 'bg-card shadow' : 'text-foreground/60'}`} data-testid={`casa-kid-${c.id}`}><Face kid={c} size={28} />{c.name}</button>)}
      </div>}

      {items.length > 0 && <Card className="mb-5 !p-4"><div className="flex items-center justify-between gap-3"><div><p className="text-[13px] font-semibold uppercase tracking-[.04em] text-muted-foreground">{isToday ? 'Hoje' : future ? 'Programado' : 'Nesse dia'}</p><p className="text-[22px] font-bold tracking-[-.02em]" data-testid="casa-progress">{done} de {items.length} feitas</p></div><div className="relative h-14 w-14"><svg viewBox="0 0 36 36" className="h-14 w-14 -rotate-90"><circle cx="18" cy="18" r="15.5" fill="none" stroke="rgba(11,31,30,.08)" strokeWidth="4" /><circle cx="18" cy="18" r="15.5" fill="none" stroke="#0f9a88" strokeWidth="4" strokeLinecap="round" strokeDasharray={`${(done / items.length) * 97.4} 97.4`} className="transition-all duration-500" /></svg><span className="absolute inset-0 grid place-items-center text-[13px] font-bold tabular-nums">{Math.round((done / items.length) * 100)}%</span></div></div></Card>}

      {groups.length ? <div className="space-y-6">{groups.map(g => <section key={g.name}>
        <h2 className="mb-2 px-1 text-[13px] font-semibold uppercase tracking-[.04em] text-muted-foreground">{g.name}</h2>
        <div className="group-ios">{g.list.map(item => <div key={`${item.taskId}-${item.day}`} className="flex items-center gap-3.5 px-4 py-3" data-testid={`casa-item-${item.taskId}`}>
          <CatTile category={item.category} />
          <button className="min-w-0 flex-1 text-left" onClick={() => setOpen(item)}>
            <p className={`text-[16px] font-semibold ${item.status === 'done' ? 'text-muted-foreground line-through decoration-foreground/30' : ''}`}>{item.title}</p>
            <p className="truncate text-[13px] text-muted-foreground">{item.status === 'done' ? `${item.doneByName ?? ''} · ${item.doneAt}${item.note ? ` · "${item.note}"` : ''}` : item.status === 'skipped' ? `Não deu${item.note ? ` · ${item.note}` : ''}` : [data.children.length > 1 && item.childName, item.assigneeName, item.notes].filter(Boolean).join(' · ') || repeatText(item.repeats, null)}</p>
          </button>
          <span className="text-[15px] font-semibold tabular-nums text-foreground/70">{item.time}</span>
          <button onClick={() => item.status === 'pending' ? void mark(item, 'done') : setOpen(item)} disabled={future} aria-label={item.status === 'done' ? 'Feito' : 'Marcar como feito'}
            className={`grid h-9 w-9 shrink-0 place-items-center rounded-full border-2 transition active:scale-90 disabled:opacity-30 ${item.status === 'done' ? 'border-[#0f9a88] bg-[#0f9a88] text-white' : item.status === 'skipped' ? 'border-[#e0322a]/40 text-[#e0322a]' : 'border-foreground/20 text-transparent hover:border-[#0f9a88]'}`} data-testid={`casa-check-${item.taskId}`}>
            {item.status === 'skipped' ? <X size={16} strokeWidth={3} /> : <Check size={17} strokeWidth={3} />}
          </button>
        </div>)}</div>
      </section>)}</div>
        : <EmptyState title={caregiver ? 'Nada marcado para esse dia' : 'Monte a rotina da casa'} text={caregiver ? 'Quando os pais criarem a rotina, ela aparece aqui.' : 'Comece com uma rotina pronta (refeições, soneca, banho, dormir) e ajuste os horários.'}
          action={!caregiver && <div className="flex flex-wrap justify-center gap-2"><Button onClick={() => void startRoutine()} disabled={starting} data-testid="button-casa-starter">{starting ? 'Criando...' : 'Usar rotina pronta'}</Button><Button variant="ghost" onClick={() => setEditing('new')}>Criar do zero</Button></div>} />}

      {notes.length > 0 && <section className="mt-6"><h2 className="mb-2 px-1 text-[13px] font-semibold uppercase tracking-[.04em] text-muted-foreground">Recados</h2><div className="group-ios">{notes.map(n => <div key={n.id} className="flex items-start gap-3 px-4 py-3" data-testid={`casa-note-${n.id}`}><span className="tile tile-teal !h-9 !w-9 shrink-0"><MessageCircle size={16} /></span><div className="min-w-0 flex-1"><p className="text-[15px] leading-snug">{n.note}</p><p className="mt-0.5 text-[12.5px] text-muted-foreground">{n.byName} · {n.childName} · {n.time}</p></div></div>)}</div></section>}

      {!caregiver && <section className="mt-8">
        <SectionTitle title="Quem cuida em casa" action={<button onClick={() => setTeamOpen(true)} className="text-sm font-semibold text-primary" data-testid="button-casa-team-add">Adicionar</button>} />
        <div className="group-ios">
          {(team ?? []).map(m => <div key={m.id} className="flex items-center gap-3 px-4 py-3" data-testid={`casa-team-${m.id}`}><span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-foreground/[.07] text-[15px] font-bold">{m.name.slice(0, 1)}</span><div className="min-w-0 flex-1"><p className="text-[16px] font-semibold">{m.name}</p><p className="truncate text-[13px] text-muted-foreground">{m.relationship} · {m.email}</p></div><button onClick={async () => { if (!window.confirm(`Tirar o acesso de ${m.name}?`)) return; await api(`/family/members/${m.id}`, { method: 'DELETE' }); flash('Acesso removido'); void load(); }} className="rounded-full p-2 text-muted-foreground hover:bg-destructive/10 hover:text-destructive" aria-label={`Remover ${m.name}`}><Trash2 size={16} /></button></div>)}
          {!(team ?? []).length && <button onClick={() => setTeamOpen(true)} className="flex w-full items-center gap-3 px-4 py-3.5 text-left"><span className="tile tile-blue !h-10 !w-10"><UserRound size={18} /></span><span className="min-w-0 flex-1"><strong className="block text-[16px] font-semibold">Dar acesso à babá ou cuidadora</strong><small className="block text-[13px] text-muted-foreground">Ela entra com e-mail e senha e marca a rotina</small></span><ChevronRight size={18} className="text-foreground/30" /></button>}
        </div>
        {tasks.length > 0 && <><div className="mt-7"><SectionTitle title="Toda a rotina" /></div><div className="group-ios">{tasks.map(t => <button key={t.id} onClick={() => setEditing(t)} className="flex w-full items-center gap-3 px-4 py-2.5 text-left" data-testid={`casa-task-${t.id}`}><CatTile category={t.category} size={32} /><span className="min-w-0 flex-1"><strong className="block truncate text-[15px] font-semibold">{t.title}</strong><small className="block truncate text-[12.5px] text-muted-foreground">{data.children.length > 1 ? `${data.children.find(c => c.id === t.childId)?.name} · ` : ''}{repeatText(t.days, t.date)}{t.assigneeId ? ` · ${data.people.find(p => p.id === t.assigneeId)?.name ?? ''}` : ''}</small></span><span className="text-[14px] font-semibold tabular-nums text-foreground/60">{t.time}</span><Pencil size={15} className="text-foreground/30" /></button>)}</div></>}
      </section>}
    </>}

    {open && <ItemSheet item={open} caregiver={caregiver} future={future} onClose={() => setOpen(null)} onMark={(s, n) => { void mark(open, s, n); setOpen(null); }} onEdit={() => { const t = tasks.find(x => x.id === open.taskId); setOpen(null); if (t) setEditing(t); }} />}
    {editing && <TaskSheet task={editing === 'new' ? null : editing} childrenList={data.children} people={data.people} defaultKid={kid || data.children[0]?.id} day={day} onClose={() => setEditing(null)} onSaved={msg => { setEditing(null); flash(msg); void load(); }} />}
    {noteOpen && <NoteSheet childrenList={data.children} defaultKid={kid || data.children[0]?.id} onClose={() => setNoteOpen(false)} onSaved={() => { setNoteOpen(false); flash('Recado enviado aos pais'); void load(); }} />}
    {teamOpen && <TeamSheet onClose={() => setTeamOpen(false)} onSaved={name => { setTeamOpen(false); flash(`${name} já pode entrar no ELO`); void load(); }} />}
    {notice && <div className="fixed bottom-28 left-1/2 z-[60] -translate-x-1/2 whitespace-nowrap rounded-full bg-foreground px-4 py-3 text-sm font-semibold text-background shadow-xl" data-testid="casa-notice">{notice}</div>}
  </div></AppShell>;
}

function ItemSheet({ item, caregiver, future, onClose, onMark, onEdit }: { item: HomeItem; caregiver: boolean; future: boolean; onClose: () => void; onMark: (s: 'done' | 'skipped' | 'undo', note: string) => void; onEdit: () => void }) {
  const [note, setNote] = useState(item.note);
  return <Sheet title={item.title} onClose={onClose}>
    <div className="mb-4 flex items-center gap-3"><CatTile category={item.category} size={46} /><div><p className="text-[15px] font-semibold">{item.childName} · {item.time}</p><p className="text-[13px] text-muted-foreground">{repeatText(item.repeats, null) || 'Só nesse dia'}{item.assigneeName ? ` · ${item.assigneeName}` : ''}</p></div></div>
    {item.notes && <p className="mb-4 rounded-2xl bg-foreground/[.05] p-3 text-[15px] leading-relaxed">{item.notes}</p>}
    {item.status !== 'pending' && <p className="mb-4 rounded-2xl bg-[#0f9a88]/10 p-3 text-[14px] font-semibold text-[#0b7a6c]">{item.status === 'done' ? 'Feito' : 'Não deu'} · {item.doneByName} às {item.doneAt}</p>}
    {future ? <p className="text-[14px] text-muted-foreground">Esse dia ainda não chegou. Dá para marcar no dia.</p> : <>
      <Field label="Observação (opcional)" value={note} onChange={e => setNote(e.target.value)} placeholder="Ex.: comeu tudo, dormiu 1h" maxLength={300} data-testid="input-casa-item-note" />
      <div className="mt-4 grid grid-cols-2 gap-2"><Button onClick={() => onMark('done', note)} data-testid="button-casa-done"><Check size={16} /> Feito</Button><Button variant="ghost" className="bg-foreground/[.06]" onClick={() => onMark('skipped', note)} data-testid="button-casa-skip">Não deu</Button></div>
      {item.status !== 'pending' && <button onClick={() => onMark('undo', '')} className="mt-3 w-full py-2 text-[14px] font-semibold text-muted-foreground">Desfazer</button>}
    </>}
    {!caregiver && <button onClick={onEdit} className="mt-2 w-full py-2 text-[14px] font-semibold text-primary" data-testid="button-casa-edit">Editar tarefa</button>}
  </Sheet>;
}

function TaskSheet({ task, childrenList, people, defaultKid, day, onClose, onSaved }: { task: Task | null; childrenList: Kid[]; people: Person[]; defaultKid: number; day: string; onClose: () => void; onSaved: (msg: string) => void }) {
  const [form, setForm] = useState({ childId: task?.childId ?? defaultKid, title: task?.title ?? '', category: task?.category ?? 'refeicao', time: task?.time ?? '12:00', notes: task?.notes ?? '', assigneeId: task?.assigneeId ?? 0 });
  const [mode, setMode] = useState<'all' | 'week' | 'pick' | 'once'>(() => !task ? 'all' : !task.days.length ? 'once' : task.days.length === 7 ? 'all' : task.days.join() === '1,2,3,4,5' ? 'week' : 'pick');
  const [picked, setPicked] = useState<number[]>(task?.days.length ? task.days : [1, 2, 3, 4, 5]);
  const [date, setDate] = useState(task?.date ?? day);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true); setError('');
    const days = mode === 'all' ? [0, 1, 2, 3, 4, 5, 6] : mode === 'week' ? [1, 2, 3, 4, 5] : mode === 'pick' ? picked : [];
    const body = { ...form, assigneeId: form.assigneeId || null, days, date: mode === 'once' ? date : null };
    try {
      if (task) await api(`/casa/tarefas/${task.id}`, { method: 'PATCH', body: JSON.stringify(body) });
      else await api('/casa/tarefas', { method: 'POST', body: JSON.stringify(body) });
      onSaved(task ? 'Tarefa atualizada' : 'Tarefa criada');
    } catch (e) { setError(e instanceof Error ? e.message : 'Erro'); } finally { setBusy(false); }
  };
  const remove = async () => { if (!task || !window.confirm('Apagar esta tarefa de todos os dias?')) return; await api(`/casa/tarefas/${task.id}`, { method: 'DELETE' }); onSaved('Tarefa apagada'); };
  return <Sheet title={task ? 'Editar tarefa' : 'Nova tarefa'} onClose={onClose}>
    <div className="space-y-4">
      {childrenList.length > 1 && <div className="flex flex-wrap gap-2">{childrenList.map(c => <Chip key={c.id} on={form.childId === c.id} onClick={() => setForm({ ...form, childId: c.id })}>{c.name}</Chip>)}</div>}
      <Field label="O quê" value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder="Ex.: Almoço, Remédio da tosse, Natação" maxLength={80} data-testid="input-casa-title" />
      <div><span className="mb-1.5 block text-xs font-semibold text-foreground/75">Tipo</span><div className="grid grid-cols-3 gap-2">{CATEGORIES.map(c => <button key={c.id} type="button" onClick={() => setForm({ ...form, category: c.id })} className={`flex items-center gap-2 rounded-2xl p-2 text-left text-[13px] font-semibold transition ${form.category === c.id ? 'bg-foreground/[.08] ring-2 ring-foreground' : 'bg-foreground/[.04]'}`} data-testid={`casa-cat-${c.id}`}><CatTile category={c.id} size={28} />{c.label}</button>)}</div></div>
      <Field label="Horário" type="time" value={form.time} onChange={e => setForm({ ...form, time: e.target.value })} data-testid="input-casa-time" />
      <div><span className="mb-1.5 block text-xs font-semibold text-foreground/75">Quando</span><div className="flex flex-wrap gap-2"><Chip on={mode === 'all'} onClick={() => setMode('all')}>Todo dia</Chip><Chip on={mode === 'week'} onClick={() => setMode('week')}>Dias úteis</Chip><Chip on={mode === 'pick'} onClick={() => setMode('pick')}>Escolher dias</Chip><Chip on={mode === 'once'} onClick={() => setMode('once')} testId="casa-mode-once">Só uma data</Chip></div>
        {mode === 'pick' && <div className="mt-3 flex gap-1.5">{WEEK.map((w, i) => <button key={w} type="button" onClick={() => setPicked(p => p.includes(i) ? p.filter(x => x !== i) : [...p, i].sort())} className={`h-10 flex-1 rounded-xl text-[13px] font-bold ${picked.includes(i) ? 'bg-foreground text-background' : 'bg-foreground/[.06] text-foreground/60'}`}>{w}</button>)}</div>}
        {mode === 'once' && <div className="mt-3"><Field label="Data" type="date" value={date} onChange={e => setDate(e.target.value)} data-testid="input-casa-date" /></div>}
      </div>
      <label className="block"><span className="mb-1.5 block text-xs font-semibold text-foreground/75">Quem faz</span><select className="w-full rounded-xl border border-input bg-background px-3.5 py-3 text-sm" value={form.assigneeId} onChange={e => setForm({ ...form, assigneeId: Number(e.target.value) })} data-testid="select-casa-assignee"><option value={0}>Quem estiver com a criança</option>{people.map(p => <option key={p.id} value={p.id}>{p.name} · {p.relationship}</option>)}</select></label>
      <Field label="Como fazer (opcional)" value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} placeholder="Ex.: 5 ml depois do almoço" maxLength={500} data-testid="input-casa-notes" />
      {error && <p className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
      <Button className="w-full py-3.5" onClick={() => void save()} disabled={busy || form.title.trim().length < 2} data-testid="button-casa-save">{busy ? 'Salvando...' : task ? 'Salvar' : 'Criar tarefa'}</Button>
      {task && <button onClick={() => void remove()} className="w-full py-2 text-[14px] font-semibold text-destructive" data-testid="button-casa-delete">Apagar tarefa</button>}
    </div>
  </Sheet>;
}

function NoteSheet({ childrenList, defaultKid, onClose, onSaved }: { childrenList: Kid[]; defaultKid: number; onClose: () => void; onSaved: () => void }) {
  const [childId, setChildId] = useState(defaultKid);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const send = async () => { try { await api('/casa/recados', { method: 'POST', body: JSON.stringify({ childId, note }) }); onSaved(); } catch (e) { setError(e instanceof Error ? e.message : 'Erro'); } };
  return <Sheet title="Recado" onClose={onClose}>
    {childrenList.length > 1 && <div className="mb-4 flex flex-wrap gap-2">{childrenList.map(c => <Chip key={c.id} on={childId === c.id} onClick={() => setChildId(c.id)}>{c.name}</Chip>)}</div>}
    <label className="block"><span className="mb-1.5 block text-xs font-semibold text-foreground/75">O que aconteceu</span><textarea value={note} onChange={e => setNote(e.target.value)} rows={4} maxLength={500} placeholder="Ex.: Dormiu às 14h e acordou bem. Tomou o remédio às 15h." className="w-full rounded-xl border border-input bg-background px-3.5 py-3 text-[15px]" data-testid="input-casa-note" /></label>
    {error && <p className="mt-3 rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
    <Button className="mt-4 w-full py-3.5" onClick={() => void send()} disabled={note.trim().length < 2} data-testid="button-casa-note-send">Enviar aos pais</Button>
  </Sheet>;
}

export function CaregiverForm({ onSaved, submitLabel = 'Dar acesso' }: { onSaved: (name: string) => void; submitLabel?: string }) {
  const [form, setForm] = useState({ name: '', relationship: 'Babá', phone: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async () => { setBusy(true); setError(''); try { await addCaregiver(form); onSaved(form.name.split(' ')[0]); } catch (e) { setError(e instanceof Error ? e.message : 'Erro'); } finally { setBusy(false); } };
  return <div className="space-y-4">
    <div className="flex flex-wrap gap-2">{CAREGIVER_ROLES.map(r => <Chip key={r} on={form.relationship === r} onClick={() => setForm({ ...form, relationship: r })}>{r}</Chip>)}</div>
    <Field label="Nome" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Nome e sobrenome" data-testid="input-cg-name" />
    <div className="grid gap-4 sm:grid-cols-2"><Field label="Celular" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} placeholder="(71) 9..." inputMode="tel" data-testid="input-cg-phone" /><Field label="E-mail para entrar" type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} data-testid="input-cg-email" /></div>
    <Field label="Senha provisória" type="text" value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} placeholder="6 caracteres ou mais" data-testid="input-cg-password" />
    <p className="text-[13px] leading-relaxed text-muted-foreground">Ela vê a rotina, marca o que fez e manda recados. Não vê documentos nem compartilhamentos.</p>
    {error && <p className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
    <Button className="w-full py-3.5" onClick={() => void save()} disabled={busy || form.name.length < 2 || form.password.length < 6} data-testid="button-cg-save">{busy ? 'Salvando...' : submitLabel}</Button>
  </div>;
}

function TeamSheet({ onClose, onSaved }: { onClose: () => void; onSaved: (name: string) => void }) {
  return <Sheet title="Quem cuida em casa" onClose={onClose}><CaregiverForm onSaved={onSaved} /></Sheet>;
}
