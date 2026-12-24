import { useCallback, useEffect, useState } from 'react';
import { Link } from 'wouter';
import { ChevronRight, MapPin, Plus } from 'lucide-react';
import { getListChildrenQueryKey, useListChildren } from '@workspace/api-client-react';
import { EmptyState, Skeleton } from '@/components/elo-ui';
import { BuscaEndereco } from '@/endereco';
import { Elos } from '@/elos';
import { Folha } from '@/folha';
import { tocar } from '@/som';
import { api, kidName, type Kid, type Place, type Places } from '@/trajeto';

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
  const lado = (k: Kid, kind: 'home' | 'school') => { const p = lugares[k.id]?.[kind], n = kind === 'home' ? 'Casa' : 'Escola'; return <button type="button" onClick={() => setEdita({ kid: k, kind })} data-testid={`button-place-${kind}`}><b>{n}</b><small className="line-clamp-2">{p?.label ?? 'Sem endereço'}</small><em>{p ? 'Trocar' : 'Adicionar'}</em></button>; };
  const atual = edita && lugares[edita.kid.id];
  return <div className="max-w-2xl" data-testid="locais"><h1 className="mb-5 text-[30px] font-bold leading-none tracking-[-.04em]">Lugares</h1>
    {erro && <p className="mt-3 font-semibold text-destructive" role="alert">{erro}</p>}
    {!data ? <Skeleton className="h-64 !rounded-[28px]" /> : !kids.length ? <div className="mt-5"><EmptyState title="Cadastre seu filho" text="Depois é só colocar a casa e a escola." action={<Link href="/criancas?nova=1" className="inline-flex rounded-full bg-foreground px-5 py-3 font-semibold text-background">Adicionar criança</Link>} /></div>
      : <div className="space-y-4">{kids.map(k => { const l = lugares[k.id]; return <section key={k.id} className="elo-c"><h2 className="mb-4 text-[19px] font-bold tracking-[-.03em]">{kidName(k)}</h2>{l ? <Elos kid={k} onde="van" parado feito={l.home && l.school ? 'tudo' : l.home ? 'casa' : l.school ? 'escola' : ''} casa={lado(k, 'home')} escola={lado(k, 'school')} tamanho={48} /> : <Skeleton className="h-40" />}{l && modelo && modelo.id !== k.id && (!l.home || !l.school) && <button className="fol-b claro mt-5" onClick={() => void copiar(k.id)}>Usar os mesmos de {kidName(modelo)}</button>}</section>; })}</div>}
    {kids.length > 0 && <section className="mt-8" data-testid="loc-outros"><h2 className="mb-3 text-[19px] font-bold tracking-[-.03em]">Outros endereços</h2>
      {salvos.length > 0 ? <div className="elo-c !py-1">{salvos.map(p => <button key={p.id} type="button" className="lin" onClick={() => setVer(p)} data-testid="loc-salvo"><MapPin /><span className="min-w-0">{p.name}<small className="truncate">{p.label}</small></span><ChevronRight size={20} className="ir" /></button>)}</div> : <p className="text-[15.5px] leading-relaxed text-foreground/75">Guarde a casa da avó, por exemplo, para trocar a casa da criança com um toque.</p>}
      <button type="button" className="novo" onClick={() => { tocar('toque'); setNovo('busca'); }} data-testid="loc-novo"><Plus size={20} />Guardar outro endereço</button>
      <p className="mt-6 text-[14.5px] leading-relaxed text-foreground/70">O motorista da van conectada vê só a casa, para montar a rota. As famílias da mesma van veem só a rua e o bairro da parada, sem o número e sem o nome da criança.</p></section>}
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
