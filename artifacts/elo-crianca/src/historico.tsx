import { useMemo, useState } from 'react';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'wouter';
import { ArrowRight, ChevronDown } from 'lucide-react';
import { getListChildrenQueryKey, getListRoutinesQueryKey, listRoutines, useListChildren } from '@workspace/api-client-react';
import { EmptyState, Skeleton } from '@/components/elo-ui';
import { useAtiva } from '@/ativa';
import { doTransporte } from '@/foco';
import { FolhaData, FolhaEscolha, type Dias } from '@/folha';
import { LogBook } from '@/ocorrencias';
import type { Veiculo } from '@/veiculo';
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
const MES = new Intl.DateTimeFormat('pt-BR', { month: 'short', timeZone: 'UTC' });
const data = (d: string) => new Date(`${d}T12:00:00Z`);
const situacao = (v: Viagem) => (v.subiu && v.desceu ? { t: 'Concluída', c: 'ok' } : v.subiu ? (v.dia === bahiaToday() ? { t: 'A bordo agora', c: 'van' } : { t: 'Sem leitura na saída', c: 'falta' }) : { t: 'Sem leitura na entrada', c: 'falta' });

const hora = (v: Viagem) => v.subiu?.time ?? v.desceu?.time ?? '';
/** O dia ao lado e o cartão com a van. Tocar em qualquer parte abre as informações da viagem. */
function Cartao({ v, nota, tipo }: { v: Viagem; nota?: number; tipo?: Veiculo }) {
  const s = situacao(v), qc = useQueryClient(), id = v.leituras[0].id;
  return <div className="his" data-testid={`viagem-${v.id}`}>
    <div className="his-d"><small>{MES.format(data(v.dia)).replace('.', '')}.</small><b>{data(v.dia).getUTCDate()}</b></div>
    <Link href={`/rotina/viagem/${id}`} className="his-c" onPointerDown={() => void qc.prefetchQuery({ queryKey: ['viagem', id], queryFn: () => api(`/viagens/${id}`), staleTime: 10_000 })}>
      <span className="flex gap-4"><span className="his-f"><img src={`/objetos/${tipo ?? 'van'}.webp`} alt="" loading="lazy" /><Face kid={v.kid} size={32} /></span>
        <span className="hist-t min-w-0 flex-1 self-center"><small className="block truncate text-[15px] tabular-nums text-foreground/75">{kidName(v.kid)} • {hora(v)}</small><b className="block text-[18.5px] leading-tight tracking-[-.025em]">{nomeViagem(v.sentido)}</b><small className="mt-1 flex items-center gap-2 text-[15px] text-foreground/75"><i className={`ponto ${s.c}`} /><span className="truncate">{s.t}</span></small></span></span>
      <span className="mt-3.5 flex items-center gap-3"><span className="pil">Abrir<ArrowRight size={17} /></span>{nota && <Estrelas n={nota} />}</span>
    </Link></div>;
}
const OPCOES: [string, string][] = [['tudo', 'Todas as viagens'], ['ida', 'Só ida'], ['volta', 'Só volta'], ['recados', 'Recados do motorista']];
const curta = (d: string) => `${data(d).getUTCDate()} de ${MES.format(data(d)).replace('.', '')}`;
const Chip = ({ on, onClick, children, test }: { on: boolean; onClick: () => void; children: React.ReactNode; test: string }) => <button type="button" className={`chip ${on ? 'on' : ''}`} onClick={() => { tocar('toque'); onClick(); }} aria-haspopup="dialog" data-testid={test}>{children}<ChevronDown size={16} /></button>;

export function HistoricoPage({ recados = false }: { recados?: boolean }) {
  const ativa = useAtiva();
  const { data: lista, isLoading } = useListChildren({ query: { queryKey: getListChildrenQueryKey() } });
  const kids = useMemo(() => (lista ?? []) as Kid[], [lista]);
  const [op, setOp] = useState(recados ? 'recados' : 'tudo'), [quem, setQuem] = useState('todos'), [dias, setDias] = useState<Dias>(null), [folha, setFolha] = useState<'crianca' | 'data' | 'opcoes' | null>(null);
  const rotinas = useQueries({ queries: kids.map(k => ({ queryKey: getListRoutinesQueryKey(k.id), queryFn: () => listRoutines(k.id), enabled: ativa, refetchInterval: ativa ? 20_000 : (false as const) })) });
  const carregando = isLoading || (kids.length > 0 && rotinas.some(r => !r.data && !r.isError));
  const marca = rotinas.map(r => r.dataUpdatedAt).join();
  const base = useMemo(() => kids.flatMap((k, i) => emViagens(k, ((rotinas[i]?.data ?? []) as unknown as Routine[]).filter(x => x.category === 'transport' && doTransporte(x)))).sort((a, b) => (b.dia + b.leituras[0].time).localeCompare(a.dia + a.leituras[0].time)), [kids, marca]); // eslint-disable-line react-hooks/exhaustive-deps
  const { data: marcas } = useQuery({ queryKey: ['viagens'], queryFn: () => api<Marcas>('/viagens'), enabled: ativa });
  const viagens = useMemo(() => base.map(v => ({ ...v, sentido: marcas?.sentidos[v.leituras[0].id] ?? v.sentido })), [base, marcas]);
  const ocultas = useMemo(() => new Set(marcas?.ocultas ?? []), [marcas]), [verOcultas, setVerOcultas] = useState(false);
  const naLista = viagens.filter(v => (quem === 'todos' || String(v.kid.id) === quem) && (op === 'tudo' || v.sentido === op) && (!dias || (v.dia >= dias.de && v.dia <= dias.ate)));
  const vistas = naLista.filter(v => ocultas.has(v.leituras[0].id) === verOcultas), escondidas = naLista.filter(v => ocultas.has(v.leituras[0].id)).length;
  const marcados = useMemo(() => new Set(viagens.filter(v => !ocultas.has(v.leituras[0].id)).map(v => v.dia)), [viagens, ocultas]);
  const [max, setMax] = useState(30), hoje = bahiaToday(), filtro = quem !== 'todos' || op !== 'tudo' || !!dias, na = vistas.slice(0, max);
  const grupo = (titulo: string, itens: Viagem[]) => itens.length > 0 && <section className="mb-7"><h2 className="mb-3.5 text-[20px] font-bold tracking-[-.03em]">{titulo}</h2>{itens.map(v => <Cartao key={v.id} v={v} nota={marcas?.notas[v.leituras[0].id]} tipo={marcas?.veiculos?.[v.leituras[0].id]} />)}</section>;
  return <div className="max-w-2xl" data-testid="historico"><h1 className="mb-5 text-[30px] font-bold leading-none tracking-[-.04em]">Histórico</h1>
    <div className="chips mb-7">
      {op !== 'recados' && kids.length > 1 && <Chip on={quem !== 'todos'} onClick={() => setFolha('crianca')} test="hist-crianca">{quem === 'todos' ? 'Criança' : kidName(kids.find(k => String(k.id) === quem))}</Chip>}
      {op !== 'recados' && <Chip on={!!dias} onClick={() => setFolha('data')} test="hist-periodo">{!dias ? 'Data' : dias.de === dias.ate ? (dias.de === hoje ? 'Hoje' : curta(dias.de)) : `${curta(dias.de)} a ${curta(dias.ate)}`}</Chip>}
      <Chip on={op !== 'tudo'} onClick={() => setFolha('opcoes')} test="hist-tipo">{op === 'tudo' ? 'Opções' : OPCOES.find(o => o[0] === op)![1]}</Chip>
    </div>
    {folha === 'crianca' && <FolhaEscolha titulo="Criança" valor={quem} opcoes={[['todos', 'Todas'], ...kids.map(k => [String(k.id), kidName(k)] as [string, string])]} onAplicar={setQuem} onClose={() => setFolha(null)} test="folha-crianca" />}
    {folha === 'opcoes' && <FolhaEscolha titulo="Opções" valor={op} opcoes={OPCOES} onAplicar={setOp} onClose={() => setFolha(null)} test="folha-opcoes" />}
    {folha === 'data' && <FolhaData valor={dias} marcados={marcados} onAplicar={setDias} onClose={() => setFolha(null)} />}
    {op === 'recados' ? <LogBook /> : carregando ? <div className="space-y-3">{[0, 1, 2].map(i => <Skeleton key={i} className="h-36 !rounded-[24px]" />)}</div>
      : !kids.length ? <EmptyState title="Cadastre seu filho" text="As viagens de van aparecem aqui, com dia e horário." action={<Link href="/criancas?nova=1" className="inline-flex rounded-full bg-foreground px-5 py-3 font-semibold text-background" data-testid="link-routine-children">Adicionar criança</Link>} />
        : <>{verOcultas && <p className="mb-4 text-[15.5px] text-foreground/75">Abra uma viagem oculta para mostrar de novo no histórico.</p>}
          {vistas.length ? <>{grupo('Hoje', na.filter(v => v.dia === hoje))}{grupo(na.some(v => v.dia === hoje) ? 'Anteriores' : 'Viagens', na.filter(v => v.dia !== hoje))}{vistas.length > max && <button className="w-full rounded-full bg-foreground/[.07] py-3.5 text-[16px] font-semibold" onClick={() => setMax(m => m + 30)}>Ver mais</button>}</>
            : <EmptyState title="Nenhuma viagem aqui" text={filtro ? 'Troque os filtros para ver outras viagens.' : 'Quando a pulseira for lida no embarque e na chegada, a viagem aparece com dia e horário.'} action={filtro ? <button className="pil" onClick={() => { setQuem('todos'); setOp('tudo'); setDias(null); }} data-testid="hist-limpar">Limpar filtros</button> : undefined} />}
          {(escondidas > 0 || verOcultas) && <button className="mt-2 w-full py-3 text-[15.5px] font-semibold text-foreground/75" onClick={() => setVerOcultas(x => !x)} data-testid="hist-ocultas">{verOcultas ? 'Voltar ao histórico' : `Ver ${escondidas} ${escondidas === 1 ? 'viagem oculta' : 'viagens ocultas'}`}</button>}</>}
  </div>;
}
