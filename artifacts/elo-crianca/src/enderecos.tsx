import { useCallback, useEffect, useState } from 'react';
import { Link } from 'wouter';
import { getListChildrenQueryKey, useListChildren } from '@workspace/api-client-react';
import { EmptyState, PageHeader, Skeleton } from '@/components/elo-ui';
import { api, Face, kidName, PlacesEditor, type Kid, type Places } from '@/trajeto';

/** Casa e escola de cada criança. Com mais de um filho, copia de um para o outro com um toque. */
export function EnderecosPage() {
  const { data } = useListChildren({ query: { queryKey: getListChildrenQueryKey() } });
  const kids = (data ?? []) as Kid[], [lugares, setLugares] = useState<Record<number, Places>>({}), [erro, setErro] = useState('');
  const ids = kids.map(k => k.id).join();
  const load = useCallback(async () => { const r = await Promise.all(ids.split(',').filter(Boolean).map(id => api<{ places?: Places }>(`/children/${id}/van`).then(v => [Number(id), v.places ?? { home: null, school: null }] as const))); setLugares(Object.fromEntries(r)); }, [ids]);
  useEffect(() => { load().catch(e => setErro((e as Error).message)); }, [load]);
  const modelo = kids.find(k => lugares[k.id]?.home && lugares[k.id]?.school);
  const copiar = async (id: number) => { if (!modelo) return; setErro(''); try { for (const kind of ['home', 'school'] as const) if (!lugares[id][kind]) { const p = lugares[modelo.id][kind]!; await api(`/children/${id}/places`, { method: 'PUT', body: JSON.stringify({ kind, lat: p.lat, lng: p.lng, label: p.label }) }); } await load(); } catch (e) { setErro((e as Error).message); } };
  return <div className="max-w-2xl"><PageHeader title="Endereços" description="Com a casa e a escola, o mapa mostra o caminho e quanto falta." />
    {erro && <p className="mb-4 font-semibold text-destructive" role="alert">{erro}</p>}
    {!data ? <Skeleton className="h-40" /> : !kids.length ? <EmptyState title="Cadastre seu filho" text="Depois é só colocar a casa e a escola." action={<Link href="/criancas?nova=1" className="inline-flex rounded-full bg-foreground px-5 py-3 font-semibold text-background">Adicionar criança</Link>} />
      : <div className="space-y-5">{kids.map(k => { const l = lugares[k.id]; return <section key={k.id} className="rounded-[24px] bg-card px-5 pb-2 pt-4 shadow-[inset_0_0_0_1px_hsl(var(--foreground)/.09)]"><p className="mb-1 flex items-center gap-3 text-[18px] font-bold tracking-[-.02em]"><Face kid={k} size={38} />{kidName(k)}</p>{l ? <PlacesEditor childId={k.id} places={l} name={kidName(k)} onSaved={() => void load()} /> : <Skeleton className="my-3 h-24" />}{l && modelo && modelo.id !== k.id && (!l.home || !l.school) && <button className="py-3 text-[15px] font-semibold text-[#0a7568] dark:text-[#6fe0d1]" onClick={() => void copiar(k.id)}>Usar os mesmos de {kidName(modelo)}</button>}</section>; })}</div>}
    <p className="mt-5 text-[14.5px] text-muted-foreground">O motorista da van conectada vê a casa para montar a rota. As outras famílias veem só um ponto aproximado, sem o endereço.</p>
  </div>;
}
