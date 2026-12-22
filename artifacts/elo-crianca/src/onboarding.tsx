import { useEffect, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useLocation } from 'wouter';
import { Button, Field, Logo } from '@/components/elo-ui';
import { BandCard, PushCard } from '@/conta';
import { SO_TRANSPORTE } from '@/foco';
import { CaregiverForm, STARTER, createStarterRoutine } from '@/casa';

type Kid = { id: number; name: string; preferredName?: string | null };

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${url}`, { credentials: 'include', headers: init?.body ? { 'Content-Type': 'application/json' } : undefined, ...init });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error((data as { error?: string }).error || 'Não deu certo agora.'), { status: res.status });
  return data as T;
}

const STEPS = SO_TRANSPORTE ? ['Criança', 'Pulseira', 'Avisos'] : ['Criança', 'Pulseira', 'Casa', 'Avisos'];
const CASA = STEPS.indexOf('Casa'), AVISOS = STEPS.indexOf('Avisos');

/** Primeiros passos depois do cadastro: criança → pulseira → quem cuida em casa → avisos no celular. */
export function OnboardingFlow() {
  const [, setLocation] = useLocation();
  const [step, setStep] = useState(0);
  const [kids, setKids] = useState<Kid[] | null>(null);
  const [form, setForm] = useState({ name: '', preferredName: '', birthDate: '' });
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [routine, setRoutine] = useState(true);
  const [caregiver, setCaregiver] = useState<string | null>(null);
  const [cgOpen, setCgOpen] = useState(false);
  const [pushKey, setPushKey] = useState<string | null>(null);

  useEffect(() => {
    api<Kid[]>('/children').then(setKids).catch((e: { status?: number }) => { if (e.status === 401) setLocation('/login'); else setKids([]); });
    api<{ pushKey: string | null }>('/auth/notify-prefs').then(r => setPushKey(r.pushKey)).catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const addKid = async () => {
    setError('');
    if (form.name.trim().split(' ').filter(Boolean).length < 1 || form.name.trim().length < 2) { setError('Informe o nome da criança.'); return; }
    if (!form.birthDate) { setError('Informe a data de nascimento.'); return; }
    setBusy(true);
    try {
      const kid = await api<Kid>('/children', { method: 'POST', body: JSON.stringify({ name: form.name.trim(), preferredName: form.preferredName.trim() || undefined, birthDate: form.birthDate }) });
      setKids(list => [...(list ?? []), kid]); setForm({ name: '', preferredName: '', birthDate: '' }); setAdding(false);
    } catch (e) { setError(e instanceof Error ? e.message : 'Erro'); } finally { setBusy(false); }
  };

  const finishCasa = async () => {
    setBusy(true);
    try { if (routine) for (const kid of kids ?? []) await createStarterRoutine(kid.id); } catch { /* segue: dá para montar depois em Casa */ }
    setBusy(false); setStep(AVISOS);
  };

  const done = () => { localStorage.setItem('elo.onboarding', '1'); setLocation('/'); };
  if (!kids) return <div className="grid min-h-[100dvh] place-items-center"><span className="h-8 w-8 animate-spin rounded-full border-[3px] border-foreground/15 border-t-[#0f9a88]" /></div>;
  const showForm = !kids.length || adding;

  return <div className="noise min-h-[100dvh] bg-background" data-testid="onboarding">
    <div className="mx-auto flex min-h-[100dvh] max-w-[520px] flex-col px-5 pb-[max(24px,env(safe-area-inset-bottom))] pt-[calc(env(safe-area-inset-top)+18px)]">
      <div className="flex items-center justify-between">
        {step > 0 ? <button onClick={() => setStep(s => s - 1)} className="grid h-10 w-10 place-items-center rounded-full bg-foreground/[.06]" aria-label="Voltar" data-testid="button-onb-back"><ChevronLeft size={20} /></button> : <Logo />}
        <button onClick={done} className="text-[15px] font-semibold text-muted-foreground" data-testid="button-onb-skip">Pular</button>
      </div>
      <div className="mt-6 flex gap-1.5" aria-label={`Passo ${step + 1} de ${STEPS.length}`}>{STEPS.map((s, i) => <span key={s} className={`h-1.5 flex-1 rounded-full transition-colors duration-500 ${i <= step ? 'bg-[#0f9a88]' : 'bg-foreground/10'}`} />)}</div>
      <p className="mt-6 text-[13px] font-semibold uppercase tracking-[.05em] text-[#0f9a88]">Passo {step + 1} de {STEPS.length} · {STEPS[step]}</p>

      {step === 0 && <section className="mt-2 flex flex-1 flex-col">
        <h1 className="text-[32px] font-bold leading-[1.08] tracking-[-.03em]">Quem vai usar a pulseira?</h1>
        <p className="mt-2 text-[16px] leading-relaxed text-muted-foreground">Cadastre cada filho. Dá para completar o perfil depois.</p>
        {kids.length > 0 && <div className="group-ios mt-6">{kids.map(k => <div key={k.id} className="flex items-center gap-3 px-4 py-3" data-testid={`onb-kid-${k.id}`}><span className="grid h-10 w-10 place-items-center rounded-full bg-[#0f9a88] text-[16px] font-bold text-white">{(k.preferredName || k.name).slice(0, 1)}</span><strong className="flex-1 text-[16px]">{k.preferredName || k.name}</strong><Check size={18} className="text-[#0f9a88]" /></div>)}</div>}
        {showForm ? <div className="mt-6 space-y-4">
          <Field label="Nome completo" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Como está na certidão" autoFocus data-testid="input-onb-name" />
          <div className="grid grid-cols-2 gap-3"><Field label="Como chama" value={form.preferredName} onChange={e => setForm({ ...form, preferredName: e.target.value })} placeholder="Opcional" data-testid="input-onb-preferred" /><Field label="Nascimento" type="date" value={form.birthDate} onChange={e => setForm({ ...form, birthDate: e.target.value })} data-testid="input-onb-birth" /></div>
          {error && <p className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive" data-testid="onb-error">{error}</p>}
          <Button className="w-full py-3.5" onClick={() => void addKid()} disabled={busy} data-testid="button-onb-add-kid">{busy ? 'Salvando...' : kids.length ? 'Adicionar' : 'Salvar'}</Button>
        </div> : <button onClick={() => setAdding(true)} className="mt-3 flex items-center gap-2 px-1 py-2 text-[15px] font-semibold text-[#0f9a88]" data-testid="button-onb-another"><Plus size={17} /> Outro filho</button>}
        <div className="mt-auto pt-8"><Button className="w-full py-4 text-[16px]" onClick={() => setStep(1)} disabled={!kids.length} data-testid="button-onb-next">Continuar <ChevronRight size={18} /></Button></div>
      </section>}

      {step === 1 && <section className="mt-2 flex flex-1 flex-col">
        <h1 className="text-[32px] font-bold leading-[1.08] tracking-[-.03em]">Cor e tamanho da pulseira</h1>
        <p className="mt-2 text-[16px] leading-relaxed text-muted-foreground">Já recebeu a pulseira? Encoste o celular nela ou digite o código para vincular.</p>
        <div className="-mx-1">{kids.map(k => <BandCard key={k.id} childId={k.id} name={k.preferredName || k.name} />)}</div>
        <div className="mt-auto pt-8"><Button className="w-full py-4 text-[16px]" onClick={() => setStep(2)} data-testid="button-onb-next">Continuar <ChevronRight size={18} /></Button></div>
      </section>}

      {step === CASA && <section className="mt-2 flex flex-1 flex-col">
        <h1 className="text-[32px] font-bold leading-[1.08] tracking-[-.03em]">Rotina da casa</h1>
        <p className="mt-2 text-[16px] leading-relaxed text-muted-foreground">A babá ou quem cuida marca o que fez e você recebe o aviso na hora.</p>
        <button onClick={() => setRoutine(v => !v)} className={`mt-6 flex w-full items-start gap-3 rounded-[22px] p-4 text-left transition ${routine ? 'bg-[#0f9a88]/10 ring-2 ring-[#0f9a88]' : 'bg-card ring-1 ring-foreground/10'}`} data-testid="button-onb-routine">
          <span className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full ${routine ? 'bg-[#0f9a88] text-white' : 'border-2 border-foreground/20'}`}>{routine && <Check size={14} strokeWidth={3} />}</span>
          <span><strong className="block text-[16px]">Começar com uma rotina pronta</strong><small className="mt-1 block text-[13.5px] leading-relaxed text-muted-foreground">{STARTER.map(s => `${s.title} ${s.time}`).join(' · ')}. Você ajusta os horários depois.</small></span>
        </button>
        <div className="mt-4 rounded-[22px] bg-card p-4 ring-1 ring-foreground/10">
          {caregiver ? <p className="flex items-center gap-2 text-[15px] font-semibold text-[#0b7a6c]" data-testid="onb-cg-ok"><Check size={17} /> {caregiver} já pode entrar no ELO com o e-mail e a senha.</p>
            : cgOpen ? <CaregiverForm onSaved={name => { setCaregiver(name); setCgOpen(false); }} submitLabel="Dar acesso" />
              : <button onClick={() => setCgOpen(true)} className="flex w-full items-center justify-between text-left" data-testid="button-onb-cg"><span><strong className="block text-[16px]">Dar acesso à babá ou cuidadora</strong><small className="text-[13.5px] text-muted-foreground">Opcional. Dá para fazer depois em Casa.</small></span><ChevronRight size={18} className="text-foreground/30" /></button>}
        </div>
        <div className="mt-auto pt-8"><Button className="w-full py-4 text-[16px]" onClick={() => void finishCasa()} disabled={busy} data-testid="button-onb-next">{busy ? 'Montando a rotina...' : 'Continuar'} {!busy && <ChevronRight size={18} />}</Button></div>
      </section>}

      {step === AVISOS && <section className="mt-2 flex flex-1 flex-col">
        <h1 className="text-[32px] font-bold leading-[1.08] tracking-[-.03em]">Avisos no celular</h1>
        <p className="mt-2 text-[16px] leading-relaxed text-muted-foreground">A van saiu, está chegando, embarcou, desembarcou: chega na tela, mesmo com o app fechado.</p>
        <div className="group-ios mt-6"><PushCard pushKey={pushKey} devices={0} onChanged={() => {}} /></div>
        <div className="mt-auto pt-8"><Button className="w-full py-4 text-[16px]" onClick={done} data-testid="button-onb-finish">Começar a usar o ELO <ChevronRight size={18} /></Button></div>
      </section>}
    </div>
  </div>;
}
