import { Selo } from '@/selo';
import { useEffect, useState } from 'react';
import { Bus, Check, FileText, HeartPulse, Phone, School, TriangleAlert, UsersRound, X } from 'lucide-react';
import { Button, Card, Field, SectionTitle } from '@/components/elo-ui';
import { api, bahiaToday, Face } from '@/trajeto';

/** O que os pais liberaram: alergia, observação de saúde e telefone. */
export type Ficha = { allergies: string | null; notes: string | null; phone: string | null };
export type Busca = { nome: string; quem: string; /** Só vale neste dia. */ dia?: string };
type FichaView = { allergies: string | null; notes: string | null; phone: string | null; accountPhone: string; busca: Busca[]; transport: boolean; school: boolean; hasVan: boolean; escola: { name: string; code: string; city: string } | null };

export const telHref = (phone: string) => { const d = phone.replace(/\D/g, ''); return `tel:${d.length > 11 ? `+${d}` : `0${d}`}`; };
export const fmtPhone = (raw: string) => { const d = raw.replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, ''); return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : d.length === 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : raw; };

function Switch({ on, label, detail, icon: Icon, onClick, disabled, testId }: { on: boolean; label: string; detail: string; icon: React.ElementType; onClick: () => void; disabled?: boolean; testId: string }) {
  return <button type="button" role="switch" aria-checked={on} disabled={disabled} onClick={onClick} className="flex w-full items-center gap-3 py-3 text-left disabled:opacity-50" data-testid={testId}>
    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-muted text-primary"><Icon size={18} /></span>
    <span className="min-w-0 flex-1"><strong className="block text-[15px]">{label}</strong><small className="block text-[13px] text-muted-foreground">{detail}</small></span>
    <span className={`relative h-[30px] w-[50px] shrink-0 rounded-full transition ${on ? 'bg-[#1fbfa9]' : 'bg-foreground/15'}`}><i className={`absolute top-[3px] h-6 w-6 rounded-full bg-white shadow transition-all ${on ? 'left-[23px]' : 'left-[3px]'}`} /></span>
  </button>;
}

/** Pais: ficha da criança e escola conectada. */
const PARENTESCO = ['Mãe', 'Pai', 'Avó', 'Avô', 'Tia', 'Tio', 'Irmã', 'Irmão', 'Outro'];
/** Quem, além do transporte, pode pegar a criança. A escola e o motorista conferem o nome na hora. */
function QuemBusca({ childId, name, lista, onSalvou }: { childId: number; name: string; lista: Busca[]; onSalvou: (v: FichaView) => void }) {
  const [novo, setNovo] = useState<Busca | null>(null), [erro, setErro] = useState(''), [busy, setBusy] = useState(false);
  const salva = async (busca: Busca[]) => { setBusy(true); setErro(''); try { onSalvou(await api<FichaView>(`/children/${childId}/busca`, { method: 'PUT', body: JSON.stringify({ busca }) })); setNovo(null); } catch (e) { setErro((e as Error).message); } finally { setBusy(false); } };
  return <Card className="mt-6" data-testid="card-busca"><SectionTitle title="Quem pode buscar" /><p className="-mt-1 mb-3 text-sm text-muted-foreground">A escola e o motorista conectados veem estes nomes. Quem busca mostra o documento.</p>
    {lista.map((b, i) => <div key={b.nome} className="flex min-h-[52px] items-center gap-3 border-t border-border"><span className="min-w-0 flex-1"><strong className="block truncate text-[15.5px]">{b.nome}</strong>{(b.quem || b.dia) && <small className="text-[13.5px] text-muted-foreground">{[b.quem, b.dia && (b.dia === bahiaToday() ? 'só hoje' : `só em ${b.dia.slice(8)}/${b.dia.slice(5, 7)}`)].filter(Boolean).join(' · ')}</small>}</span><button type="button" className="min-h-[44px] px-2 text-[14px] font-semibold text-muted-foreground" disabled={busy} onClick={() => { if (confirm(`Tirar ${b.nome} da lista de ${name}?`)) void salva(lista.filter((_, x) => x !== i)); }}>Tirar</button></div>)}
    {novo ? <form className="mt-3 space-y-3" onSubmit={e => { e.preventDefault(); void salva([...lista, novo]); }}><Field label="Nome completo" value={novo.nome} maxLength={60} onChange={e => setNovo({ ...novo, nome: e.target.value })} placeholder="Como está no documento" data-testid="busca-nome" /><div className="flex flex-wrap gap-2" role="group" aria-label="Quem é">{PARENTESCO.map(p => <button key={p} type="button" aria-pressed={novo.quem === p} className={`min-h-[40px] rounded-full px-4 text-[14.5px] font-semibold ${novo.quem === p ? 'bg-foreground text-background' : 'bg-foreground/[.07]'}`} onClick={() => setNovo({ ...novo, quem: p })}>{p}</button>)}</div><div className="leitura" data-modo={novo.dia ? 'nfc' : 'qr'} role="group" aria-label="Até quando vale"><button type="button" aria-pressed={!novo.dia} onClick={() => setNovo({ ...novo, dia: undefined })}>Sempre</button><button type="button" aria-pressed={!!novo.dia} onClick={() => setNovo({ ...novo, dia: bahiaToday() })} data-testid="busca-hoje">Só hoje</button></div><div className="flex gap-2"><Button disabled={busy || novo.nome.trim().length < 3} data-testid="busca-salvar">{busy ? 'Salvando…' : 'Colocar na lista'}</Button><Button type="button" variant="ghost" onClick={() => setNovo(null)}>Cancelar</Button></div></form>
      : lista.length < 8 && <Button type="button" variant="secondary" className="mt-3" onClick={() => setNovo({ nome: '', quem: '' })} data-testid="busca-nova">Adicionar pessoa</Button>}
    {erro && <p className="mt-3 text-sm font-semibold text-destructive" role="alert">{erro}</p>}</Card>;
}
export function ParentFicha({ childId, name }: { childId: number; name: string }) {
  const [data, setData] = useState<FichaView | null>(null);
  const [form, setForm] = useState({ allergies: '', notes: '', phone: '', transport: false, school: false });
  const [state, setState] = useState<'idle' | 'busy' | 'saved'>('idle');
  const [error, setError] = useState('');
  const [code, setCode] = useState('');
  const [found, setFound] = useState<{ name: string; city: string; code: string } | null>(null);
  const [schoolError, setSchoolError] = useState('');
  const apply = (v: FichaView) => { setData(v); setForm({ allergies: v.allergies ?? '', notes: v.notes ?? '', phone: v.phone ?? v.accountPhone, ...(v.allergies || v.notes || v.phone ? { transport: v.transport, school: v.school } : { transport: v.hasVan, school: !!v.escola }) }); };
  useEffect(() => { api<FichaView>(`/children/${childId}/ficha`).then(apply).catch(() => undefined); }, [childId]);
  if (!data) return null;
  const edit = (patch: Partial<typeof form>) => { setForm(f => ({ ...f, ...patch })); setState('idle'); };
  const save = async () => {
    setState('busy'); setError('');
    try { apply(await api<FichaView>(`/children/${childId}/ficha`, { method: 'PUT', body: JSON.stringify(form) })); setState('saved'); }
    catch (e) { setError((e as Error).message); setState('idle'); }
  };
  const search = async () => { setSchoolError(''); try { setFound(await api(`/escolas/${code}`)); } catch (e) { setFound(null); setSchoolError((e as Error).message); } };
  const setSchool = async (value: string | null) => {
    setSchoolError('');
    try { apply(await api<FichaView>(`/children/${childId}/escola`, { method: 'PUT', body: JSON.stringify({ code: value }) })); setFound(null); setCode(''); }
    catch (e) { setSchoolError((e as Error).message); }
  };
  return <>
    <Card className="mt-6" data-testid="card-escola"><SectionTitle title="Painel da escola" />
      {data.escola ? <div className="flex items-center gap-3"><span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-muted text-primary"><School size={19} /></span><div className="min-w-0 flex-1"><strong className="block truncate text-[15px]">{data.escola.name}</strong><small className="text-[13px] text-muted-foreground">Vê embarque, chegada e faltas de {name}</small></div><button onClick={() => { if (confirm(`Desconectar ${data.escola!.name}?`)) setSchool(null); }} className="text-[13.5px] font-semibold text-muted-foreground" data-testid="button-school-off">Desconectar</button></div>
        : found ? <div className="rounded-2xl bg-muted/60 p-4"><p className="text-[17px] font-bold">{found.name}</p><p className="mt-1 text-[14px] text-muted-foreground">{found.city && `${found.city}. `}A escola vai ver o nome, a foto, o transporte, os embarques e as faltas de {name}. Você pode desconectar quando quiser.</p><div className="mt-4 flex gap-2"><Button onClick={() => setSchool(found.code)} data-testid="button-school-confirm">Conectar</Button><Button variant="ghost" onClick={() => setFound(null)}>Cancelar</Button></div></div>
        : <><p className="-mt-1 mb-3 text-sm text-muted-foreground">A escola usa o ELO? Digite o código que ela enviou para ela ver a chegada e a saída.</p><form className="flex gap-2" onSubmit={e => { e.preventDefault(); search(); }}><input value={code} onChange={e => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} maxLength={6} placeholder="Código" aria-label="Código da escola" className="min-w-0 flex-1 rounded-xl border border-input bg-background px-4 py-3 text-center text-[17px] font-bold tracking-[.2em] outline-none focus:border-primary" data-testid="input-school-code" /><Button disabled={code.length < 6} data-testid="button-school-search">Buscar</Button></form></>}
      {schoolError && <p className="mt-3 text-sm font-semibold text-destructive">{schoolError}</p>}
    </Card>
    <QuemBusca childId={childId} name={name} lista={data.busca} onSalvou={apply} />
    <Card className="mt-6" data-testid="card-ficha"><SectionTitle title="Ficha de saúde e contato" />
      <p className="-mt-1 mb-4 text-sm text-muted-foreground">Para uma emergência no caminho. Só aparece para quem você liberar.</p>
      <div className="space-y-3">
        <Field label="Alergias" value={form.allergies} onChange={e => edit({ allergies: e.target.value })} placeholder="Ex.: amendoim, dipirona" maxLength={300} data-testid="input-ficha-allergies" />
        <Field label="O que precisam saber" value={form.notes} onChange={e => edit({ notes: e.target.value })} placeholder="Ex.: usa bombinha, fica na mochila" maxLength={500} data-testid="input-ficha-notes" />
        <Field label="Telefone para ligar" type="tel" inputMode="tel" value={form.phone} onChange={e => edit({ phone: e.target.value })} data-testid="input-ficha-phone" />
      </div>
      <div className="mt-3 divide-y divide-border">
        <Switch on={form.transport} label="Liberar para o motorista" detail="Vê a ficha e liga com um toque" icon={Bus} onClick={() => edit({ transport: !form.transport })} testId="switch-ficha-transport" />
        <Switch on={form.school} disabled={!data.escola} label="Liberar para a escola" detail={data.escola ? data.escola.name : 'Conecte a escola primeiro'} icon={School} onClick={() => edit({ school: !form.school })} testId="switch-ficha-school" />
      </div>
      {error && <p className="mt-2 text-sm font-semibold text-destructive">{error}</p>}
      <Button onClick={save} disabled={state === 'busy'} className="mt-3 w-full !py-3.5" data-testid="button-ficha-save">{state === 'saved' ? <><Check size={17} /> Salvo</> : state === 'busy' ? 'Salvando…' : 'Salvar ficha'}</Button>
    </Card>
  </>;
}

/** Conteúdo da ficha, igual para o motorista e para os painéis. */
export function FichaBody({ ficha, docs, busca = [], onLight = false }: { busca?: Busca[]; ficha: Ficha | null; docs: { id: number; name: string; url?: string }[]; onLight?: boolean }) {
  return <div className={`space-y-3 ${onLight ? '' : 'text-foreground'}`}>
    {ficha?.phone && <a href={telHref(ficha.phone)} className="flex items-center justify-center gap-2.5 rounded-2xl bg-[#0f8f80] px-5 py-4 text-[17px] font-semibold text-white" data-testid="link-call-parent"><Phone size={20} />Ligar para o responsável</a>}
    {ficha?.phone && <p className="text-center text-[13.5px] text-muted-foreground">{fmtPhone(ficha.phone)}</p>}
    {ficha?.allergies && <div className="flex gap-3 rounded-2xl bg-[#ffe9e6] p-4 text-[#8a1c12] dark:bg-[#3a1512] dark:text-[#ffb4aa]" data-testid="ficha-allergies"><TriangleAlert size={20} className="mt-0.5 shrink-0" /><div><strong className="block text-[13px]">Alergia</strong><p className="text-[16px] font-semibold">{ficha.allergies}</p></div></div>}
    {ficha?.notes && <div className="flex gap-3 rounded-2xl bg-muted/70 p-4" data-testid="ficha-notes"><HeartPulse size={20} className="mt-0.5 shrink-0 text-primary" /><div><strong className="block text-[13px] text-muted-foreground">Precisa saber</strong><p className="text-[15.5px]">{ficha.notes}</p></div></div>}
    {docs.map(doc => <a key={doc.id} href={doc.url} target="_blank" rel="noreferrer" className="flex items-center gap-3 rounded-2xl bg-muted/70 p-3.5" data-testid={`shared-doc-${doc.id}`}><FileText size={20} className="shrink-0 text-primary" /><strong className="min-w-0 flex-1 truncate text-[15px]">{doc.name}</strong><span className="text-[13px] font-semibold text-muted-foreground">Abrir</span></a>)}
    {busca.length > 0 && <div className="flex gap-3 rounded-2xl bg-muted/70 p-4" data-testid="ficha-busca"><UsersRound size={20} className="mt-0.5 shrink-0 text-primary" /><div className="min-w-0"><strong className="block text-[13px] text-muted-foreground">Pode buscar</strong>{busca.map(b => <p key={b.nome} className="text-[15.5px]"><b className="font-semibold">{b.nome}</b>{b.quem && ` · ${b.quem}`}</p>)}</div></div>}
    {!ficha && <p className="rounded-2xl bg-muted/70 p-4 text-[14.5px] text-muted-foreground">Os pais ainda não liberaram a ficha de saúde e o telefone.</p>}
    {ficha && !ficha.allergies && !ficha.notes && <p className="text-[14px] text-muted-foreground">Nenhuma alergia ou observação informada pelos pais.</p>}
  </div>;
}

/** Motorista: ficha da criança com ligação em um toque. */
export function KidSheet({ kid, onClose }: { kid: { id: number; name: string; photoUrl?: string | null; verified?: boolean; busca?: Busca[]; ficha?: Ficha | null; documents?: { id: number; name: string; url?: string }[] }; onClose: () => void }) {
  return <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/45 sm:items-center" onClick={onClose} role="dialog" aria-modal="true" aria-label={`Ficha de ${kid.name}`} data-testid="kid-sheet">
    <div className="max-h-[88dvh] w-full max-w-md overflow-y-auto rounded-t-[28px] bg-card p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:rounded-[28px]" onClick={e => e.stopPropagation()}>
      <div className="mb-4 flex items-center gap-3"><Face kid={kid} size={52} /><h3 className="min-w-0 flex-1 truncate text-[22px] font-bold">{kid.name}</h3><button onClick={onClose} className="grid h-10 w-10 place-items-center rounded-full bg-muted" aria-label="Fechar"><X size={18} /></button></div>
      {kid.verified && <p className="-mt-1 mb-4"><Selo texto="Responsável com identidade verificada" /></p>}
      <FichaBody busca={kid.busca} ficha={kid.ficha ?? null} docs={kid.documents ?? []} />
    </div>
  </div>;
}
