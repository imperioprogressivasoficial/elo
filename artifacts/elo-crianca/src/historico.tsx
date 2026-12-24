import { useEffect, useMemo, useRef, useState } from 'react';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'wouter';
import { CalendarDays } from 'lucide-react';
import { getListChildrenQueryKey, getListRoutinesQueryKey, listRoutines, useListChildren } from '@workspace/api-client-react';
import { EmptyState, Skeleton } from '@/components/elo-ui';
import { useAtiva } from '@/ativa';
import { doTransporte } from '@/foco';
import { FolhaData } from '@/folha';
import { LogBook } from '@/ocorrencias';
import { tocar } from '@/som';
import { api, bahiaToday, Face, kidName, type Kid, type Routine } from '@/trajeto';
import { Estrelas, nomeViagem, type Marcas } from '@/viagem';

type Viagem = { id: string; kid: Kid; dia: string; sentido: 'ida' | 'volta'; leituras: Routine[]; subiu?: Routine; desceu?: Routine };
/** Junta cada embarque com o desembarque que veio depois, no mesmo dia. */
export function emViagens(kid: Kid, itens: Routine[]): Viagem[] {
  const out: Viagem[] = [];
  for (const e of [...itens].sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`) || a.id - b.id)) {
    const dia = e.date.slice(0, 10), last = out.at(-1), sobe = e.title.startsWith('Embarcou');
    if (!sobe && last && last.dia === dia && last.subiu && !last.desceu) { last.desceu = e; last.leituras.push(e); continue; }
    out.push({ id: `${kid.id}-${e.id}`, kid, dia, sentido: e.time < '12:00' ? 'ida' : 'volta', leituras: [e], ...(sobe ? { subiu: e } : { desceu: e }) });
  }
  return out;
}
const data = (d: string) => new Date(`${d}T12:00:00Z`);
const situacao = (v: Viagem) => (v.subiu && v.desceu ? { t: 'Concluída', c: 'ok' } : v.subiu ? (v.dia === bahiaToday() ? { t: 'Na van agora', c: 'van' } : { t: 'Sem leitura na descida', c: 'falta' }) : { t: 'Sem leitura na entrada', c: 'falta' });

const SEMANA = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }), LETRA = new Intl.DateTimeFormat('pt-BR', { weekday: 'short', timeZone: 'UTC' });
const menos = (d: string, n: number) => { const x = data(d); x.setUTCDate(x.getUTCDate() - n); return x.toISOString().slice(0, 10); };
const nomeDia = (d: string, hoje: string) => (d === hoje ? 'Hoje' : d === menos(hoje, 1) ? 'Ontem' : SEMANA.format(data(d)).replace(/^./, c => c.toUpperCase()));
const horas = (v: Viagem) => [v.subiu && `Subiu ${v.subiu.time}`, v.desceu && `Desceu ${v.desceu.time}`].filter(Boolean).join('  ·  ');
/** Uma viagem dentro do dia. Tocar em qualquer parte abre a viagem. */
function Linha({ v, nota }: { v: Viagem; nota?: number }) {
  const s = situacao(v), qc = useQueryClient(), id = v.leituras[0].id;
  return <Link href={`/rotina/viagem/${id}`} className="dia-v" data-testid={`viagem-${v.id}`} onPointerDown={() => void qc.prefetchQuery({ queryKey: ['viagem', id], queryFn: () => api(`/viagens/${id}`), staleTime: 10_000 })}>
    <Face kid={v.kid} size={46} /><span className="min-w-0 flex-1"><b>{nomeViagem(v.sentido)}</b><small className="tabular-nums">{horas(v)}</small>{s.c !== 'ok' && <small className={`av ${s.c}`}>{s.t}</small>}{nota && <Estrelas n={nota} />}</span><span className="abre">Abrir</span></Link>;
}

export function HistoricoPage({ recados = false }: { recados?: boolean }) {
  const ativa = useAtiva();
  const { data: lista, isLoading } = useListChildren({ query: { queryKey: getListChildrenQueryKey() } });
  const kids = useMemo(() => (lista ?? []) as Kid[], [lista]);
  const [aba, setAba] = useState<'viagens' | 'recados'>(recados ? 'recados' : 'viagens'), [quem, setQuem] = useState('todos'), [dia, setDia] = useState<string | null>(null), [folha, setFolha] = useState(false), faixa = useRef<HTMLDivElement>(null);
  const rotinas = useQueries({ queries: kids.map(k => ({ queryKey: getListRoutinesQueryKey(k.id), queryFn: () => listRoutines(k.id), enabled: ativa, refetchInterval: ativa ? 20_000 : (false as const) })) });
  const carregando = isLoading || (kids.length > 0 && rotinas.some(r => !r.data && !r.isError));
  const marca = rotinas.map(r => r.dataUpdatedAt).join();
  const base = useMemo(() => kids.flatMap((k, i) => emViagens(k, ((rotinas[i]?.data ?? []) as unknown as Routine[]).filter(x => x.category === 'transport' && doTransporte(x)))).sort((a, b) => (b.dia + b.leituras[0].time).localeCompare(a.dia + a.leituras[0].time)), [kids, marca]); // eslint-disable-line react-hooks/exhaustive-deps
  const { data: marcas } = useQuery({ queryKey: ['viagens'], queryFn: () => api<Marcas>('/viagens'), enabled: ativa });
  const viagens = useMemo(() => base.map(v => ({ ...v, sentido: marcas?.sentidos[v.leituras[0].id] ?? v.sentido })), [base, marcas]);
  const ocultas = useMemo(() => new Set(marcas?.ocultas ?? []), [marcas]), [verOcultas, setVerOcultas] = useState(false);
  const naLista = viagens.filter(v => (quem === 'todos' || String(v.kid.id) === quem) && (!dia || v.dia === dia));
  const vistas = naLista.filter(v => ocultas.has(v.leituras[0].id) === verOcultas), escondidas = naLista.filter(v => ocultas.has(v.leituras[0].id)).length;
  const marcados = useMemo(() => new Set(viagens.filter(v => (quem === 'todos' || String(v.kid.id) === quem) && !ocultas.has(v.leituras[0].id)).map(v => v.dia)), [viagens, ocultas, quem]);
  const [max, setMax] = useState(10), hoje = bahiaToday(), dias = [...new Set(vistas.map(v => v.dia))], filtro = quem !== 'todos' || !!dia;
  const ultimos = useMemo(() => Array.from({ length: 14 }, (_, i) => menos(hoje, 13 - i)), [hoje]);
  useEffect(() => { const f = faixa.current; if (f) f.scrollLeft = f.scrollWidth; }, [aba, ativa, kids.length]);
  const escolher = (d: string | null) => { tocar('toque'); setDia(x => (x === d ? null : d)); };
  return <div className="max-w-2xl" data-testid="historico"><h1 className="mb-3 text-[30px] font-bold leading-none tracking-[-.04em]">Histórico</h1>
    <div className="abas mb-5" role="tablist">{([['viagens', 'Viagens'], ['recados', 'Recados da van']] as const).map(([k, t]) => <button key={k} role="tab" aria-selected={aba === k} onClick={() => { tocar('toque'); setAba(k); }} data-testid={`hist-${k}`}>{t}</button>)}</div>
    {aba === 'recados' ? <LogBook /> : <>
      {kids.length > 0 && <div className="mb-6"><div className="mb-2.5 flex items-center justify-between gap-3"><b className="text-[16px]">{dia ? nomeDia(dia, hoje) : 'Últimos dias'}</b><button className="flex items-center gap-2 py-1.5 text-[15px] font-semibold text-[#0a7568] dark:text-[#6fe0d1]" onClick={() => { tocar('toque'); setFolha(true); }} data-testid="hist-periodo"><CalendarDays size={18} />Calendário</button></div>
        <div className="faixa" ref={faixa}>{ultimos.map(d => <button key={d} type="button" aria-pressed={dia === d} className={d === hoje ? 'hoje' : ''} onClick={() => escolher(d)} aria-label={`${nomeDia(d, hoje)}${marcados.has(d) ? ', com viagem' : ''}`} data-testid={`faixa-${d}`}><small>{LETRA.format(data(d)).slice(0, 3)}</small><b>{data(d).getUTCDate()}</b><i className={marcados.has(d) ? 'on' : ''} /></button>)}</div>
        {kids.length > 1 && <div className="chips mt-4" role="group" aria-label="Criança"><button className={`chip ${quem === 'todos' ? 'verdinho' : ''}`} aria-pressed={quem === 'todos'} onClick={() => { tocar('toque'); setQuem('todos'); }} data-testid="hist-todos">Todos</button>{kids.map(k => <button key={k.id} className={`chip !pl-1.5 ${quem === String(k.id) ? 'verdinho' : ''}`} aria-pressed={quem === String(k.id)} onClick={() => { tocar('toque'); setQuem(String(k.id)); }} data-testid={`hist-crianca-${k.id}`}><Face kid={k} size={30} />{kidName(k)}</button>)}</div>}</div>}
      {folha && <FolhaData valor={dia} marcados={marcados} onEscolher={setDia} onClose={() => setFolha(false)} />}
      {carregando ? <div className="space-y-3">{[0, 1, 2].map(i => <Skeleton key={i} className="h-36 !rounded-[24px]" />)}</div>
        : !kids.length ? <EmptyState title="Cadastre seu filho" text="As viagens de van aparecem aqui, com dia e horário." action={<Link href="/criancas?nova=1" className="inline-flex rounded-full bg-foreground px-5 py-3 font-semibold text-background" data-testid="link-routine-children">Adicionar criança</Link>} />
          : <>{verOcultas && <p className="mb-4 text-[15.5px] text-foreground/75">Abra uma viagem guardada para ela voltar ao histórico.</p>}
            {dias.length ? <>{dias.slice(0, max).map(d => <section key={d} className="dia"><h2>{nomeDia(d, hoje)}</h2><div>{vistas.filter(v => v.dia === d).map(v => <Linha key={v.id} v={v} nota={marcas?.notas[v.leituras[0].id]} />)}</div></section>)}{dias.length > max && <button className="w-full py-3.5 text-[16px] font-semibold text-[#0a7568] dark:text-[#6fe0d1]" onClick={() => setMax(m => m + 10)}>Mostrar mais dias</button>}</>
              : <EmptyState title={dia ? 'Sem viagem neste dia' : 'Nenhuma viagem aqui'} text={filtro ? 'Escolha outro dia ou outra criança.' : 'Quando a pulseira for lida no embarque e na chegada, a viagem aparece com dia e horário.'} action={filtro ? <button className="pil" onClick={() => { setQuem('todos'); setDia(null); }} data-testid="hist-limpar">Ver todas</button> : undefined} />}
            {(escondidas > 0 || verOcultas) && <button className="mt-2 w-full py-3 text-[15.5px] font-semibold text-foreground/75" onClick={() => setVerOcultas(x => !x)} data-testid="hist-ocultas">{verOcultas ? 'Voltar ao histórico' : `Ver ${escondidas} ${escondidas === 1 ? 'viagem guardada' : 'viagens guardadas'}`}</button>}</>}</>}
  </div>;
}
