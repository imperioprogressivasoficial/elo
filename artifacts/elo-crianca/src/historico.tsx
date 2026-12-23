import { useMemo, useState } from 'react';
import { useQueries } from '@tanstack/react-query';
import { Link } from 'wouter';
import { ChevronDown } from 'lucide-react';
import { getListChildrenQueryKey, getListRoutinesQueryKey, listRoutines, useListChildren } from '@workspace/api-client-react';
import { EmptyState, Skeleton } from '@/components/elo-ui';
import { ReadIcon } from '@/components/icons';
import { useAtiva } from '@/ativa';
import { doTransporte } from '@/foco';
import { LogBook } from '@/ocorrencias';
import { bahiaToday, Face, kidName, type Kid, type Routine } from '@/trajeto';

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
const MES = new Intl.DateTimeFormat('pt-BR', { month: 'short', timeZone: 'UTC' }), SEMANA = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', timeZone: 'UTC' });
const data = (d: string) => new Date(`${d}T12:00:00Z`);
const lugar = (r?: Routine) => { const t = (r?.description ?? '').split('·')[1]?.trim(); return t || ''; };
const situacao = (v: Viagem) => (v.subiu && v.desceu ? { t: 'Concluída', c: 'ok' } : v.subiu ? (v.dia === bahiaToday() ? { t: 'Na van agora', c: 'van' } : { t: 'Sem leitura na saída', c: 'falta' }) : { t: 'Sem leitura na entrada', c: 'falta' });

function Cartao({ v }: { v: Viagem }) {
  const [aberto, setAberto] = useState(false), s = situacao(v), de = v.subiu?.time, ate = v.desceu?.time;
  const nomes = [lugar(v.subiu), lugar(v.desceu)].filter(Boolean).join(' → ');
  return <div className="via" data-testid={`viagem-${v.id}`}>
    <div className="via-d"><b>{data(v.dia).getUTCDate()}</b><small>{MES.format(data(v.dia)).replace('.', '')}</small></div>
    <button className="via-c" onClick={() => setAberto(a => !a)} aria-expanded={aberto}>
      <span className="flex items-center gap-3"><Face kid={v.kid} size={44} /><span className="min-w-0 flex-1"><b className="block truncate text-[16.5px] tracking-[-.015em]">{v.sentido === 'ida' ? 'Ida para a escola' : 'Volta para casa'}</b><small className="block truncate text-[14.5px] tabular-nums text-muted-foreground">{kidName(v.kid)} · {de && ate ? `${de} às ${ate}` : de ?? ate}</small></span><ChevronDown size={19} className={`shrink-0 text-foreground/45 transition-transform ${aberto ? 'rotate-180' : ''}`} /></span>
      <span className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1"><span className="via-s"><i className={`ponto ${s.c}`} />{s.t}</span><span className="text-[13.5px] text-muted-foreground first-letter:uppercase">{SEMANA.format(data(v.dia))}</span></span>
      {aberto && <span className="mt-3 block border-t border-foreground/10 pt-1">{v.leituras.map(l => <span key={l.id} className="flex items-center gap-3 py-2.5"><ReadIcon title={l.title} size={32} /><span className="min-w-0 flex-1"><b className="block text-[15px] font-semibold">{l.title.startsWith('Embarcou') ? 'Subiu na van' : 'Desceu da van'}</b><small className="block text-[13.5px] text-muted-foreground">{l.description || 'Pulseira lida'}</small></span><span className="text-[15px] font-semibold tabular-nums">{l.time}</span></span>)}{nomes && <span className="block pb-1 text-[14px] text-muted-foreground">{nomes}</span>}</span>}
    </button>
  </div>;
}
const antes = (n: number) => { const d = data(bahiaToday()); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
const Filtro = ({ valor, on, opcoes, onChange, rotulo, test }: { valor: string; on: boolean; opcoes: [string, string][]; onChange: (v: string) => void; rotulo: string; test: string }) => <label className={`chip ${on ? 'on' : ''}`}>{opcoes.find(o => o[0] === valor)?.[1]}<ChevronDown size={16} /><select aria-label={rotulo} value={valor} onChange={e => onChange(e.target.value)} data-testid={test}>{opcoes.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>;

export function HistoricoPage({ recados = false }: { recados?: boolean }) {
  const ativa = useAtiva();
  const { data: lista, isLoading } = useListChildren({ query: { queryKey: getListChildrenQueryKey() } });
  const kids = useMemo(() => (lista ?? []) as Kid[], [lista]);
  const [ver, setVer] = useState<'viagens' | 'recados'>(recados ? 'recados' : 'viagens'), [quem, setQuem] = useState('todos'), [periodo, setPeriodo] = useState('tudo');
  const rotinas = useQueries({ queries: kids.map(k => ({ queryKey: getListRoutinesQueryKey(k.id), queryFn: () => listRoutines(k.id), enabled: ativa, refetchInterval: ativa ? 20_000 : (false as const) })) });
  const carregando = isLoading || (kids.length > 0 && rotinas.some(r => !r.data && !r.isError));
  const marca = rotinas.map(r => r.dataUpdatedAt).join();
  const viagens = useMemo(() => kids.flatMap((k, i) => emViagens(k, ((rotinas[i]?.data ?? []) as unknown as Routine[]).filter(x => x.category === 'transport' && doTransporte(x)))).sort((a, b) => (b.dia + b.leituras[0].time).localeCompare(a.dia + a.leituras[0].time)), [kids, marca]); // eslint-disable-line react-hooks/exhaustive-deps
  const desde = periodo === 'hoje' ? bahiaToday() : periodo === '7' ? antes(6) : periodo === '30' ? antes(29) : '';
  const vistas = viagens.filter(v => (quem === 'todos' || String(v.kid.id) === quem) && v.dia >= desde);
  const [max, setMax] = useState(30);
  return <div className="max-w-2xl" data-testid="historico"><h1 className="mb-5 text-[30px] font-bold leading-none tracking-[-.04em]">Histórico</h1>
    <div className="chips mb-6">
      <Filtro rotulo="O que ver" test="hist-tipo" valor={ver} on={ver === 'recados'} onChange={v => setVer(v as 'viagens')} opcoes={[['viagens', 'Viagens'], ['recados', 'Recados da van']]} />
      {ver === 'viagens' && <>{kids.length > 1 && <Filtro rotulo="Criança" test="hist-crianca" valor={quem} on={quem !== 'todos'} onChange={setQuem} opcoes={[['todos', 'Todas as crianças'], ...kids.map(k => [String(k.id), kidName(k)] as [string, string])]} />}<Filtro rotulo="Período" test="hist-periodo" valor={periodo} on={periodo !== 'tudo'} onChange={setPeriodo} opcoes={[['tudo', 'Qualquer data'], ['hoje', 'Hoje'], ['7', 'Últimos 7 dias'], ['30', 'Últimos 30 dias']]} /></>}
    </div>
    {ver === 'recados' ? <LogBook /> : carregando ? <div className="space-y-3">{[0, 1, 2].map(i => <Skeleton key={i} className="h-28 !rounded-[20px]" />)}</div>
      : !kids.length ? <EmptyState title="Cadastre seu filho" text="As viagens de van aparecem aqui, com dia e horário." action={<Link href="/criancas?nova=1" className="inline-flex rounded-full bg-foreground px-5 py-3 font-semibold text-background" data-testid="link-routine-children">Adicionar criança</Link>} />
        : vistas.length ? <>{vistas.slice(0, max).map(v => <Cartao key={v.id} v={v} />)}{vistas.length > max && <button className="mt-5 w-full rounded-full bg-foreground/[.07] py-3.5 text-[16px] font-semibold" onClick={() => setMax(m => m + 30)}>Ver mais</button>}</>
          : <EmptyState title="Nenhuma viagem aqui" text={periodo === 'tudo' ? 'Quando a pulseira for lida no embarque e na chegada, a viagem aparece com dia e horário.' : 'Escolha outro período para ver as viagens.'} />}
  </div>;
}
