import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarOff, Check, ChevronRight, X } from 'lucide-react';
import { getGetCurrentUserQueryKey, useGetCurrentUser } from '@workspace/api-client-react';
import { api, bahiaToday } from '@/trajeto';
import { useAtiva } from '@/ativa';

/* "Hoje não vai": o responsável avisa a falta com um toque e o motorista vê na lista do trajeto. */
export type Period = 'dia' | 'ida' | 'volta';
export type Absent = { period: Period; note: string | null; byName: string };
export type Falta = Absent & { date: string; seenAt: { date: string; time: string } | null };

const bahiaHour = () => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Bahia', hour: '2-digit', hourCycle: 'h23' }).format(new Date()));
/** Vale para o trajeto de agora: o sentido da van, quando se sabe; sem ele, de manhã é a ida e à tarde é a volta. */
export const absentNow = (a?: { period: Period } | null, sentido?: 'ida' | 'volta' | null) => !!a && (a.period === 'dia' || a.period === (sentido ?? (bahiaHour() < 12 ? 'ida' : 'volta')));
export const absentText = (a: { period: Period }) => (a.period === 'dia' ? 'Hoje não vai' : a.period === 'ida' ? 'Não vai na ida' : 'Não vai na volta');

const addDays = (day: string, n: number) => { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const shortDay = (day: string) => new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit', timeZone: 'UTC' }).format(new Date(`${day}T12:00:00Z`));
const whenText = (day: string) => (day === bahiaToday() ? 'hoje' : day === addDays(bahiaToday(), 1) ? 'amanhã' : shortDay(day));
const periodText = (p: Period) => (p === 'ida' ? ' na ida' : p === 'volta' ? ' na volta' : '');

export function useFaltas(childId: number | null) {
  const [data, setData] = useState<{ childId: number; driverName: string | null; items: Falta[] } | null>(null);
  const ativa = useAtiva();
  const load = useCallback(async () => {
    if (!childId) return;
    try { const r = await api<{ driverName: string | null; items: Falta[] }>(`/children/${childId}/faltas`); setData({ childId, ...r }); } catch { /* mantém o último estado */ }
  }, [childId]);
  useEffect(() => { if (!ativa) return; load(); const t = setInterval(load, 20_000); return () => clearInterval(t); }, [load, ativa]);
  const current = data && data.childId === childId ? data : null;
  const items = current?.items ?? [];
  return { ready: !!current, driverName: current?.driverName ?? null, items, todayItem: items.find(item => item.date === bahiaToday()) ?? null, reload: load };
}
type Faltas = ReturnType<typeof useFaltas>;

const PERIODS: { id: Period; label: string; hint: string }[] = [
  { id: 'dia', label: 'Dia todo', hint: 'ida e volta' },
  { id: 'ida', label: 'Só a ida', hint: 'para a escola' },
  { id: 'volta', label: 'Só a volta', hint: 'para casa' },
];
const NOTES = ['Está doente', 'Vou levar', 'Vou buscar', 'Não tem aula'];

/** `compact`: no mapa, só o aviso de hoje e um botão pequeno, para não cobrir o trajeto. */
export function FaltaCard({ childId, name, faltas, compact = false }: { childId: number; name: string; faltas: Faltas; compact?: boolean }) {
  const { data: me } = useGetCurrentUser({ query: { queryKey: getGetCurrentUserQueryKey(), retry: false } });
  const canEdit = me?.role !== 'caregiver';
  const [open, setOpen] = useState(false);
  const [undoing, setUndoing] = useState('');
  const [error, setError] = useState('');
  if (!faltas.ready) return null;
  const driver = faltas.driverName ?? 'O motorista';
  const undo = async (date: string) => {
    setUndoing(date); setError('');
    try { await api(`/children/${childId}/faltas/${date}`, { method: 'DELETE' }); await faltas.reload(); } catch (e) { setError((e as Error).message); }
    finally { setUndoing(''); }
  };
  const shown = compact ? faltas.items.filter(item => item.date === bahiaToday()) : faltas.items;
  if (compact && !shown.length && !canEdit) return null;
  return <div className={compact && !shown.length ? 'contents' : 'falta-box w-full'} data-testid="falta-box">
    {shown.map(item => <div key={item.date} className="falta-card" data-testid={`falta-${item.date}`}>
      <span className="falta-ico"><CalendarOff size={19} /></span>
      <div className="min-w-0 flex-1">
        <p className="text-[15.5px] font-bold leading-tight">{name} não vai {whenText(item.date)}{periodText(item.period)}</p>
        <p className="mt-0.5 flex items-center gap-1 text-[13px] opacity-80" data-testid={`falta-seen-${item.date}`}>{item.seenAt ? <><Check size={14} strokeWidth={3} className="shrink-0" />Chegou no celular de {driver} às {item.seenAt.time}</> : <>{driver} vê ao abrir a lista</>}</p>
        {item.note && <p className="mt-0.5 text-[13px] leading-snug opacity-80">“{item.note}”</p>}
      </div>
      {canEdit && <button onClick={() => void undo(item.date)} disabled={undoing === item.date} className="falta-undo" data-testid={`falta-undo-${item.date}`}>{undoing === item.date ? '…' : 'Vai sim'}</button>}
    </div>)}
    {canEdit && compact && !shown.length && <button onClick={() => { setError(''); setOpen(true); }} className="falta-chip" data-testid="falta-open"><CalendarOff size={14} />Hoje não vai</button>}
    {canEdit && !compact && <button onClick={() => { setError(''); setOpen(true); }} className="falta-open" data-testid="falta-open">
      <span className="falta-ico falta-ico-soft"><CalendarOff size={19} /></span>
      <span className="min-w-0 flex-1 text-left"><b>{faltas.todayItem ? 'Mudar ou avisar outra falta' : 'Hoje não vai'}</b><small>{faltas.todayItem ? 'Ida, volta, hoje ou outro dia' : `Avise ${driver} com um toque`}</small></span>
      <ChevronRight size={18} className="shrink-0 text-foreground/35" />
    </button>}
    {error && <p className="text-[13.5px] font-semibold text-destructive">{error}</p>}
    {open && <FaltaSheet childId={childId} name={name} driver={driver} taken={faltas.items.map(item => item.date)} onClose={() => setOpen(false)} onSaved={() => { setOpen(false); void faltas.reload(); }} />}
  </div>;
}

function FaltaSheet({ childId, name, driver, taken, onClose, onSaved }: { childId: number; name: string; driver: string; taken: string[]; onClose: () => void; onSaved: () => void }) {
  const today = bahiaToday();
  const tomorrow = addDays(today, 1);
  const [date, setDate] = useState(taken.includes(today) ? tomorrow : today);
  const [other, setOther] = useState(false);
  const [period, setPeriod] = useState<Period>(!taken.includes(today) && bahiaHour() >= 12 ? 'volta' : 'dia');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const save = async () => {
    setBusy(true); setError('');
    try { await api(`/children/${childId}/faltas`, { method: 'PUT', body: JSON.stringify({ date, period, note }) }); onSaved(); }
    catch (e) { setError((e as Error).message); setBusy(false); }
  };
  return createPortal(<div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/45 sm:items-center" onClick={onClose} role="dialog" aria-modal="true" aria-labelledby="falta-title">
    <div className="falta-sheet" onClick={e => e.stopPropagation()} data-testid="falta-sheet">
      <div className="flex items-start justify-between gap-3"><h2 id="falta-title" className="font-display text-[24px] font-bold leading-tight tracking-[-.02em]">Quando {name} não vai?</h2><button onClick={onClose} className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-foreground/[.07]" aria-label="Fechar"><X size={17} /></button></div>
      <div className="falta-row3 mt-4">
        <button className={!other && date === today ? 'on' : ''} onClick={() => { setOther(false); setDate(today); }} data-testid="falta-hoje"><b>Hoje</b></button>
        <button className={!other && date === tomorrow ? 'on' : ''} onClick={() => { setOther(false); setDate(tomorrow); if (period === 'volta') setPeriod('dia'); }} data-testid="falta-amanha"><b>Amanhã</b></button>
        <button className={other ? 'on' : ''} onClick={() => setOther(true)} data-testid="falta-outro"><b>Outro dia</b></button>
      </div>
      {other && <input type="date" value={date} min={today} max={addDays(today, 60)} onChange={e => e.target.value && setDate(e.target.value)} className="found-input mt-2.5" aria-label="Escolha o dia" data-testid="falta-date" />}
      <div className="falta-row3 mt-2.5">{PERIODS.map(p => <button key={p.id} className={period === p.id ? 'on' : ''} onClick={() => setPeriod(p.id)} data-testid={`falta-${p.id}`}><b>{p.label}</b><small>{p.hint}</small></button>)}</div>
      <p className="mb-2 mt-5 text-[13px] font-semibold text-muted-foreground">Recado para o motorista (opcional)</p>
      <div className="flex flex-wrap gap-2">{NOTES.map(n => <button key={n} onClick={() => setNote(note === n ? '' : n)} className={`falta-note ${note === n ? 'on' : ''}`}>{n}</button>)}</div>
      <input value={note} onChange={e => setNote(e.target.value)} maxLength={140} placeholder="Ou escreva aqui" className="found-input mt-2.5" data-testid="falta-note" />
      {error && <p className="mt-3 text-[14px] font-semibold text-destructive" data-testid="falta-error">{error}</p>}
      <button onClick={() => void save()} disabled={busy} className="falta-save" data-testid="falta-save">{busy ? 'Avisando…' : `Avisar ${driver}`}</button>
      <p className="mt-2.5 text-center text-[13px] text-muted-foreground">{name} não vai {whenText(date)}{periodText(period)}.</p>
    </div>
  </div>, document.body);
}

/* ---------- Motorista ---------- */
type DriverKidLite = { id: number; name: string; absent?: Absent | null };
type Change = { id: number; text: string };

/** Compara a lista a cada atualização: falta nova ou desfeita durante o trajeto avisa com som e na tela. */
export function useAbsenceChanges(kids: DriverKidLite[] | null, onChange: () => void) {
  const before = useRef<Map<number, Period | null> | null>(null);
  const day = useRef(bahiaToday());
  const [list, setList] = useState<Change[]>([]);
  useEffect(() => {
    if (!kids) return;
    const now = new Map(kids.map(kid => [kid.id, kid.absent?.period ?? null]));
    const old = before.current;
    before.current = now;
    // Virou o dia com a tela aberta: a lista zera sem aviso.
    if (day.current !== bahiaToday()) { day.current = bahiaToday(); setList([]); return; }
    if (!old) return;
    const changes = kids.filter(kid => old.has(kid.id) && old.get(kid.id) !== now.get(kid.id))
      .map(kid => ({ id: kid.id, text: kid.absent ? `${kid.name} não vai${kid.absent.period === 'dia' ? ' hoje' : ` hoje${periodText(kid.absent.period)}`}. ${kid.absent.byName} avisou agora.` : `${kid.name} vai, sim. O nome voltou para a lista.` }));
    if (!changes.length) return;
    setList(prev => [...prev.filter(item => !changes.some(c => c.id === item.id)), ...changes]);
    onChange();
  }, [kids]); // eslint-disable-line react-hooks/exhaustive-deps
  return { list, clear: () => setList([]) };
}

export function AbsentBanner({ out, changes, onDismiss }: { out: DriverKidLite[]; changes: Change[]; onDismiss: () => void }) {
  if (changes.length) return <div className="falta-alert" role="alert" data-testid="falta-alert">
    <CalendarOff size={21} className="shrink-0" />
    <div className="min-w-0 flex-1">{changes.map(c => <p key={c.id}>{c.text}</p>)}</div>
    <button onClick={onDismiss} data-testid="falta-alert-ok">Entendi</button>
  </div>;
  if (!out.length) return null;
  return <div className="falta-card" data-testid="falta-banner">
    <span className="falta-ico"><CalendarOff size={19} /></span>
    <p className="min-w-0 flex-1 text-[14.5px] font-semibold leading-snug">Não {out.length === 1 ? 'vai' : 'vão'} neste trajeto: <b>{out.map(kid => kid.name).join(', ')}</b>. Não precisa parar.</p>
  </div>;
}
