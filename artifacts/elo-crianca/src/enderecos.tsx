import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'wouter';
import { ChevronRight, House, MapPin, Pencil, Plus, School } from 'lucide-react';
import { getListChildrenQueryKey, useListChildren } from '@workspace/api-client-react';
import { EmptyState, Skeleton } from '@/components/elo-ui';
import { BuscaEndereco } from '@/endereco';
import { Folha } from '@/folha';
import { tocar } from '@/som';
import { api, Face, kidName, type Kid, type Place, type Places } from '@/trajeto';

type Salvo = Place & { id: number; name: string };
type Edita = { kid: Kid; kind: 'home' | 'school' };
const NOMES = ['Casa da avó', 'Casa do pai', 'Casa da mãe', 'Trabalho', 'Reforço'];

/** Casa e escola de cada criança e os outros lugares da família, que aparecem na busca para trocar com um toque. */
export function EnderecosPage() {
  const { data } = useListChildren({ query: { queryKey: getListChildrenQueryKey() } });
  const kids = (data ?? []) as Kid[], [lugares, setLugares] = useState<Record<number, Places>>({}), [salvos, setSalvos] = useState<Salvo[]>([]), [erro, setErro] = useState('');
  const [edita, setEdita] = useState<Edita | null>(null), [novo, setNovo] = useState<Place | 'busca' | null>(null), [ver, setVer] = useState<Salvo | null>(null);
  const ids = kids.map(k => k.id).join();
  const load = useCallback(async () => { const [r, l] = await Promise.all([Promise.all(ids.split(',').filter(Boolean).map(id => api<{ places?: Places }>(`/children/${id}/van`).then(v => [Number(id), v.places ?? { home: null, school: null }] as const))), api<{ salvos: Salvo[] }>('/lugares')]); setLugares(Object.fromEntries(r)); setSalvos(l.salvos); }, [ids]);
  useEffect(() => { load().catch(e => setErro((e as Error).message)); }, [load]);
  const modelo = kids.find(k => lugares[k.id]?.home && lugares[k.id]?.school);
  const por = (id: number, kind: 'home' | 'school', p: Place) => api(`/children/${id}/places`, { method: 'PUT', body: JSON.stringify({ kind, lat: p.lat, lng: p.lng, label: p.label }) });
  const copiar = async (id: number) => { if (!modelo) return; setErro(''); try { for (const kind of ['home', 'school'] as const) if (!lugares[id][kind]) await por(id, kind, lugares[modelo.id][kind]!); await load(); tocar('sucesso'); } catch (e) { setErro((e as Error).message); } };
  const linha = (k: Kid, kind: 'home' | 'school') => { const p = lugares[k.id]?.[kind], casa = kind === 'home', Icon = casa ? House : School, n = casa ? 'Casa' : 'Escola'; return <button key={kind} type="button" className="loc" onClick={() => setEdita({ kid: k, kind })} aria-label={p ? `Trocar ${n.toLowerCase()} de ${kidName(k)}` : undefined} data-testid={`button-place-${kind}`}><i className={casa ? 'casa' : 'escola'}><Icon size={23} /></i><span><span><b>{p ? n : `Adicionar ${n.toLowerCase()}`}</b>{p && <small>{p.label}</small>}</span>{p ? <Pencil size={20} className="shrink-0" /> : <Plus size={21} className="shrink-0" />}</span></button>; };
  const mais = <button type="button" className="loc-m" onClick={() => { tocar('toque'); setNovo('busca'); }} data-testid="loc-novo"><i><Plus size={22} /></i>Adicione um local</button>;
  const atual = edita && lugares[edita.kid.id];
  return <div className="max-w-2xl pb-20" data-testid="locais"><h1 className="mb-1 text-[30px] font-bold leading-none tracking-[-.04em]">Locais salvos</h1>
    {erro && <p className="mt-3 font-semibold text-destructive" role="alert">{erro}</p>}
    {!data ? <Skeleton className="mt-5 h-40" /> : !kids.length ? <div className="mt-5"><EmptyState title="Cadastre seu filho" text="Depois é só colocar a casa e a escola." action={<Link href="/criancas?nova=1" className="inline-flex rounded-full bg-foreground px-5 py-3 font-semibold text-background">Adicionar criança</Link>} /></div>
      : kids.map(k => { const l = lugares[k.id]; return <section key={k.id} className="mt-5">{kids.length > 1 && <h2 className="mb-1 flex items-center gap-3 text-[18px] font-bold tracking-[-.025em]"><Face kid={k} size={34} />{kidName(k)}</h2>}{l ? <>{linha(k, 'home')}{linha(k, 'school')}</> : <Skeleton className="my-3 h-32" />}{l && modelo && modelo.id !== k.id && (!l.home || !l.school) && <button className="py-3.5 text-[15.5px] font-semibold text-[#0a7568] dark:text-[#6fe0d1]" onClick={() => void copiar(k.id)}>Usar os mesmos de {kidName(modelo)}</button>}</section>; })}
    {salvos.length > 0 && <section className="mt-8" data-testid="loc-outros"><h2 className="text-[18px] font-bold tracking-[-.025em]">Outros lugares</h2>{salvos.map(p => <button key={p.id} type="button" className="loc" onClick={() => setVer(p)} data-testid="loc-salvo"><i><MapPin size={22} /></i><span><span><b>{p.name}</b><small>{p.label}</small></span><ChevronRight size={20} className="shrink-0 text-foreground/35" /></span></button>)}</section>}
    {kids.length > 0 && <><p className="mt-6 text-[14.5px] leading-relaxed text-foreground/70">O motorista da van conectada vê só a casa, para montar a rota. As outras famílias veem um ponto aproximado, sem o endereço.</p><div className="hidden lg:block">{mais}</div>{createPortal(<div className="lg:hidden">{mais}</div>, document.body)}</>}
    {edita && <BuscaEndereco titulo={edita.kind === 'home' ? `${atual?.home ? 'Trocar' : 'Adicionar'} casa` : `${atual?.school ? 'Trocar' : 'Adicionar'} escola`} dica={edita.kind === 'home' ? 'Rua e número' : 'Nome ou rua da escola'} aqui={edita.kind === 'home'} perto={atual?.[edita.kind] ?? atual?.[edita.kind === 'home' ? 'school' : 'home']} onClose={() => setEdita(null)} onPick={async p => { await por(edita.kid.id, edita.kind, p); setEdita(null); await load(); }} />}
    {novo === 'busca' && <BuscaEndereco titulo="Adicionar local" dica="Rua e número" aqui perto={kids.map(k => lugares[k.id]?.home).find(Boolean)} onClose={() => setNovo(null)} onPick={async p => { setNovo(p); }} />}
    {novo && novo !== 'busca' && <NomeLugar p={novo} onSalvo={load} onClose={() => setNovo(null)} />}
    {ver && <Folha titulo={ver.name} onClose={() => setVer(null)} test="folha-lugar">{fechar => <><p className="pb-5 text-[16.5px] leading-relaxed text-foreground/80">{ver.label}</p><div className="space-y-2.5">{kids.map(k => <button key={k.id} className="fol-b" onClick={async () => { try { await por(k.id, 'home', ver); tocar('sucesso'); await load(); } catch (e) { setErro((e as Error).message); } fechar(); }} data-testid="loc-usar">Usar como casa de {kidName(k)}</button>)}<button className="fol-b claro !text-[#c4243b] dark:!text-[#ff8b8b]" onClick={async () => { await api(`/lugares/${ver.id}`, { method: 'DELETE' }).catch(e => setErro((e as Error).message)); await load(); fechar(); }} data-testid="loc-apagar">Apagar</button></div></>}</Folha>}
  </div>;
}

function NomeLugar({ p, onSalvo, onClose }: { p: Place; onSalvo: () => Promise<void>; onClose: () => void }) {
  const [nome, setNome] = useState(''), [busy, setBusy] = useState(false), [erro, setErro] = useState('');
  return <Folha titulo="Que lugar é esse?" onClose={onClose} test="folha-nome-lugar">{fechar => <form onSubmit={async e => { e.preventDefault(); setBusy(true); try { await api('/lugares', { method: 'POST', body: JSON.stringify({ ...p, name: nome }) }); await onSalvo(); tocar('sucesso'); fechar(); } catch (err) { setErro((err as Error).message); setBusy(false); } }}>
    <p className="mb-4 text-[16px] text-foreground/75">{p.label}</p><div className="fol-op !pb-4">{NOMES.map(n => <button key={n} type="button" aria-pressed={nome === n} aria-checked={nome === n} role="radio" onClick={() => setNome(n)}>{n}</button>)}</div>
    <input className="campo" value={nome} onChange={e => setNome(e.target.value)} placeholder="Ou escreva um nome" maxLength={40} aria-label="Nome do lugar" data-testid="loc-nome" />{erro && <p className="mt-3 text-[15px] font-semibold text-destructive" role="alert">{erro}</p>}
    <button className="fol-b mt-5" disabled={busy || nome.trim().length < 2} data-testid="loc-salvar">Salvar</button></form>}</Folha>;
}
