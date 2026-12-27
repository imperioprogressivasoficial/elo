import { useEffect, useState } from 'react';
import { ScanFace, Camera, Check, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useLocation } from 'wouter';
import { Button, Field, Logo } from '@/components/elo-ui';
import { AvisosRow } from '@/conta';
import { pronto } from '@/abertura';
import { ThemeSwitch } from '@/tema';
import { enviarFoto } from '@/foto';
import { BoasVindas, jaViu } from '@/inicio';
import { EnvioIdentidade, type Estado } from '@/identidade';
import { ate } from '@/libera';
import { Obj } from '@/objetos';
import '@/receber.css';
import { tocar } from '@/som';
import { Face, PlacesEditor, type Places } from '@/trajeto';
import { SO_TRANSPORTE } from '@/foco';
import { convitePendente, escolaConvidou, esqueceConvite, leCodigo, useConvite } from '@/convite-dados';
import { assina, DeQuem, real, type Plano } from '@/plano';
import { CaregiverForm, STARTER, createStarterRoutine } from '@/casa';

type Kid = { id: number; name: string; preferredName?: string | null; photoUrl?: string | null };
type Info = { places: Places; van: { code: string; driverName: string } | null };

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${url}`, { credentials: 'include', headers: init?.body ? { 'Content-Type': 'application/json' } : undefined, ...init });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error((data as { error?: string }).error || 'Não deu certo agora.'), { status: res.status });
  return data as T;
}

const STEPS = SO_TRANSPORTE ? ['Criança', 'Endereços', 'Transporte', 'Você', 'Plano', 'Avisos'] : ['Criança', 'Endereços', 'Transporte', 'Você', 'Plano', 'Casa', 'Avisos'];
const CASA = STEPS.indexOf('Casa'), AVISOS = STEPS.indexOf('Avisos'), PLANO = STEPS.indexOf('Plano'), VOCE = STEPS.indexOf('Você');

/** A escola que usa o ELO manda um código. Com ele, a criança aparece no painel dela e o endereço já vem marcado. */
function CodigoEscola({ kids, onLigou }: { kids: Kid[]; onLigou: () => void }) {
  const [ligada, setLigada] = useState<string | null>(null), [aberto, setAberto] = useState(false), [cod, setCod] = useState(() => escolaConvidou() ?? ''), [erro, setErro] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { if (kids[0]) api<{ escola: { name: string } | null }>(`/children/${kids[0].id}/ficha`).then(f => setLigada(f.escola?.name ?? null)).catch(() => undefined); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (ligada) return <p className="mt-4 flex items-center gap-2 text-[15.5px] font-semibold" data-testid="onb-escola-ok"><Check size={18} className="text-[#0f9a88]" />Conectado a {ligada}</p>;
  if (!aberto) return <button className="mt-4 self-start py-2 text-left text-[15.5px] font-semibold text-[#0a7568] dark:text-[#6fe0d1]" onClick={() => setAberto(true)} data-testid="onb-escola">A escola mandou um código?</button>;
  return <form className="mt-4" onSubmit={async e => { e.preventDefault(); setBusy(true); setErro(''); try { const esc = await api<{ name: string }>(`/escolas/${cod}`); for (const k of kids) await api(`/children/${k.id}/escola`, { method: 'PUT', body: JSON.stringify({ code: cod }) }); tocar('sucesso'); setLigada(esc.name); onLigou(); } catch (x) { setErro((x as Error).message); } finally { setBusy(false); } }}>
    <div className="flex gap-2.5"><input value={cod} maxLength={6} onChange={e => { setCod(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '')); setErro(''); }} placeholder="Código" aria-label="Código da escola" autoCapitalize="characters" autoComplete="off" className="min-w-0 flex-1 rounded-[16px] bg-foreground/[.06] px-4 py-3.5 text-[18px] font-bold tracking-[.18em] outline-none placeholder:font-normal placeholder:tracking-normal placeholder:text-foreground/45 focus:ring-2 focus:ring-primary/40" data-testid="onb-escola-codigo" /><Button variant="secondary" disabled={busy || cod.length !== 6} data-testid="onb-escola-ligar">{busy ? 'Ligando…' : 'Conectar'}</Button></div>
    {erro && <p className="mt-2 text-[15px] font-semibold text-destructive" role="alert">{erro}</p>}</form>;
}

/** Primeiros passos: apresentação → criança com foto → casa e escola → código da van → você → plano → avisos. */
export function OnboardingFlow() {
  const [, setLocation] = useLocation();
  // Sai para pagar o plano e volta no mesmo passo.
  const [step, setStep] = useState(() => Number(localStorage.getItem('elo.passo')) || 0);
  useEffect(() => { localStorage.setItem('elo.passo', String(step)); }, [step]);
  const convite = useConvite(convitePendente()?.code), [plano, setPlano] = useState<Plano | null>(null), [pedido, setPedido] = useState('');
  useEffect(() => { if (step === PLANO) verPlano(); }, [step]); // eslint-disable-line react-hooks/exhaustive-deps
  const verPlano = () => { api<Plano>('/plano').then(setPlano).catch(e => setError((e as Error).message)); };
  const semPlano = plano?.children.filter(c => c.state === 'sem' || (c.state === 'vencido' && !c.auto && !c.late)) ?? [], vez1 = semPlano.slice(0, 3);
  const [eu, setEu] = useState<Estado | null>(null), [verifica, setVerifica] = useState(false), vejaEu = () => api<Estado>('/identidade').then(setEu).catch(() => undefined);
  useEffect(() => { if (step === VOCE) void vejaEu(); }, [step]); // eslint-disable-line react-hooks/exhaustive-deps
  const [intro, setIntro] = useState(() => !jaViu());
  const [foto, setFoto] = useState({ path: '', view: '', busy: false });
  const [info, setInfo] = useState<Record<number, Info>>({});
  const [code, setCode] = useState('');
  const loadInfo = async (list = kids) => { const r = await Promise.all((list ?? []).map(k => api<Info>(`/children/${k.id}/van`).then(i => [k.id, i] as const).catch(() => null))); const nova = Object.fromEntries(r.filter((x): x is readonly [number, Info] => !!x)); setInfo(nova); return nova; };
  const [kids, setKids] = useState<Kid[] | null>(null);
  const [form, setForm] = useState({ name: '', preferredName: '', birthDate: '' });
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [routine, setRoutine] = useState(true);
  useEffect(() => { if (kids) { pronto(); if (!kids.length) setStep(0); } }, [kids]);
  const [caregiver, setCaregiver] = useState<string | null>(null);
  const [cgOpen, setCgOpen] = useState(false), [re, setRe] = useState(0);

  useEffect(() => {
    api<Kid[]>('/children').then(setKids).catch((e: { status?: number }) => { if (e.status === 401) setLocation('/login'); else { setError('Sem internet. Tentando de novo…'); window.setTimeout(() => setRe(n => n + 1), 4000); } });
  }, [re]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (kids?.length) void loadInfo(kids); }, [kids]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { window.scrollTo(0, 0); setError(''); }, [step]);
  const pickFoto = async (file?: File) => {
    if (!file) return; setError(''); setFoto(f => ({ ...f, view: URL.createObjectURL(file), busy: true }));
    try { const path = await enviarFoto(file); setFoto(f => ({ ...f, path, busy: false })); } catch (e) { setFoto({ path: '', view: '', busy: false }); setError((e as Error).message); }
  };
  const semLugar = (kids ?? []).filter(k => !info[k.id]?.places.home || !info[k.id]?.places.school);
  const modelo = (kids ?? []).find(k => info[k.id]?.places.home && info[k.id]?.places.school);
  const copiar = async () => {
    if (!modelo) return; setBusy(true); setError('');
    try { // Irmão que já tem escola ou casa marcada fica com a dele.
      for (const k of semLugar) for (const kind of ['home', 'school'] as const) { if (info[k.id]?.places[kind]) continue; const p = info[modelo.id].places[kind]!; await api(`/children/${k.id}/places`, { method: 'PUT', body: JSON.stringify({ kind, lat: p.lat, lng: p.lng, label: p.label }) }); } await loadInfo(); tocar('sucesso'); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const semVan = (kids ?? []).filter(k => !info[k.id]?.van);
  const conectar = async () => {
    setBusy(true); setError('');
    try { for (const k of semVan) await api(`/children/${k.id}/van`, { method: 'PUT', body: JSON.stringify({ code }) }); setCode(''); await loadInfo(); tocar('sucesso'); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  /** Veio pelo link do motorista: quem ainda não tem transporte já fica com ele, sem digitar código. */
  const sairDaCrianca = async () => {
    if (!convite) { setStep(1); return; }
    setBusy(true); setError('');
    try { const agora = await loadInfo(); for (const k of (kids ?? []).filter(k => agora[k.id] && !agora[k.id].van)) await api(`/children/${k.id}/van`, { method: 'PUT', body: JSON.stringify({ code: convite.code }) }); await loadInfo(); setStep(1); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const pulaTransporte = !!convite && !!kids?.length && !semVan.length, passos = STEPS.map((s, i) => ({ s, i })).filter(x => !(pulaTransporte && x.i === 2)), vez = Math.max(0, passos.findIndex(x => x.i === step));

  const addKid = async () => {
    setError('');
    if (form.name.trim().split(' ').filter(Boolean).length < 1 || form.name.trim().length < 2) { setError('Informe o nome da criança.'); return; }
    if (!form.birthDate) { setError('Informe a data de nascimento.'); return; }
    setBusy(true);
    try {
      const kid = await api<Kid>('/children', { method: 'POST', body: JSON.stringify({ name: form.name.trim(), preferredName: form.preferredName.trim() || undefined, birthDate: form.birthDate, photoUrl: foto.path || undefined }) });
      setKids(list => [...(list ?? []), kid]); setForm({ name: '', preferredName: '', birthDate: '' }); setFoto({ path: '', view: '', busy: false }); setAdding(false); tocar('sucesso');
    } catch (e) { setError(e instanceof Error ? e.message : 'Erro'); } finally { setBusy(false); }
  };

  const finishCasa = async () => {
    setBusy(true);
    try { if (routine) for (const kid of kids ?? []) await createStarterRoutine(kid.id); } catch { /* segue: dá para montar depois em Casa */ }
    setBusy(false); setStep(AVISOS);
  };

  const done = () => { localStorage.removeItem('elo.passo'); if (kids?.length) esqueceConvite(); tocar('abertura'); localStorage.setItem('elo.onboarding', '1'); setLocation('/'); };
  if (!kids) return <div className="grid min-h-[100dvh] place-items-center"><span className="h-8 w-8 animate-spin rounded-full border-[3px] border-foreground/15 border-t-[#0f9a88]" /></div>;
  if (intro) return <BoasVindas principal={{ texto: 'Começar', fazer: () => setIntro(false) }} />;
  const showForm = !kids.length || adding;

  return <div className="noise min-h-[100dvh] bg-background" data-testid="onboarding">
    <div className="mx-auto flex min-h-[100dvh] max-w-[520px] flex-col px-5 pb-[max(24px,env(safe-area-inset-bottom))] pt-[calc(env(safe-area-inset-top)+18px)]">
      <div className="flex items-center justify-between">
        {step > 0 ? <button onClick={() => setStep(passos[vez - 1]?.i ?? 0)} className="grid h-10 w-10 place-items-center rounded-full bg-foreground/[.06]" aria-label="Voltar" data-testid="button-onb-back"><ChevronLeft size={20} /></button> : <Logo />}
        <div className="flex items-center gap-2"><ThemeSwitch /><button onClick={done} className="px-2 py-2 text-[15px] font-semibold text-foreground/75" data-testid="button-onb-skip">Pular</button></div>
      </div>
      <div className="mt-6 flex gap-1.5" aria-label={`Passo ${vez + 1} de ${passos.length}`}>{passos.map(({ s }, i) => <span key={s} className={`h-1.5 flex-1 rounded-full transition-colors duration-500 ${i <= vez ? 'bg-[var(--rosa)]' : 'bg-foreground/10'}`} />)}</div>
      <p className="mt-6 text-[14px] font-semibold text-foreground/70">Passo {vez + 1} de {passos.length} · {STEPS[step]}</p>

      {step === 0 && <section className="mt-2 flex flex-1 flex-col">
        <h1 className="text-[32px] font-bold leading-[1.08] tracking-[-.03em]">Quem você vai acompanhar?</h1>
        <p className="mt-2 text-[16px] leading-relaxed text-muted-foreground">Com a foto, o motorista reconhece a criança na hora. Só você e o transporte dela veem.</p>
        {convite && <div className="mt-5 flex items-center gap-3 rounded-[20px] bg-[#04C6BF]/12 p-3" data-testid="onb-convite"><span className="cv-rosto pq">{convite.foto ? <img src={convite.foto} alt="" /> : convite.motorista.slice(0, 1)}</span><p className="text-[15px] leading-snug"><b>{convite.motorista}</b> já fica como transporte de quem você cadastrar aqui.</p></div>}
        {kids.length > 0 && <div className="group-ios mt-6">{kids.map(k => <div key={k.id} className="flex items-center gap-3 px-4 py-3" data-testid={`onb-kid-${k.id}`}><Face kid={k} size={46} /><strong className="flex-1 text-[16px]">{k.preferredName || k.name}</strong><Check size={18} className="text-[#0f9a88]" /></div>)}</div>}
        {showForm ? <div className="mt-6 space-y-4">
          <label className={`onb-foto ${foto.busy ? 'vai' : ''}`}>{foto.view ? <img src={foto.view} alt="Foto escolhida" /> : <Camera size={34} strokeWidth={1.6} />}<em><Plus size={20} strokeWidth={2.6} /></em><input type="file" accept="image/*" className="sr-only" aria-label="Foto da criança" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; void pickFoto(f); }} data-testid="input-onb-photo" /></label>
          <p className="!mt-2 text-center text-[14.5px] text-muted-foreground">{foto.busy ? 'Enviando a foto…' : foto.path ? 'Toque para trocar' : 'Colocar foto (opcional)'}</p>
          <Field label="Nome completo" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Como está na certidão" data-testid="input-onb-name" />
          <div className="grid grid-cols-2 gap-3"><Field label="Como chama" value={form.preferredName} onChange={e => setForm({ ...form, preferredName: e.target.value })} placeholder="Opcional" data-testid="input-onb-preferred" /><Field label="Nascimento" type="date" value={form.birthDate} onChange={e => setForm({ ...form, birthDate: e.target.value })} data-testid="input-onb-birth" /></div>
          {error && <p className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive" data-testid="onb-error">{error}</p>}
          <Button className="w-full py-3.5" onClick={() => void addKid()} disabled={busy || foto.busy} data-testid="button-onb-add-kid">{busy ? 'Salvando...' : kids.length ? 'Adicionar' : 'Salvar'}</Button>
        </div> : <button onClick={() => setAdding(true)} className="mt-3 flex items-center gap-2 px-1 py-2 text-[15px] font-semibold text-[#0f9a88]" data-testid="button-onb-another"><Plus size={17} /> Outro filho</button>}
        {!showForm && error && <p className="mt-4 rounded-xl bg-destructive/10 p-3 text-sm text-destructive" role="alert">{error}</p>}
        <div className="mt-auto pt-8"><Button className="w-full py-4 text-[16px]" onClick={() => void sairDaCrianca()} disabled={!kids.length || busy} data-testid="button-onb-next">Continuar <ChevronRight size={18} /></Button></div>
      </section>}

      {step === 1 && <section className="mt-2 flex flex-1 flex-col">
        <h1 className="text-[32px] font-bold leading-[1.08] tracking-[-.03em]">Casa e escola</h1>
        <p className="mt-2 text-[16px] leading-relaxed text-muted-foreground">Com os dois endereços, o mapa mostra o caminho do transporte e quanto tempo falta.</p>
        {kids.map(k => <div key={k.id} className="mt-5 rounded-[22px] bg-card px-4 pb-2 pt-3.5 ring-1 ring-foreground/10">{kids.length > 1 && <p className="mb-1 flex items-center gap-2.5 text-[16px] font-bold"><Face kid={k} size={30} />{k.preferredName || k.name}</p>}<PlacesEditor childId={k.id} places={info[k.id]?.places ?? { home: null, school: null }} onSaved={() => { tocar('sucesso'); void loadInfo(); }} /></div>)}
        <CodigoEscola kids={kids} onLigou={() => void loadInfo()} />
        {modelo && semLugar.length > 0 && <button onClick={() => void copiar()} disabled={busy} className="mt-3 px-1 py-2 text-left text-[15px] font-semibold text-[#0a7568] dark:text-[#6fe0d1]" data-testid="button-onb-same">Usar os mesmos de {modelo.preferredName || modelo.name} para todos</button>}
        {error && <p className="mt-3 rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
        <div className="mt-auto pt-8"><Button className="w-full py-4 text-[16px]" onClick={() => setStep(pulaTransporte ? 3 : 2)} data-testid="button-onb-next">{semLugar.length ? 'Fazer depois' : 'Continuar'} <ChevronRight size={18} /></Button></div>
      </section>}

      {step === 2 && <section className="mt-2 flex flex-1 flex-col">
        <h1 className="text-[32px] font-bold leading-[1.08] tracking-[-.03em]">Conecte o transporte</h1>
        <p className="mt-2 text-[16px] leading-relaxed text-muted-foreground">Digite o código de 6 letras do motorista ou cole aqui o link que ele mandou.</p>
        {kids.some(k => info[k.id]?.van) && <div className="group-ios mt-6">{kids.filter(k => info[k.id]?.van).map(k => <div key={k.id} className="flex items-center gap-3 px-4 py-3"><Face kid={k} size={42} /><span className="min-w-0 flex-1"><b className="block truncate text-[16px]">{k.preferredName || k.name}</b><small className="block truncate text-[14px] text-muted-foreground">Vai com {info[k.id].van!.driverName}</small></span><Check size={19} className="text-[#0f9a88]" /></div>)}</div>}
        {semVan.length > 0 && <div className="mt-6"><input value={code} onChange={e => { setCode(leCodigo(e.target.value)); setError(''); }} placeholder="K7M2QX" aria-label="Código do transporte" autoCapitalize="characters" autoComplete="off" className="w-full rounded-[20px] bg-foreground/[.06] px-4 py-4 text-center text-[26px] font-bold tracking-[.3em] outline-none placeholder:text-foreground/25 focus:ring-2 focus:ring-primary/40" data-testid="input-onb-van" />
          <Button className="mt-3 w-full py-3.5 text-[16px]" variant="secondary" disabled={code.length !== 6 || busy} onClick={() => void conectar()} data-testid="button-onb-van">{busy ? 'Conectando…' : 'Conectar'}</Button>
          <p className="mt-4 text-[14.5px] leading-relaxed text-muted-foreground">Ainda não tem? Peça o convite ao motorista. Ele manda pelo WhatsApp, no presente do app dele.</p></div>}
        {error && <p className="mt-3 rounded-xl bg-destructive/10 p-3 text-sm text-destructive" data-testid="onb-van-error">{error}</p>}
        <div className="mt-auto pt-8"><Button className="w-full py-4 text-[16px]" onClick={() => setStep(3)} data-testid="button-onb-next">{semVan.length ? 'Fazer depois' : 'Continuar'} <ChevronRight size={18} /></Button></div>
      </section>}

      {step === VOCE && <section className="mt-2 flex flex-1 flex-col">
        <h1 className="text-[32px] font-bold leading-[1.08] tracking-[-.03em]">Confirme quem é você</h1>
        <p className="mt-2 text-[16px] leading-relaxed text-muted-foreground">Só um responsável conferido vê onde a criança está. É a mesma conferência que o motorista faz.</p>
        <ul className="id-lista mt-6">{([['documentos', 'Foto do documento', 'CNH, RG, CIN ou passaporte.'], ['rosto', 'Seu rosto na câmera', 'Leva menos de um minuto.'], ['seguranca', 'Resposta em até 2 dias', 'Avisamos no celular. Depois da decisão, as fotos são apagadas.']] as const).map(([o, t, s]) => <li key={o}><span>{o === 'rosto' ? <i className="grid h-[52px] w-[52px] place-items-center rounded-[17px] bg-[#03282B] text-[#04C6BF]"><ScanFace size={29} strokeWidth={1.8} /></i> : <Obj nome={o} />}</span><div><b>{t}</b><p>{s}</p></div></li>)}</ul>
        {eu && eu.status !== 'nova' && <div className={`rc-s mt-6 ${eu.status}`} data-testid="onb-voce" data-status={eu.status}><div><b>{eu.status === 'aprovado' ? 'Identidade conferida' : eu.status === 'analise' ? 'Recebemos suas fotos' : 'Envie de novo'}</b><p>{eu.status === 'aprovado' ? 'Tudo certo.' : eu.status === 'analise' ? `${ate(eu.prazo)}. Pode seguir.` : eu.motivo}</p></div></div>}
        <div className="mt-auto space-y-2 pt-8">{eu && (eu.status === 'nova' || eu.status === 'recusado') && <Button className="w-full py-4 text-[16px]" onClick={() => setVerifica(true)} data-testid="onb-verificar">Verificar agora</Button>}<Button variant={eu && (eu.status === 'nova' || eu.status === 'recusado') ? 'secondary' : undefined} className="w-full py-4 text-[16px]" onClick={() => setStep(VOCE + 1)} data-testid="button-onb-next">{eu && (eu.status === 'nova' || eu.status === 'recusado') ? 'Fazer depois' : 'Continuar'} <ChevronRight size={18} /></Button></div>
        {verifica && <EnvioIdentidade base="" nome={eu?.nome ?? ''} onClose={() => setVerifica(false)} onFeito={() => { setVerifica(false); void vejaEu(); }} />}
      </section>}

      {step === PLANO && <section className="mt-2 flex flex-1 flex-col">
        <h1 className="text-[32px] font-bold leading-[1.08] tracking-[-.03em]">{plano && !semPlano.length ? 'Plano ativo' : 'Ative o plano'}</h1>
        <p className="mt-2 text-[16px] leading-relaxed text-muted-foreground">Com ele, você recebe os avisos e vê o transporte no mapa. Não precisa comprar nenhum aparelho.</p>
        {plano ? <div className="mt-6 space-y-4"><DeQuem d={plano} onFeito={verPlano} />
          <div className="group-ios">{plano.children.map(c => <div key={c.id} className="flex items-center gap-3 px-4 py-3"><Face kid={c} size={42} /><b className="min-w-0 flex-1 truncate text-[16.5px]">{c.name}</b>{semPlano.includes(c) ? <span className="whitespace-nowrap text-[15.5px]"><b>{real(plano.prices.mensal)}</b> por mês</span> : <Check size={20} className="text-[#0f9a88]" />}</div>)}</div>
          {pedido && <p className="rounded-[18px] bg-foreground/[.06] p-4 text-[15.5px]" role="status">Pedido <b>{pedido}</b> criado. O ELO entra em contato para combinar o pagamento.</p>}</div> : <div className="skeleton mt-6 h-32 rounded-[22px]" />}
        {error && <p className="mt-3 rounded-xl bg-destructive/10 p-3 text-sm text-destructive" role="alert">{error}</p>}
        <div className="mt-auto space-y-2 pt-8">{vez1.length > 0 && !pedido && <Button className="w-full py-4 text-[16px]" disabled={busy} onClick={() => { setBusy(true); setError(''); assina(vez1.map(c => c.id)).then(c => { if (c) setPedido(c); }).catch(e => setError((e as Error).message)).finally(() => setBusy(false)); }} data-testid="onb-pagar">{busy ? 'Aguarde…' : `Ativar por ${real(plano!.prices.mensal * vez1.length)} por mês`}</Button>}<Button variant={vez1.length && !pedido ? 'secondary' : undefined} className="w-full py-4 text-[16px]" onClick={() => setStep(PLANO + 1)} data-testid="button-onb-next">{vez1.length && !pedido ? 'Fazer depois' : 'Continuar'} <ChevronRight size={18} /></Button></div>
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
        <h1 className="text-[32px] font-bold leading-[1.08] tracking-[-.03em]">Ative as notificações</h1>
        <p className="mt-2 text-[16px] leading-relaxed text-muted-foreground">O transporte saiu, está chegando, embarcou, desembarcou: chega na tela, mesmo com o app fechado.</p>
        <div className="group-ios mt-6"><AvisosRow /></div>
        <div className="mt-auto pt-8"><Button className="w-full py-4 text-[16px]" onClick={done} data-testid="button-onb-finish">Começar a usar o ELO <ChevronRight size={18} /></Button></div>
      </section>}
    </div>
  </div>;
}
