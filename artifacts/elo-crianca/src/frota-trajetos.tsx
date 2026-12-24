import { useState } from 'react';
import { Bus, Check, GraduationCap, House, Plus } from 'lucide-react';
import { Folha } from '@/folha';
import { call, Empty, Head, useLive } from '@/painel-ui';
import { tocar } from '@/som';
import { escolasDo, GerenciaTrajetos, textoDias, type KidTrajeto, type Trajeto } from '@/trajetos';

type Veiculo = { id: number; driverName: string; plate: string | null; live: boolean; onboard: number };
type Dados = { dia: string; trajetos: (Trajeto & { vanId: number })[]; vans: { id: number; agora: number | null; rodando: boolean }[]; kids: (KidTrajeto & { vanId: number })[] };

/** Agenda da empresa: todos os trajetos do dia, de todas as vans, em ordem de horário. */
export function Frota({ data }: { data: { time: string; vans: Veiculo[]; children: { id: number; photoUrl: string | null }[] } }) {
  const { data: d, reload } = useLive(() => call<Dados>('/painel/trajetos'), 12_000), [abre, setAbre] = useState<{ van: number; qual?: number | 'novo' } | null>(null), [todos, setTodos] = useState(false);
  if (!d) return <><Head title="Trajetos" /><div className="skeleton h-[50dvh] rounded-[22px]" /></>;
  const kids = d.kids.map(k => ({ ...k, photoUrl: data.children.find(c => c.id === k.id)?.photoUrl ?? null })), hoje = d.trajetos.filter(t => t.hoje), lista = todos ? d.trajetos : hoje, van = (id: number) => data.vans.find(v => v.id === id), da = (id: number) => d.trajetos.filter(t => t.vanId === id);
  const estado = (t: Dados['trajetos'][number]): [string, string] => { const v = d.vans.find(x => x.id === t.vanId); if (!t.hoje) return ['', 'Hoje não roda']; if (t.feito) return ['escola', 'Feito']; if (v?.agora === t.id && v.rodando) return ['van', `Em rota · ${van(t.vanId)?.onboard ?? 0} a bordo`]; const passou = t.hora < data.time; return passou ? ['falta', 'Sem registro'] : ['', 'Previsto']; };
  const soltos = (id: number) => { const m = da(id); return m.length ? kids.filter(k => k.vanId === id && !m.some(t => t.kids.includes(k.id))).length : 0; };
  return <><Head title="Trajetos" text={d.trajetos.length ? `${hoje.length} ${hoje.length === 1 ? 'trajeto hoje' : 'trajetos hoje'}, ${data.vans.length} ${data.vans.length === 1 ? 'veículo' : 'veículos'}` : 'Quem vai em cada van, em que horário e para qual escola.'} />
    {d.trajetos.length > 0 && <section data-testid="frota-agenda"><div className="ft-t"><h2>{todos ? 'Todos os dias' : 'Agenda de hoje'}</h2>{hoje.length < d.trajetos.length && <button type="button" onClick={() => setTodos(x => !x)} data-testid="frota-todos">{todos ? 'Ver só hoje' : 'Ver todos os dias'}</button>}</div>
      <div className="pn-list">{lista.map(t => { const [cor, txt] = estado(t), v = van(t.vanId); return <button key={t.id} type="button" className="pn-row" onClick={() => setAbre({ van: t.vanId, qual: t.id })} data-testid={`frota-${t.id}`}><b className="ft-h">{t.hora}</b><span className="ft-i">{t.feito ? <Check size={18} strokeWidth={3} /> : t.sentido === 'ida' ? <GraduationCap size={19} /> : <House size={18} />}</span><span className="tx"><b>{t.sentido === 'ida' ? 'Ida' : 'Volta'} · {escolasDo(t, kids).map(e => e.label).join(', ')}</b><small>{[v?.driverName, v?.plate, `${t.kids.length} ${t.kids.length === 1 ? 'aluno' : 'alunos'}`, todos && textoDias(t.dias)].filter(Boolean).join(' · ')}</small></span><span className={`pn-st ${cor}`}>{txt}</span></button>; })}
        {!lista.length && <Empty title="Nenhum trajeto hoje" text="Os trajetos montados rodam em outros dias da semana." />}</div></section>}
    <section className="mt-7"><div className="ft-t"><h2>Por veículo</h2></div><div className="ft-vans">{data.vans.map(v => { const m = da(v.id), n = kids.filter(k => k.vanId === v.id).length, s = soltos(v.id); return <article key={v.id} data-testid={`frota-van-${v.id}`}><header><span className={v.live ? 'on' : ''}><Bus size={20} /></span><div><b>{v.driverName}</b><small>{[v.plate, `${n} ${n === 1 ? 'aluno' : 'alunos'}`].filter(Boolean).join(' · ')}</small></div></header>
      {m.length > 0 ? <ul>{m.map(t => <li key={t.id}><button type="button" onClick={() => setAbre({ van: v.id, qual: t.id })}><b>{t.hora}</b>{t.sentido === 'ida' ? 'Ida' : 'Volta'}<span>{t.kids.length} {t.kids.length === 1 ? 'aluno' : 'alunos'}</span></button></li>)}</ul> : <p>{n ? 'Sem trajeto montado: a van leva todos na ida e na volta.' : 'Conecte os alunos para montar os trajetos.'}</p>}
      {s > 0 && <p className="mau">{s === 1 ? '1 aluno ainda sem trajeto' : `${s} alunos ainda sem trajeto`}</p>}
      {n > 0 && <button type="button" className="pn-btn alt" onClick={() => setAbre({ van: v.id, qual: 'novo' })} data-testid={`frota-novo-${v.id}`}><Plus size={17} />Novo trajeto</button>}</article>; })}</div>
      {!data.vans.length && <Empty title="Nenhum veículo ainda" text="Cadastre a van em Veículos para montar os trajetos dela." />}</section>
    {abre && <GerenciaTrajetos base={`/painel/vans/${abre.van}`} envia={call} lista={da(abre.van)} kids={kids.filter(k => k.vanId === abre.van)} inicial={abre.qual} titulo={`Trajetos de ${van(abre.van)?.driverName.split(' ')[0] ?? 'veículo'}`} onClose={() => setAbre(null)} onMudou={reload} />}</>;
}

/** Passa o aluno para outra van da empresa. A família recebe o aviso com o nome do motorista novo. */
export function TrocaVan({ kid, vans, onMudou }: { kid: { id: number; shortName: string; vanId: number | null }; vans: Veiculo[]; onMudou: () => void }) {
  const [aberto, setAberto] = useState(false), [vai, setVai] = useState<Veiculo | null>(null), [erro, setErro] = useState('');
  const troca = async (fechar: () => void) => { setErro(''); try { await call(`/painel/criancas/${kid.id}/van`, { method: 'POST', body: JSON.stringify({ vanId: vai!.id }) }); tocar('toque'); onMudou(); fechar(); } catch (e) { setErro((e as Error).message); } };
  return <><button type="button" className="pn-btn alt mb-5 w-full" onClick={() => { setVai(null); setErro(''); setAberto(true); }} data-testid="trocar-van">Mudar de veículo</button>
    {aberto && <Folha titulo="Mudar de veículo" onClose={() => setAberto(false)} test="folha-van">{fechar => <><p className="tj-txt">{vai ? `A família de ${kid.shortName} recebe um aviso de que agora quem leva é ${vai.driverName}.` : `Quem vai levar ${kid.shortName}?`}</p>
      <div className="tj-lista">{vans.filter(v => v.id !== kid.vanId).map(v => <button key={v.id} type="button" aria-pressed={vai?.id === v.id} onClick={() => setVai(v)} data-testid={`van-para-${v.id}`}><span className={`ft-r ${vai?.id === v.id ? 'on' : ''}`} />{<span><strong>{v.driverName}</strong><small>{v.plate ?? 'Sem placa'}</small></span>}</button>)}</div>
      {erro && <p className="tj-erro mt-3" role="alert">{erro}</p>}<button type="button" className="fol-b mt-5" disabled={!vai} onClick={() => void troca(fechar)} data-testid="van-confirma">{vai ? 'Mudar e avisar a família' : 'Escolha o veículo'}</button></>}</Folha>}</>;
}
