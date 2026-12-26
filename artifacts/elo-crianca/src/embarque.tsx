import { tocar } from '@/som';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'wouter';
import { Building2, Check, Copy, House, MapPin, Send, Volume2, X } from 'lucide-react';
import { useListChildren, getListChildrenQueryKey } from '@workspace/api-client-react';
import { Button, Card, Field, PageHeader } from '@/components/elo-ui';
import { EloSymbol } from '@/components/brand';
import { api, Face, kidName, PlacesEditor, photoSrc, type Kid, type Places } from '@/trajeto';

type Kind = 'casa' | 'condominio' | 'ponto';
type Place = { kind: Kind; unit: string | null; note: string | null; label: string | null; set: boolean; hasVan: boolean; gate: { name: string; code: string; url: string | null; active: boolean; today: { status: string; byName: string | null; time: string | null } | null } | null };
const KINDS: { id: Kind; title: string; text: string; Icon: typeof House }[] = [
  { id: 'casa', title: 'Em casa', text: 'O transporte para na porta', Icon: House },
  { id: 'condominio', title: 'No condomínio', text: 'A portaria vê quem está chegando e libera', Icon: Building2 },
  { id: 'ponto', title: 'Ponto de encontro', text: 'Um lugar combinado com o motorista', Icon: MapPin },
];
const TODAY: Record<string, string> = { esperado: 'Esperando o transporte de hoje', chegando: 'O transporte está chegando na portaria', liberado: 'Portaria liberou', negado: 'Portaria não liberou' };

/** Onde a criança embarca: casa, condomínio com portaria ou ponto de encontro. */
export function EmbarquePage({ AppShell }: { AppShell: React.ComponentType<{ children: React.ReactNode }> }) {
  const { data } = useListChildren({ query: { queryKey: getListChildrenQueryKey() } });
  const kids = (data ?? []) as Kid[];
  const [id, setId] = useState(0);
  const active = id || kids[0]?.id || 0;
  return <AppShell><div className="stagger"><PageHeader title="Embarque" description="Onde o transporte pega e deixa cada criança." />
    {kids.length > 1 && <div className="mb-6 flex w-fit max-w-full gap-1 overflow-x-auto rounded-full bg-foreground/[.06] p-1 [scrollbar-width:none]">{kids.map(k => <button key={k.id} onClick={() => setId(k.id)} className={`flex shrink-0 items-center gap-2 rounded-full py-1 pl-1 pr-3.5 text-[15px] font-semibold ${active === k.id ? 'bg-card shadow-[0_2px_8px_rgba(11,31,30,.12)]' : 'text-foreground/70'}`} data-testid={`embarque-kid-${k.id}`}><Face kid={k} size={30} />{kidName(k)}</button>)}</div>}
    {active ? <Editor key={active} childId={active} name={kidName(kids.find(k => k.id === active))} /> : data ? <Card><p className="text-[17px] font-bold">Cadastre a criança primeiro</p><p className="mt-1 text-[15px] text-muted-foreground">Depois é só dizer onde ela embarca.</p><a href="/criancas" className="mt-4 inline-flex rounded-2xl bg-foreground px-5 py-3 font-semibold text-background">Adicionar criança</a></Card> : null}
  </div></AppShell>;
}

function Editor({ childId, name }: { childId: number; name: string }) {
  const [p, setP] = useState<Place | null>(null); const [places, setPlaces] = useState<Places>({ home: null, school: null });
  const [unit, setUnit] = useState(''); const [note, setNote] = useState(''); const [gate, setGate] = useState(''); const [join, setJoin] = useState(false);
  const [msg, setMsg] = useState(''); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const base = `/children/${childId}`;
  const put = (r: Place) => { setP(r); setUnit(r.unit ?? ''); setNote(r.note ?? ''); };
  // Outra pessoa da família mudou enquanto a tela estava aberta: o campo acompanha, a não ser que esteja sendo escrito aqui.
  const veio = useRef<Place | null>(null); veio.current = p;
  const segue = (r: Place) => { const a = veio.current; setP(r); setUnit(u => (u === (a?.unit ?? '') ? r.unit ?? '' : u)); setNote(n => (n === (a?.note ?? '') ? r.note ?? '' : n)); };
  const load = useCallback(() => Promise.all([api<Place>(`${base}/embarque`).then(put), api<{ places?: Places }>(`${base}/van`).then(v => setPlaces(v.places ?? { home: null, school: null }))]).catch(e => setError((e as Error).message)), [base]);
  useEffect(() => { load(); const t = setInterval(() => { if (!document.hidden) api<Place>(`${base}/embarque`).then(segue).catch(() => {}); }, 8000); return () => clearInterval(t); }, [load, base]);
  const run = async (fn: () => Promise<Place>, ok: string) => { setBusy(true); setMsg(''); setError(''); try { put(await fn()); setMsg(ok); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } };
  const save = (kind: Kind) => run(() => api<Place>(`${base}/embarque`, { method: 'PUT', body: JSON.stringify({ kind, unit, note }) }), 'Salvo. O motorista já vê.');
  if (!p) return <div className="skeleton h-72 rounded-[22px]" />;
  const share = p.gate?.url ? `https://wa.me/?text=${encodeURIComponent(`Olá! Este é o link da portaria do ${p.gate.name} no ELO. Mostra qual transporte escolar está chegando, com foto do motorista e placa, e tem o botão para liberar:\n${p.gate.url}`)}` : '';
  return <div className="grid items-start gap-5 lg:grid-cols-2">
    <div className="space-y-5">
      <div className="grid gap-2.5" role="radiogroup" aria-label="Onde embarca">{KINDS.map(k => <button key={k.id} type="button" role="radio" aria-checked={p.kind === k.id} disabled={busy} className={`opt ${p.kind === k.id ? 'on' : ''}`} onClick={() => p.kind !== k.id && save(k.id)} data-testid={`embarque-${k.id}`}><span className="ico"><k.Icon size={21} /></span><span className="min-w-0 flex-1"><b className="block text-[16.5px]">{k.title}</b><small className="text-[14px] text-muted-foreground">{k.text}</small></span>{p.kind === k.id && <Check size={20} className="text-[#12a392]" />}</button>)}</div>
      <Card><h2 className="text-[19px] font-bold tracking-[-.02em]">{p.kind === 'ponto' ? 'Ponto de encontro e escola' : 'Endereços'}</h2>{p.kind === 'ponto' && <p className="mt-1 text-[14px] text-muted-foreground">Em "Casa", marque o lugar combinado.</p>}<div className="mt-2"><PlacesEditor childId={childId} places={places} onSaved={load} /></div></Card>
    </div>
    <div className="space-y-5">
      <Card><h2 className="mb-3 text-[19px] font-bold tracking-[-.02em]">Recado para o motorista</h2><div className="space-y-3.5">
        {p.kind === 'condominio' && <Field label="Torre, bloco e apartamento" value={unit} onChange={e => setUnit(e.target.value)} placeholder="Torre B, 402" data-testid="embarque-unit" />}
        <Field label={p.kind === 'ponto' ? 'Como achar o ponto' : 'Referência (opcional)'} value={note} onChange={e => setNote(e.target.value)} placeholder={p.kind === 'ponto' ? 'Em frente à padaria, na esquina' : 'Portão azul, tocar o interfone'} data-testid="embarque-note" /></div>
        <Button className="mt-4" disabled={busy} onClick={() => save(p.kind)} data-testid="embarque-save">Salvar</Button></Card>
      {p.kind === 'condominio' && <Card><h2 className="text-[19px] font-bold tracking-[-.02em]">Portaria</h2>
        {!p.set ? <p className="mt-2 text-[15px] text-muted-foreground">Marque primeiro o endereço de casa.</p> : p.gate ? <>
          <p className="mt-2 text-[16.5px] font-semibold">{p.gate.name}</p>
          {p.gate.today && <p className={`mt-2 rounded-2xl px-4 py-3 text-[15px] font-semibold ${p.gate.today.status === 'liberado' ? 'bg-[#dff6f1] text-[#0b5f57]' : p.gate.today.status === 'negado' ? 'bg-[#fde4e1] text-[#8f1d13]' : 'bg-foreground/[.06]'}`} data-testid="embarque-hoje">{TODAY[p.gate.today.status]}{p.gate.today.time ? ` às ${p.gate.today.time}${p.gate.today.byName ? `, por ${p.gate.today.byName}` : ''}` : ''}</p>}
          {!p.hasVan && <p className="mt-2 text-[14.5px] text-muted-foreground">Conecte {name} ao transporte para a portaria saber quem esperar.</p>}
          {p.gate.url ? <><p className="mt-3 text-[15px] text-muted-foreground">{p.gate.active ? 'A portaria já abriu o link.' : 'Falta enviar o link para a portaria.'} Quem tem o link vê os transportes do condomínio, então mande só para a portaria.</p><div className="mt-3 grid gap-2 sm:grid-cols-2"><a className="flex items-center justify-center gap-2 rounded-xl bg-[#1f8f4e] px-4 py-3 font-semibold text-white" href={share} target="_blank" rel="noreferrer" data-testid="embarque-whats"><Send size={16} />Enviar no WhatsApp</a><button className="flex items-center justify-center gap-2 rounded-xl bg-foreground/[.07] px-4 py-3 font-semibold" onClick={() => navigator.clipboard?.writeText(p.gate!.url!).then(() => setMsg('Link copiado.'))}><Copy size={16} />Copiar link</button></div></> : <p className="mt-3 text-[15px] text-muted-foreground">Quem criou esta portaria já cuida do link do porteiro.</p>}
          <p className="mt-4 text-[14.5px] text-muted-foreground">Outros moradores entram com o código <b className="tracking-[.12em] text-foreground">{p.gate.code}</b></p>
          <button className="mt-3 text-[14px] font-semibold text-destructive" onClick={() => { if (confirm('Sair desta portaria? O porteiro deixa de ver esta criança.')) run(() => api<Place>(`${base}/portaria`, { method: 'DELETE' }), 'Pronto.'); }}>Sair desta portaria</button>
        </> : <form className="mt-3" onSubmit={e => { e.preventDefault(); run(() => api<Place>(`${base}/portaria`, { method: 'POST', body: JSON.stringify(join ? { code: gate } : { name: gate }) }), join ? 'Portaria conectada.' : 'Portaria criada. Agora envie o link.'); }}>
          <Field label={join ? 'Código da portaria' : 'Nome do condomínio'} value={gate} onChange={e => setGate(join ? e.target.value.toUpperCase().slice(0, 6) : e.target.value)} placeholder={join ? 'ABC234' : 'Condomínio Mar Azul'} required data-testid="embarque-gate" />
          <Button className="mt-3" disabled={busy} data-testid="embarque-gate-save">{join ? 'Entrar' : 'Criar portaria'}</Button><button type="button" className="ml-4 text-[14.5px] font-semibold underline" onClick={() => { setJoin(!join); setGate(''); }}>{join ? 'Criar uma nova' : 'Já tenho um código'}</button></form>}
      </Card>}
      {error && <p className="rounded-2xl bg-destructive/10 px-4 py-3 text-[15px] font-semibold text-destructive" role="alert">{error}</p>}{msg && <p className="text-[15px] font-semibold text-[#0f8f80] dark:text-[#4fe0c9]" role="status">{msg}</p>}
    </div>
  </div>;
}

/* ---------- Tela do porteiro ---------- */
type GateVan = { id: number; driverName: string; photoUrl: string | null; plate: string | null; model: string | null; company: string | null; badge: string | null; live: boolean; meters: number | null; status: string; byName: string | null; decidedAt: string | null; kids: { unit: string | null }[] };
type GateBoard = { name: string; time: string; period: string; vans: GateVan[]; log: { id: number; driverName: string; status: string; byName: string | null; date: string; time: string }[] };
const far = (m: number) => (m < 1000 ? `a ${Math.max(50, Math.round(m / 50) * 50)} m` : `a ${(m / 1000).toFixed(1).replace('.', ',')} km`);

export function PortariaPage() {
  const { code = '' } = useParams<{ code: string }>();
  const [key] = useState(() => { const k = new URLSearchParams(window.location.search).get('k'); try { if (k) { localStorage.setItem(`elo.portaria.${code}`, k); window.history.replaceState(null, '', window.location.pathname); } return k ?? localStorage.getItem(`elo.portaria.${code}`) ?? ''; } catch { return k ?? ''; } });
  const [d, setD] = useState<GateBoard | null>(null); const [error, setError] = useState(''); const [dead, setDead] = useState(false);
  const [who, setWho] = useState(() => { try { return localStorage.getItem('elo.porteiro') ?? ''; } catch { return ''; } }); const [sound, setSound] = useState(false);
  const audio = useRef(false), rung = useRef(new Set<number>());
  const ring = () => { if (audio.current) tocar('portaria', { sempre: true }); };
  const req = useCallback(async <T,>(path: string, init?: RequestInit) => { const r = await fetch(`/api/portaria/${encodeURIComponent(code)}${path}`, { ...init, headers: { 'Content-Type': 'application/json', 'x-gate-key': key } }); const j = await r.json().catch(() => ({})); if (!r.ok) { if (r.status === 403) setDead(true); throw new Error((j as { error?: string }).error ?? 'Sem conexão'); } return j as T; }, [code, key]);
  const load = useCallback(() => req<GateBoard>('').then(r => { setD(r); setError(''); for (const v of r.vans) { if (v.status !== 'chegando') rung.current.delete(v.id); else if (!rung.current.has(v.id)) { rung.current.add(v.id); ring(); navigator.vibrate?.([200, 100, 200]); } } }).catch(e => setError((e as Error).message)), [req]);
  useEffect(() => { load(); const t = setInterval(load, 5000); return () => clearInterval(t); }, [load]);
  // Tela sempre acesa na portaria, quando o navegador permite.
  useEffect(() => { let lock: { release: () => Promise<void> } | null = null; const ask = () => (navigator as unknown as { wakeLock?: { request: (t: string) => Promise<{ release: () => Promise<void> }> } }).wakeLock?.request('screen').then(l => { lock = l; }).catch(() => {}); ask(); const back = () => { if (!document.hidden) { ask(); load(); } }; document.addEventListener('visibilitychange', back); return () => { document.removeEventListener('visibilitychange', back); lock?.release().catch(() => {}); }; }, [load]);
  const decide = async (v: GateVan, ok: boolean) => { try { await req('/decisao', { method: 'POST', body: JSON.stringify({ vanId: v.id, ok, byName: who.trim() }) }); try { localStorage.setItem('elo.porteiro', who.trim()); } catch { /* modo privado */ } await load(); } catch (e) { setError((e as Error).message); } };
  if (dead) return <div className="gate grid place-items-center px-6 text-center"><div><EloSymbol className="mx-auto h-9 w-auto text-[#04C6BF]" /><h1 className="mt-6 text-[26px] font-bold">Link sem acesso</h1><p className="mt-2 text-[16px] text-white/80">Peça o link da portaria ao morador que usa o ELO.</p></div></div>;
  return <div className="gate"><div className="gate-in">
    <header className="flex flex-wrap items-center gap-x-4 gap-y-3"><EloSymbol className="h-7 w-auto shrink-0 text-[#04C6BF]" /><div className="min-w-0 flex-1 basis-[200px]"><h1 className="truncate text-[22px] font-bold tracking-[-.02em]">{d?.name ?? 'Portaria'}</h1><p className="text-[14.5px] text-white/75">{d ? `Transporte escolar · ${d.time}` : 'Carregando'}</p></div><input value={who} onChange={e => setWho(e.target.value)} placeholder="Seu nome" aria-label="Nome do porteiro" className="w-full rounded-xl sm:w-[190px] px-3.5 py-3 text-[16px] text-white outline-none placeholder:text-white/70 focus:ring-2 focus:ring-[#4fe0c9]" style={{ background: 'rgba(255,255,255,.12)' }} data-testid="gate-who" /></header>
    {!sound && <button className="mt-4 flex w-full items-center justify-center gap-2.5 rounded-2xl bg-[#a6efe6] px-4 py-3.5 text-[16px] font-bold text-[#0b1f1e]" onClick={() => { audio.current = true; setSound(true); ring(); }} data-testid="gate-sound"><Volume2 size={19} />Ligar aviso sonoro</button>}
    {error && <p className="mt-4 rounded-2xl bg-[#5a1d17] px-4 py-3 font-semibold" role="alert">{error}</p>}
    <div className="mt-5 grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-2">{d?.vans.map(v => <article key={v.id} className={`gate-car ${v.status === 'chegando' ? 'near' : ''}`} data-testid={`gate-van-${v.id}`}>
      <p className="mb-3 text-[15px] font-semibold">{v.status === 'chegando' ? `Chegando${v.meters !== null ? `, ${far(v.meters)}` : ''}` : v.status === 'liberado' ? `Liberado às ${v.decidedAt}` : v.status === 'negado' ? `Não liberado às ${v.decidedAt}` : v.live && v.meters !== null ? `A caminho, ${far(v.meters)}` : 'Ainda não saiu'}</p>
      <div className="flex items-center gap-4">{v.photoUrl ? <img className="ph" src={photoSrc(v.photoUrl)} alt={`Foto de ${v.driverName}`} /> : <span className="ph grid place-items-center text-[28px] font-bold">{v.driverName.slice(0, 1)}</span>}<div className="min-w-0 flex-1"><h2 className="truncate text-[21px] font-bold leading-tight">{v.driverName}</h2><p className="truncate text-[15px] text-white/80">{[v.model, v.company].filter(Boolean).join(' · ') || 'Transporte escolar'}</p></div></div>
      <div className="mt-3.5 flex flex-wrap items-center gap-3">{v.plate ? <span className="gate-plate">{v.plate}</span> : <span className="text-[15px] text-white/80">Placa não informada</span>}{v.badge && <a href={`/cracha/${v.badge}`} target="_blank" rel="noreferrer" className="text-[15px] font-semibold underline underline-offset-4">Ver crachá</a>}</div>
      <p className="mt-3.5 text-[16px]">{v.kids.length === 1 ? '1 criança' : `${v.kids.length} crianças`}{v.kids.some(k => k.unit) && ` · ${[...new Set(v.kids.map(k => k.unit).filter(Boolean))].join(', ')}`}</p>
      {v.status === 'liberado' || v.status === 'negado' ? <button className="gate-no mt-4 w-full" onClick={() => decide(v, v.status === 'negado')}>{v.status === 'liberado' ? 'Cancelar liberação' : 'Liberar agora'}</button> : <div className="mt-4 flex gap-3"><button className="gate-go" onClick={() => decide(v, true)} data-testid={`gate-ok-${v.id}`}><Check size={21} className="mr-2 inline" strokeWidth={3} />Liberar</button><button className="gate-no" onClick={() => decide(v, false)}><X size={17} className="mr-1 inline" />Não liberar</button></div>}
    </article>)}</div>
    {d && !d.vans.length && <div className="mt-5 rounded-[26px] bg-[#14211f] px-6 py-14 text-center"><p className="text-[20px] font-bold">Nenhum transporte esperado agora</p><p className="mt-2 text-[16px] text-white/80">Quando um estiver perto, ele aparece aqui.</p></div>}
    {!!d?.log.length && <section className="mt-8"><h2 className="mb-2 text-[17px] font-bold">Últimas liberações</h2>{d.log.map(l => <p key={l.id} className="flex justify-between gap-4 border-t border-white/10 py-3 text-[15px]"><span>{l.driverName} · {l.status === 'liberado' ? 'liberado' : 'não liberado'}{l.byName ? ` por ${l.byName}` : ''}</span><span className="text-white/75">{l.date.slice(8)}/{l.date.slice(5, 7)} {l.time}</span></p>)}</section>}
  </div></div>;
}
