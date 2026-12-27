import { guarda } from '@/cofre';
import { useEffect, useState } from 'react';
import { Link, Redirect, useLocation, useParams, useSearch } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { Camera, ChevronRight, Pencil, Plus, Trash2, X } from 'lucide-react';
import { getGetChildQueryKey, getGetDashboardQueryKey, getListChildrenQueryKey, useCreateChild, useDeleteChild, useGetChild, useListChildren, useUpdateChild } from '@workspace/api-client-react';
import { Button, EmptyState, ErrorState, Field, LoadingPage, PageHeader, Skeleton } from '@/components/elo-ui';
import { ChildDocs, type Doc } from '@/documentos';
import { ParentFicha } from '@/ficha';
import { SO_TRANSPORTE } from '@/foco';
import { CriancaExtra } from '@/crianca-extra';
import { enviarFoto } from '@/foto';
import { PulseiraDe } from '@/pulseira';
import { tocar } from '@/som';
import { api, Face, Foto, kidName, photoSrc, PlacesEditor, type Kid, type Places } from '@/trajeto';

type Dados = { name: string; preferredName?: string | null; birthDate?: string | null };
/** Segunda linha do nome: o nome completo, se for diferente do apelido; senão, a idade. */
function subNome(c: Dados) {
  if (c.preferredName && c.preferredName.trim().toLowerCase() !== c.name.trim().toLowerCase()) return c.name;
  if (!c.birthDate) return '';
  const [y, m, d] = c.birthDate.slice(0, 10).split('-').map(Number), n = new Date();
  const age = n.getFullYear() - y - (n.getMonth() + 1 < m || (n.getMonth() + 1 === m && n.getDate() < d) ? 1 : 0);
  return age >= 1 && age < 30 ? `${age} ${age === 1 ? 'ano' : 'anos'}` : '';
}
const nascimento = (v?: string | null) => (v ? v.slice(0, 10).split('-').reverse().join('/') : 'Não informado');

/** Foto redonda e grande: toque para colocar ou trocar. Serve para a criança e para o responsável. */
export function FotoGrande({ src, nome, tamanho = 112, enviar, rotulo, test }: { src?: string | null; nome: string; tamanho?: number; enviar: (path: string) => Promise<void>; rotulo: string; test: string }) {
  const [busy, setBusy] = useState(false), [erro, setErro] = useState('');
  // A foto escolhida aparece na hora, antes mesmo de subir e de salvar.
  const [ver, setVer] = useState('');
  useEffect(() => () => { if (ver) URL.revokeObjectURL(ver); }, [ver]);
  const pick = async (f?: File) => { if (!f) return; setBusy(true); setErro(''); setVer(URL.createObjectURL(f)); try { await enviar(await enviarFoto(f)); tocar('sucesso'); } catch (e) { setVer(''); setErro((e as Error).message || 'Não foi possível enviar a foto'); } finally { setBusy(false); } };
  return <div className="shrink-0"><label className="foto-g" style={{ width: tamanho, height: tamanho }}><span className={busy ? 'opacity-40' : ''}><Foto src={ver || photoSrc(src)} alt={`Foto de ${nome}`} letra={nome.slice(0, 1).toUpperCase()} /></span><em><Camera size={16} /></em><input type="file" accept="image/*" className="sr-only" disabled={busy} aria-label={rotulo} onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; void pick(f); }} data-testid={test} /></label>{erro && <p className="mt-2 max-w-[160px] text-[13px] font-semibold text-destructive" role="alert">{erro}</p>}</div>;
}

export function CriancasPage() {
  const { data, isLoading, isError, refetch } = useListChildren({ query: { queryKey: getListChildrenQueryKey() } });
  const create = useCreateChild(), qc = useQueryClient(), busca = useSearch(), [, go] = useLocation();
  const [nova, setNova] = useState(() => new URLSearchParams(busca).has('nova')), [foto, setFoto] = useState(''), [erro, setErro] = useState('');
  const [form, setForm] = useState({ name: '', preferredName: '', birthDate: '' });
  const salvar = (e: React.FormEvent) => {
    e.preventDefault(); setErro('');
    if (form.name.trim().length < 2) { setErro('Informe o nome da criança.'); return; } if (!form.birthDate) { setErro('Informe a data de nascimento.'); return; }
    create.mutate({ data: { ...form, photoUrl: foto || undefined } }, { onSuccess: c => { tocar('sucesso'); void qc.invalidateQueries({ queryKey: getListChildrenQueryKey() }); void qc.invalidateQueries({ queryKey: getGetDashboardQueryKey() }); go(`/criancas/${(c as { id: number }).id}`, { replace: true }); }, onError: () => setErro('Não deu para salvar agora. Tente de novo.') });
  };
  if (isLoading) return <LoadingPage />;
  if (isError) return <ErrorState onRetry={() => refetch()} />;
  if (nova) return <form className="max-w-xl" onSubmit={salvar}><div className="mb-6 flex items-center justify-between"><h1 className="text-[30px] font-bold leading-none tracking-[-.04em]">Nova criança</h1>{!!data?.length && <button type="button" onClick={() => setNova(false)} className="topo-bt" aria-label="Fechar" data-testid="button-close-child-form"><X size={21} /></button>}</div>
    <div className="mb-6 flex justify-center"><FotoGrande src={foto} nome={form.preferredName || form.name || '+'} tamanho={128} enviar={async p => setFoto(p)} rotulo="Foto da criança" test="input-new-child-photo" /></div>
    <div className="space-y-4"><Field label="Nome completo" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Como está na certidão" data-testid="input-child-name" /><Field label="Como vocês chamam" value={form.preferredName} onChange={e => setForm({ ...form, preferredName: e.target.value })} placeholder="Opcional" data-testid="input-child-preferred-name" /><Field label="Nascimento" type="date" value={form.birthDate} onChange={e => setForm({ ...form, birthDate: e.target.value })} data-testid="input-child-birth-date" /></div>
    {erro && <p className="mt-4 text-[15.5px] font-semibold text-destructive" role="alert">{erro}</p>}<Button type="submit" className="mt-6 w-full !rounded-[16px] !py-4 !text-[17px]" disabled={create.isPending} data-testid="button-save-child">{create.isPending ? 'Salvando…' : 'Salvar'}</Button></form>;
  return <div className="max-w-4xl"><div className="mb-6 flex items-center justify-between"><h1 className="text-[30px] font-bold leading-none tracking-[-.04em]">Crianças</h1><button className="flex h-11 items-center gap-2 rounded-full bg-foreground px-4 text-[15px] font-semibold text-background" onClick={() => setNova(true)} data-testid="button-open-child-form"><Plus size={18} />Adicionar</button></div>
    {data?.length ? <div className="grid grid-cols-2 gap-4 md:grid-cols-3">{(data as (Kid & Dados)[]).map(c => <Link key={c.id} href={`/criancas/${c.id}`} className="bloco !items-center !justify-center gap-3 !py-6 text-center" data-testid={`link-child-${c.id}`}><Face kid={c} size={104} /><span className="w-full min-w-0"><b className="block truncate text-[19px] tracking-[-.025em]">{kidName(c)}</b>{subNome(c) && <small className="block truncate text-[14px] font-normal text-foreground/70">{subNome(c)}</small>}</span></Link>)}</div>
      : <EmptyState title="Comece pelo seu filho" text="Crie o perfil para acompanhar o embarque, o trajeto e a chegada." action={<Button onClick={() => setNova(true)} data-testid="button-empty-add-child"><Plus size={17} /> Adicionar criança</Button>} />}
  </div>;
}

const ABAS = [['perfil', 'Perfil'], ['documentos', 'Documentos'], ['pulseira', 'Pulseira']] as const;
/** Tudo da criança em um lugar: foto, dados, documentos e pulseira. */
export function CriancaPage() {
  const { id } = useParams<{ id: string }>(), childId = Number(id), [, go] = useLocation(), busca = useSearch(), qc = useQueryClient();
  const aba = ABAS.find(a => a[0] === new URLSearchParams(busca).get('aba'))?.[0] ?? 'perfil';
  const { data: child, isLoading, refetch } = useGetChild(childId, { query: { enabled: !!childId, queryKey: getGetChildQueryKey(childId) } });
  const { data: lista } = useListChildren({ query: { queryKey: getListChildrenQueryKey() } });
  const kids = (lista ?? []) as Kid[], update = useUpdateChild(), del = useDeleteChild();
  const [editando, setEditando] = useState(false), [p, setP] = useState({ name: '', preferredName: '', birthDate: '' }), [msg, setMsg] = useState(''), [lugares, setLugares] = useState<Places | null>(null);
  const verLugares = () => { api<{ places?: Places }>(`/children/${childId}/van`).then(v => setLugares(v.places ?? { home: null, school: null })).catch(() => undefined); };
  useEffect(() => { setEditando(false); setLugares(null); verLugares(); if (childId) guarda('elo.kid', String(childId), 'sessao'); }, [childId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!msg) return; const t = window.setTimeout(() => setMsg(''), 2600); return () => clearTimeout(t); }, [msg]);
  const refaz = () => { void qc.invalidateQueries({ queryKey: getGetChildQueryKey(childId) }); void qc.invalidateQueries({ queryKey: getListChildrenQueryKey() }); void qc.invalidateQueries({ queryKey: getGetDashboardQueryKey() }); };
  if (isLoading) return <LoadingPage />;
  if (!child) return <ErrorState onRetry={() => refetch()} />;
  const kid = { id: child.id, name: child.name, preferredName: child.preferredName, photoUrl: child.photoUrl } as Kid, nome = kidName(kid);
  const salvar = () => update.mutate({ childId, data: p }, { onSuccess: () => { refaz(); setEditando(false); setMsg('Perfil salvo'); tocar('sucesso'); }, onError: () => setMsg('Não deu para salvar agora') });
  return <div className="max-w-2xl">
    {kids.length > 1 && <div className="chips mb-5" role="group" aria-label="Trocar de criança">{kids.map(k => <Link key={k.id} href={`/criancas/${k.id}?aba=${aba}`} replace className={`chip !pl-1.5 ${k.id === childId ? 'on' : ''}`} data-testid={`chip-kid-${k.id}`}><Face kid={k} size={30} />{kidName(k)}</Link>)}</div>}
    <div className="flex items-center gap-5"><FotoGrande src={child.photoUrl} nome={nome} tamanho={118} rotulo="Colocar foto da criança" test="input-child-photo" enviar={async objectPath => { await api(`/children/${childId}/photo`, { method: 'POST', body: JSON.stringify({ objectPath }) }); refaz(); setMsg('Foto salva'); }} /><div className="min-w-0"><h1 className="text-[32px] font-bold leading-[1.05] tracking-[-.04em]" data-testid="child-title">{nome}</h1>{subNome(child) && <p className="mt-1 text-[16px] text-foreground/70">{subNome(child)}</p>}</div></div>
    <div className="abas mb-6 mt-6" role="tablist">{ABAS.map(([k, t]) => <button key={k} role="tab" aria-selected={aba === k} onClick={() => { tocar('toque'); go(`/criancas/${childId}?aba=${k}`, { replace: true }); }} data-testid={`aba-${k}`}>{t}</button>)}</div>
    {aba === 'perfil' && <div className="pg" key="perfil">
      {editando ? <div className="space-y-4"><Field label="Nome completo" value={p.name} onChange={e => setP({ ...p, name: e.target.value })} data-testid="input-edit-child-name" /><Field label="Como vocês chamam" value={p.preferredName} onChange={e => setP({ ...p, preferredName: e.target.value })} data-testid="input-edit-child-preferred" /><Field label="Nascimento" type="date" value={p.birthDate} onChange={e => setP({ ...p, birthDate: e.target.value })} data-testid="input-edit-child-date" /><div className="flex gap-2"><Button onClick={salvar} disabled={update.isPending || p.name.trim().length < 2} data-testid="button-save-edit">{update.isPending ? 'Salvando…' : 'Salvar'}</Button><Button variant="ghost" onClick={() => setEditando(false)} data-testid="button-cancel-edit">Cancelar</Button></div></div>
        : <button className="lin" onClick={() => { setP({ name: child.name, preferredName: child.preferredName || '', birthDate: child.birthDate?.slice(0, 10) || '' }); setEditando(true); }} data-testid="button-edit-child"><Pencil /><span className="min-w-0"><span className="block truncate">{child.name}</span><small>Nascimento: {nascimento(child.birthDate)}</small></span><ChevronRight size={20} className="ir" /></button>}
      <h2 className="mb-1 mt-7 text-[19px] font-bold tracking-[-.025em]">Endereços</h2>{lugares ? <PlacesEditor childId={childId} places={lugares} name={nome} onSaved={verLugares} /> : <Skeleton className="h-24" />}
      <ParentFicha childId={childId} name={nome} />
      {!SO_TRANSPORTE && <CriancaExtra child={child} show={setMsg} />}
      <button className="lin mt-7 text-destructive" onClick={() => { if (window.confirm(`Remover o perfil de ${nome}? O histórico e os documentos saem junto.`)) del.mutate({ childId }, { onSuccess: () => { void qc.invalidateQueries({ queryKey: getListChildrenQueryKey() }); void qc.invalidateQueries({ queryKey: getGetDashboardQueryKey() }); go('/criancas', { replace: true }); }, onError: () => setMsg('Não deu para remover agora') }); }} data-testid="button-delete-child"><Trash2 />Remover perfil</button>
    </div>}
    {aba === 'documentos' && <div className="pg [&>*]:!mt-0" key="documentos"><ChildDocs childId={childId} documents={(child as unknown as { documents?: Doc[] }).documents ?? []} onChanged={refaz} /></div>}
    {aba === 'pulseira' && <div className="pg" key="pulseira"><PulseiraDe key={childId} kid={kid} kids={kids.length ? kids : [kid]} /></div>}
    {msg && <p className="fixed bottom-[110px] left-1/2 z-50 -translate-x-1/2 whitespace-nowrap rounded-full bg-foreground px-5 py-3 text-[15px] font-semibold text-background shadow-xl" role="status">{msg}</p>}
  </div>;
}

/** /documentos abre na criança que a pessoa estava vendo. */
export function DocumentosPage() {
  const { data } = useListChildren({ query: { queryKey: getListChildrenQueryKey() } });
  if (!data) return <LoadingPage />;
  const vista = Number(sessionStorage.getItem('elo.kid')), alvo = data.find(k => k.id === vista) ?? data[0];
  return alvo ? <Redirect to={`/criancas/${alvo.id}?aba=documentos`} replace /> : <Redirect to="/criancas?nova=1" replace />;
}
