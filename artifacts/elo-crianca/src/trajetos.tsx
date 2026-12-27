import { Link } from 'wouter';
import { useMemo, useState } from 'react';
import { Check, ChevronRight, GraduationCap, House, Plus, Route as RotaIcone, Trash2 } from 'lucide-react';
import { Folha } from '@/folha';
import { tocar } from '@/som';
import { Face } from '@/trajeto';
import '@/trajetos.css';

/** Um trajeto do motorista: quem vai, em que dias e a hora de cada escola. */
export type Trajeto = { id: number; vanId?: number; sentido: 'ida' | 'volta'; hora: string; horas: Record<string, string>; dias: number[]; kids: number[]; hoje: boolean; feito: boolean };
export type KidTrajeto = { id: number; name: string; photoUrl?: string | null; escola?: { key: string; label: string } };
type Envia = (caminho: string, init: RequestInit) => Promise<unknown>;
type Rascunho = { id?: number; sentido: 'ida' | 'volta'; dias: number[]; kids: number[]; horas: Record<string, string> };

const DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'], LONGO = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
export const diaDaSemana = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay();
export const nomeDoDia = (iso: string, hoje: string) => { const n = Math.round((Date.parse(iso) - Date.parse(hoje)) / 86_400_000); return n <= 0 ? 'Hoje' : n === 1 ? 'Amanhã' : LONGO[diaDaSemana(iso)].replace(/^./, c => c.toUpperCase()); };
export const textoDias = (d: number[]) => (d.length === 7 ? 'Todos os dias' : d.join() === '1,2,3,4,5' ? 'Segunda a sexta' : d.map(x => DIAS[x]).join(', '));
const alunos = (n: number) => `${n} ${n === 1 ? 'aluno' : 'alunos'}`;
/** As escolas de um trajeto, com a hora de cada uma. */
export const escolasDo = (t: Pick<Trajeto, 'kids' | 'horas'>, kids: KidTrajeto[]) => { const m = new Map<string, string>(); kids.forEach(k => { if (t.kids.includes(k.id) && k.escola) m.set(k.escola.key, k.escola.label); }); return [...m].map(([key, label]) => ({ key, label, hora: t.horas[key] ?? '' })).sort((a, b) => a.hora.localeCompare(b.hora)); };
export const resumoEscolas = (t: Trajeto, kids: KidTrajeto[]) => { const e = escolasDo(t, kids); return e.length === 1 ? e[0].label : `${e.length} escolas`; };

/** O app abre sem trajeto. Uma linha por horário do dia (ou ida e volta, para quem não montou trajetos); o toque escolhe qual vai rodar. */
export function EscolheTrajeto({ lista, dia = '', kids, montados, solto = false, onEscolhe, onSentido, onEditar }: { lista: Trajeto[]; /** "Amanhã" quando os de hoje já passaram. */ dia?: string; kids: KidTrajeto[]; montados: boolean; /** Dentro de uma folha, sem o cartão. */ solto?: boolean; onEscolhe: (t: Trajeto) => void; onSentido?: (s: 'ida' | 'volta') => void; onEditar?: () => void }) {
  const [indo, setIndo] = useState<number | null>(null), Icone = ({ s }: { s: 'ida' | 'volta' }) => (s === 'ida' ? <GraduationCap size={17} /> : <House size={16} />);
  return <section className={solto ? 'tj-esc solto' : 'tj-esc'} data-testid="escolhe-trajeto">
    {!solto && <header><h2>Escolha o trajeto</h2>{dia && <em>{dia}</em>}{montados && onEditar && <button type="button" onClick={onEditar} data-testid="trajetos-editar">Editar</button>}</header>}
    {montados ? lista.map(t => <button key={t.id} type="button" className={t.feito ? 'tj-lin feito' : 'tj-lin'} disabled={indo !== null} onClick={() => { setIndo(t.id); Promise.resolve(onEscolhe(t)).finally(() => setTimeout(() => setIndo(null), 1500)); }} data-testid={`trajeto-${t.id}`}>
        <b>{t.hora}</b><i><Icone s={t.sentido} /></i><span><strong>{t.sentido === 'ida' ? 'Ida' : 'Volta'}</strong><small>{alunos(t.kids.length)} · {resumoEscolas(t, kids)}</small></span>{t.feito ? <em><Check size={14} strokeWidth={3} />Feito</em> : <ChevronRight size={18} />}</button>)
      : (['ida', 'volta'] as const).map(s => <button key={s} type="button" className="tj-lin" onClick={() => onSentido?.(s)} data-testid={`sentido-${s}`}><i><Icone s={s} /></i><span><strong>{s === 'ida' ? 'Ida à escola' : 'Volta para casa'}</strong><small>{alunos(kids.length)}</small></span><ChevronRight size={18} /></button>)}
  </section>;
}

/** Entrada para montar o primeiro trajeto. Só aparece quando faz falta: mais de uma criança e nenhum trajeto montado. */
export const ChamaTrajetos = ({ onClick }: { onClick: () => void }) => <button type="button" className="tj-chama" onClick={onClick} data-testid="trajetos-montar"><span><RotaIcone size={22} /></span><div><b>Mais de um turno ou escola?</b><small>Monte um trajeto para cada horário. A rota e os avisos seguem só quem vai nele.</small></div><ChevronRight size={20} /></button>;

const novo = (kids: KidTrajeto[], lista: Trajeto[], sentido: 'ida' | 'volta' = 'ida'): Rascunho => { const ja = new Set(lista.filter(t => t.sentido === sentido).flatMap(t => t.kids)), falta = kids.filter(k => !ja.has(k.id)).map(k => k.id); return { sentido, dias: [1, 2, 3, 4, 5], kids: lista.length ? falta : [], horas: {} }; };

/** Lista, cria, muda e apaga trajetos. `base` é o endereço do veículo: serve ao motorista e à empresa. */
export function GerenciaTrajetos({ base, envia, lista, kids, inicial, titulo = 'Seus trajetos', onClose, onMudou }: { base: string; envia: Envia; lista: Trajeto[]; kids: KidTrajeto[]; inicial?: number | 'novo'; titulo?: string; onClose: () => void; onMudou: () => Promise<unknown> | void }) {
  const abre = (t: Trajeto): Rascunho => ({ id: t.id, sentido: t.sentido, dias: t.dias, kids: t.kids, horas: t.horas });
  const [r, setR] = useState<Rascunho | null>(() => { const t = lista.find(x => x.id === inicial); return t ? abre(t) : inicial === 'novo' || !lista.length ? novo(kids, lista) : null; });
  const [volta, setVolta] = useState<Rascunho | null>(null), soltos = kids.filter(k => !lista.some(t => t.kids.includes(k.id)));
  const feito = async (s: Rascunho) => {
    await onMudou(); tocar('toque');
    // Quem vai também volta: oferece montar o caminho contrário com as mesmas crianças.
    const contrario = s.sentido === 'ida' ? 'volta' : 'ida', falta = s.kids.filter(k => !lista.some(t => t.sentido === contrario && t.kids.includes(k)));
    if (!s.id && falta.length) setVolta({ sentido: contrario, dias: s.dias, kids: falta, horas: {} }); setR(null);
  };
  const nome = volta?.sentido === 'volta' ? 'a volta' : 'a ida';
  return <Folha titulo={r ? (r.id ? 'Editar trajeto' : r.sentido === 'ida' ? 'Novo trajeto de ida' : 'Novo trajeto de volta') : volta ? 'Trajeto salvo' : titulo} onClose={onClose} test="folha-trajetos">{fechar => r ? <Forma key={`${r.id ?? 'n'}${r.sentido}`} base={base} envia={envia} r={r} kids={kids} onFeito={feito} onApagado={async () => { await onMudou(); setR(null); }} onVoltar={lista.length ? () => setR(null) : undefined} />
    : volta ? <div data-testid="trajeto-volta"><p className="tj-txt">Quer montar {nome} {volta.kids.length === 1 ? `de ${kids.find(k => k.id === volta.kids[0])?.name}` : `destas ${volta.kids.length} crianças`} agora? Só falta o horário.</p><button type="button" className="fol-b" onClick={() => { setR(volta); setVolta(null); }} data-testid="volta-sim">Montar {nome}</button><button type="button" className="fol-b claro mt-3" onClick={() => setVolta(null)}>Agora não</button></div>
    : <>
      {soltos.length > 0 && lista.length > 0 && <p className="tj-falta" data-testid="trajetos-soltos"><b>{soltos.length === 1 ? `${soltos[0].name} ainda não está em um trajeto.` : `${soltos.length} crianças ainda não estão em um trajeto.`}</b> O transporte não entra na rota delas.</p>}
      <div className="tj-lista">{lista.map(t => <button key={t.id} type="button" onClick={() => setR(abre(t))} data-testid={`editar-${t.id}`}><b>{t.hora}</b><span><strong>{t.sentido === 'ida' ? 'Ida' : 'Volta'} · {alunos(t.kids.length)}</strong><small>{escolasDo(t, kids).map(e => e.label).join(', ')}</small><small>{textoDias(t.dias)}</small></span><ChevronRight size={20} /></button>)}</div>
      <button type="button" className="fol-b mt-5" onClick={() => setR(novo(kids, lista))} data-testid="trajeto-novo"><Plus size={20} />Novo trajeto</button><button type="button" className="fol-b claro mt-3" onClick={() => fechar()}>Pronto</button></>}</Folha>;
}

function Forma({ base, envia, r, kids, onFeito, onApagado, onVoltar }: { base: string; envia: Envia; r: Rascunho; kids: KidTrajeto[]; onFeito: (r: Rascunho) => Promise<void>; onApagado: () => Promise<void>; onVoltar?: () => void }) {
  const [v, setV] = useState(r), [erro, setErro] = useState(''), [indo, setIndo] = useState(false), [apaga, setApaga] = useState(false);
  const grupos = useMemo(() => { const m = new Map<string, { key: string; label: string; kids: KidTrajeto[] }>(); kids.forEach(k => { const e = k.escola ?? { key: 'sem', label: 'Escola não informada' }; m.set(e.key, m.get(e.key) ?? { ...e, kids: [] }); m.get(e.key)!.kids.push(k); }); return [...m.values()]; }, [kids]);
  const com = grupos.filter(g => g.kids.some(k => v.kids.includes(k.id))), falta = !v.kids.length ? 'Escolha quem vai' : !v.dias.length ? 'Escolha os dias' : com.some(g => !v.horas[g.key]) ? 'Coloque o horário' : '';
  const muda = (ids: number[], poe: boolean) => { tocar('toque'); setV(x => ({ ...x, kids: poe ? [...new Set([...x.kids, ...ids])] : x.kids.filter(k => !ids.includes(k)) })); };
  const salva = async (e: React.FormEvent) => { e.preventDefault(); setErro(''); setIndo(true); try { await envia(`${base}/trajetos${v.id ? `/${v.id}` : ''}`, { method: v.id ? 'PUT' : 'POST', body: JSON.stringify(v) }); await onFeito(v); } catch (x) { setErro((x as Error).message); setIndo(false); } };
  const some = async () => { setIndo(true); try { await envia(`${base}/trajetos/${v.id}`, { method: 'DELETE' }); await onApagado(); } catch (x) { setErro((x as Error).message); setIndo(false); } };
  if (!kids.length) return <div data-testid="trajeto-sem-alunos"><p className="tj-txt">O trajeto é montado com os alunos. Convide a primeira família: quando ela conectar a criança, você escolhe quem vai, os dias e o horário.</p><Link href={`${base.replace('/driver/', '/motorista/')}/convidar`} className="fol-b">Convidar famílias</Link></div>;
  return <form className="tj-forma" onSubmit={salva} data-testid="trajeto-forma">
    <div className="leitura" data-modo={v.sentido === 'volta' ? 'nfc' : 'qr'} role="group" aria-label="Sentido">{(['ida', 'volta'] as const).map(s => <button key={s} type="button" aria-pressed={v.sentido === s} onClick={() => setV({ ...v, sentido: s })} data-testid={`forma-${s}`}>{s === 'ida' ? <GraduationCap size={18} /> : <House size={18} />}{s === 'ida' ? 'Ida à escola' : 'Volta para casa'}</button>)}</div>
    <fieldset><legend>Dias</legend><div className="tj-dias">{DIAS.map((d, i) => <button key={d} type="button" aria-pressed={v.dias.includes(i)} aria-label={LONGO[i]} onClick={() => { tocar('toque'); setV({ ...v, dias: v.dias.includes(i) ? v.dias.filter(x => x !== i) : [...v.dias, i].sort() }); }} data-testid={`dia-${i}`}>{d}</button>)}</div></fieldset>
    <fieldset><legend>Quem vai</legend>{grupos.map(g => { const dentro = g.kids.filter(k => v.kids.includes(k.id)), todos = dentro.length === g.kids.length; return <div key={g.key} className={`tj-escola ${dentro.length ? 'on' : ''}`} data-testid="forma-escola">
      <div className="tj-escola-t"><div><b>{g.label}</b><button type="button" onClick={() => muda(g.kids.map(k => k.id), !todos)} data-testid="escola-todos">{todos ? 'Tirar todos' : g.kids.length === 1 ? 'Colocar' : 'Colocar todos'}</button></div>
        {dentro.length > 0 && <label><span>{v.sentido === 'ida' ? 'Entrada' : 'Saída'}</span><input type="time" value={v.horas[g.key] ?? ''} onChange={e => setV({ ...v, horas: { ...v.horas, [g.key]: e.target.value.slice(0, 5) } })} aria-label={`${v.sentido === 'ida' ? 'Entrada' : 'Saída'} em ${g.label}`} data-testid="forma-hora" /></label>}</div>
      <div className="tj-kids">{g.kids.map(k => { const on = v.kids.includes(k.id); return <button key={k.id} type="button" aria-pressed={on} onClick={() => muda([k.id], !on)} data-testid={`forma-kid-${k.id}`}><Face kid={{ id: k.id, name: k.name, photoUrl: k.photoUrl ?? null }} size={32} /><span>{k.name}</span>{on && <Check size={16} strokeWidth={3} />}</button>; })}</div></div>; })}</fieldset>
    {erro && <p className="tj-erro" role="alert">{erro}</p>}
    {apaga ? <div className="tj-apaga"><p className="tj-txt">Apagar este trajeto? As crianças continuam conectadas ao transporte.</p><button type="button" className="fol-b tj-mau" disabled={indo} onClick={() => void some()} data-testid="trajeto-apagar-sim">Apagar trajeto</button><button type="button" className="fol-b claro mt-3" onClick={() => setApaga(false)}>Manter</button></div>
      : <><button className="fol-b" disabled={!!falta || indo} data-testid="trajeto-salvar">{falta || 'Salvar trajeto'}</button>{(onVoltar || v.id) && <div className="tj-pe">{onVoltar && <button type="button" onClick={onVoltar}>Voltar</button>}{v.id && <button type="button" className="mau" onClick={() => setApaga(true)} data-testid="trajeto-apagar"><Trash2 size={17} />Apagar</button>}</div>}</>}
  </form>;
}
