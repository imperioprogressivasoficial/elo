import { useEffect, useState } from 'react';
import { ArrowLeft, Check, ChevronRight, Minus, Pencil, Plus, Trash2 } from 'lucide-react';
import { Folha } from '@/folha';
import { api } from '@/trajeto';
import { tocar } from '@/som';

/* ELO Educação, a parte do aprendizado: as perguntas do começo, a evolução por matéria e as aulas que a família escreve. */
export type Regras = { uso: number; aula: number; limite: number; dias: number[]; inicio: string; fim: string; temas: string[]; faixa: number; fe?: 'crista' | 'nossa' | 'nenhuma'; foco?: string[]; valores?: string[]; pronto?: boolean; apps: Record<string, 'livre' | 'diversao' | 'fechado'> };
export type Salva = (v: Partial<Regras>) => Promise<void>;
export const TEMAS: [string, string][] = [['matematica', 'Matemática'], ['portugues', 'Português'], ['ingles', 'Inglês'], ['ciencias', 'Ciências'], ['logica', 'Raciocínio lógico'], ['valores', 'Valores'], ['biblia', 'Bíblia e formação cristã'], ['familia', 'Pais e filhos'], ['emocoes', 'Inteligência emocional'], ['dinheiro', 'Educação financeira'], ['digital', 'Segurança digital'], ['crescer', 'Desenvolvimento pessoal'], ['conversa', 'Comunicação'], ['protecao', 'Proteção e limites']];
export const nomeTema = (t: string, r: Regras) => (t === 'biblia' && r.fe === 'nossa' ? 'Religião' : TEMAS.find(x => x[0] === t)?.[1] ?? t);
/** Quem não quer aula de religião não vê o tema em lugar nenhum. */
export const temasDe = (r: Regras) => TEMAS.filter(([k]) => k !== 'biblia' || r.fe !== 'nenhuma');
export const FAIXAS: [string, string, string][] = [['0', '4 a 6 anos', 'Ouve a aula em voz alta, com frases curtas.'], ['1', '7 a 9 anos', 'Lê sozinho textos pequenos.'], ['2', '10 a 13 anos', 'Lê textos maiores e pensa sobre eles.']];
export const VALORES: [string, string][] = [['honestidade', 'Honestidade'], ['respeito', 'Respeito'], ['responsabilidade', 'Responsabilidade'], ['gratidao', 'Gratidão'], ['paciencia', 'Paciência'], ['generosidade', 'Generosidade'], ['amizade', 'Amizade'], ['gentileza', 'Empatia e gentileza']];
const FE: [NonNullable<Regras['fe']>, string, string][] = [['crista', 'Cristã, com histórias da Bíblia', 'As aulas já vêm prontas, e você pode somar as suas.'], ['nossa', 'Do nosso jeito', 'Só entram as aulas que você escrever, na fé da sua família.'], ['nenhuma', 'Sem aulas de religião', 'O tema não aparece para a criança.']];
const REFORCO = ['matematica', 'portugues', 'ingles', 'ciencias', 'logica', 'dinheiro'];
const dia = (d: string) => new Date(d).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short', timeZone: 'America/Bahia' }).replace('.', '');
const min = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)}h${m % 60 ? String(m % 60).padStart(2, '0') : ''}`);

/* ---------- As perguntas do começo ---------- */
/** Minutos à escolha dos pais: mais, menos ou escrevendo o número. */
export function Quanto({ t, v, de, ate, muda, teste }: { t: string; v: number; de: number; ate: number; muda: (m: number) => void; teste: string }) {
  const [txt, setTxt] = useState<string | null>(null), cabe = (m: number) => Math.min(ate, Math.max(de, Math.round(m)));
  const anda = (s: 1 | -1) => { tocar('toque'); setTxt(null); muda(cabe(s > 0 ? (v < 10 ? v + 1 : (Math.floor(v / 5) + 1) * 5) : v <= 10 ? v - 1 : (Math.ceil(v / 5) - 1) * 5)); };
  return <div className="qt"><button type="button" aria-label={`Menos ${t.toLowerCase()}`} disabled={v <= de} onClick={() => anda(-1)} data-testid={`${teste}-menos`}><Minus size={22} /></button>
    <label><input type="text" inputMode="numeric" maxLength={3} aria-label={`${t}, em minutos`} value={txt ?? String(v)} onFocus={e => { setTxt(String(v)); const c = e.currentTarget; requestAnimationFrame(() => c.select()); }} onChange={e => { const x = e.target.value.replace(/\D/g, ''); setTxt(x); if (Number(x) >= de) muda(cabe(Number(x))); }} onBlur={() => { if (txt) muda(cabe(Number(txt))); setTxt(null); }} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} data-testid={teste} /><small>{v < 60 ? 'min' : `min, ou ${min(v)}`}</small></label>
    <button type="button" aria-label={`Mais ${t.toLowerCase()}`} disabled={v >= ate} onClick={() => anda(1)} data-testid={`${teste}-mais`}><Plus size={22} /></button></div>;
}
export const FAIXA_TEMPO = { uso: [1, 600], aula: [1, 120], limite: [5, 900], mais: [1, 720] } as const;
export const combinado = (nome: string, uso: number, aula: number, limite: number) => (limite && limite <= uso ? `${nome} usa os aplicativos por até ${min(limite)} no dia.` : `${nome} usa os aplicativos por ${min(uso)}, estuda ${min(aula)} e ganha mais ${min(uso)}. ${limite ? `No dia, até ${min(limite)}.` : 'Sem limite no dia.'}`);

export function Comeco({ nome, r, salva, depois, sair }: { nome: string; r: Regras; salva: Salva; depois: () => void; sair: () => void }) {
  const [n, setN] = useState(0), [v, setV] = useState({ faixa: r.faixa, foco: r.foco ?? [], valores: r.valores ?? [], fe: r.fe, uso: r.uso, aula: r.aula, limite: r.limite }), [indo, setIndo] = useState(false);
  const troca = (k: 'foco' | 'valores', x: string) => { tocar('toque'); setV(a => ({ ...a, [k]: a[k].includes(x) ? a[k].filter(y => y !== x) : [...a[k], x] })); };
  const carta = (on: boolean, t: string, p: string, faz: () => void, teste: string) => <button key={t} type="button" className="ec-c" aria-pressed={on} onClick={() => { tocar('toque'); faz(); }} data-testid={teste}><span><b>{t}</b><small>{p}</small></span><i>{on && <Check size={17} strokeWidth={3} />}</i></button>;
  const fichas = (k: 'foco' | 'valores', l: [string, string][]) => <div className="ec-f">{l.map(([x, t]) => <button key={x} type="button" aria-pressed={v[k].includes(x)} onClick={() => troca(k, x)} data-testid={`${k}-${x}`}>{v[k].includes(x) && <Check size={17} strokeWidth={3} />}{t}</button>)}</div>;
  const tempo = (t: string, k: 'uso' | 'aula' | 'limite') => <div className="ec-t"><p>{t}{k === 'limite' && <button type="button" onClick={() => { tocar('toque'); setV(a => ({ ...a, limite: a.limite ? 0 : 120 })); }} data-testid="ec-sem">{v.limite ? 'Deixar sem limite' : 'Colocar limite'}</button>}</p>{v[k] > 0 ? <Quanto t={t} v={v[k]} de={FAIXA_TEMPO[k][0]} ate={FAIXA_TEMPO[k][1]} muda={m => setV(a => ({ ...a, [k]: m }))} teste={`ec-${k}`} /> : <div className="qt nada">Sem limite</div>}</div>;
  const passos: { t: string; p: string; c: React.ReactNode; ok: boolean }[] = [
    { t: `Qual aula combina com ${nome}?`, p: 'Você pode mudar quando quiser.', ok: true, c: FAIXAS.map(([k, t, p]) => carta(v.faixa === Number(k), t, p, () => setV(a => ({ ...a, faixa: Number(k) })), `faixa-${k}`)) },
    { t: `Onde ${nome} precisa de mais ajuda?`, p: 'As matérias marcadas aparecem mais vezes. As outras continuam entrando.', ok: true, c: fichas('foco', TEMAS.filter(x => REFORCO.includes(x[0]))) },
    { t: 'Quais valores vocês querem reforçar?', p: 'Escolha os que mais importam para a sua casa agora.', ok: true, c: fichas('valores', VALORES) },
    { t: 'E a religião?', p: 'Cada família tem a sua. Você decide se ela entra nas aulas e como.', ok: !!v.fe, c: FE.map(([k, t, p]) => carta(v.fe === k, t, p, () => setV(a => ({ ...a, fe: k })), `fe-${k}`)) },
    { t: 'Quanto tempo de uso e de estudo?', p: 'Você decide. Use os botões ou toque no número e escreva quanto quiser.', ok: true, c: <>{tempo('Tempo de uso', 'uso')}{tempo('Tempo de estudo', 'aula')}{tempo('Limite de uso no dia', 'limite')}<p className="ed-dica" aria-live="polite" data-testid="ec-resumo">{combinado(nome, v.uso, v.aula, v.limite)}</p></> },
  ];
  const q = passos[n], fim = n === passos.length - 1;
  const segue = async () => {
    tocar('botao'); if (!fim) { setN(n + 1); window.scrollTo(0, 0); return; }
    setIndo(true); const temas = TEMAS.map(x => x[0]).filter(t => t !== 'biblia' || v.fe !== 'nenhuma').filter(t => r.temas.includes(t) || t === 'biblia' || v.foco.includes(t) || (t === 'valores' && v.valores.length)); await salva({ ...v, temas, pronto: true }); setIndo(false); depois();
  };
  return <div className="ed ec" data-testid="ed-perguntas">
    <div className="ec-topo"><button type="button" aria-label="Voltar" onClick={() => { tocar('toque'); if (n) setN(n - 1); else sair(); }}><ArrowLeft size={21} /></button><span role="progressbar" aria-valuenow={n + 1} aria-valuemin={1} aria-valuemax={passos.length} aria-label={`Pergunta ${n + 1} de ${passos.length}`}><i style={{ width: `${((n + 1) / passos.length) * 100}%` }} /></span></div>
    <div className="ec-q" key={n}><h1>{q.t}</h1><p className="ed-p">{q.p}</p><div className="ec-o">{q.c}</div></div>
    <button type="button" className="ed-bt" disabled={!q.ok || indo} onClick={() => void segue()} data-testid="ec-segue">{fim ? 'Concluir' : 'Continuar'}</button>
  </div>;
}

/* ---------- Evolução por matéria ---------- */
type Soma = { aulas: number; acertos: number; total: number };
type Tema = Soma & { tema: string; minutos: number; semanas: Soma[]; erros: { p: string; m: string; c: string; titulo: string; em: string }[]; feitas: { aula: string; titulo: string; acertos: number; total: number; em: string }[] };
const pc = (s: Soma) => Math.round((s.acertos / s.total) * 100);
/** Só fala em melhora ou queda com perguntas suficientes dos dois lados. */
function rumo(t: Tema): [string, string] {
  const j = (a: Soma, b: Soma) => ({ aulas: 0, acertos: a.acertos + b.acertos, total: a.total + b.total }), antes = j(t.semanas[0], t.semanas[1]), agora = j(t.semanas[2], t.semanas[3]);
  if (t.total < 4) return ['Começando', '']; if (antes.total >= 5 && agora.total >= 5) { const d = pc(agora) - pc(antes); if (d >= 8) return ['Melhorando', 'bom']; if (d <= -8) return ['Caiu nas últimas semanas', 'ruim']; }
  return pc(t) >= 80 ? ['Indo bem', 'bom'] : pc(t) < 60 ? ['Precisa de ajuda', 'ruim'] : ['No caminho', ''];
}
export function Evolucao({ id, nome, r, conta }: { id: number; nome: string; r: Regras; conta: number }) {
  const [l, setL] = useState<Tema[] | null>(null), [qual, setQual] = useState('');
  useEffect(() => { let vale = true; api<{ temas: Tema[] }>(`/edu/${id}/evolucao`).then(x => { if (vale) setL(x.temas); }).catch(() => undefined); return () => { vale = false; }; }, [id, conta]);
  if (!l) return null;
  const ordem = l.slice().sort((a, b) => b.total - a.total), t = l.find(x => x.tema === qual), certas = l.reduce((s, x) => s + x.acertos, 0), total = l.reduce((s, x) => s + x.total, 0);
  return <><h3>Como {nome} está aprendendo</h3>
    {!l.length ? <div className="ed-c pad"><p className="ed-p" style={{ margin: 0 }}>Assim que {nome} fizer a primeira aula, você vê aqui o que acertou e o que errou em cada matéria.</p></div>
      : <div className="ed-c" data-testid="ed-evolucao"><p className="ev-r"><b>{certas}</b> {certas === 1 ? 'certa' : 'certas'} e <b>{total - certas}</b> {total - certas === 1 ? 'errada' : 'erradas'} nos últimos 28 dias</p>
        {ordem.map(x => { const [f, c] = rumo(x); return <button key={x.tema} type="button" className="ev-l" onClick={() => { tocar('toque'); setQual(x.tema); }} data-testid={`ev-${x.tema}`}><span><b>{nomeTema(x.tema, r)}</b><em className={c}>{f}</em></span><i><u style={{ width: `${pc(x)}%` }} /></i><small>{x.acertos} {x.acertos === 1 ? 'certa' : 'certas'}, {x.total - x.acertos} {x.total - x.acertos === 1 ? 'errada' : 'erradas'}</small><ChevronRight size={18} /></button>; })}</div>}
    {t && <Detalhe t={t} r={r} nome={nome} onClose={() => setQual('')} />}</>;
}
let valorDe: Promise<Map<string, string>> | null = null;
const leValores = () => (valorDe ??= fetch('/edu/aulas.json').then(x => x.json()).then((j: { aulas: { id: string; v?: string }[] }) => new Map(j.aulas.filter(a => a.v).map(a => [a.id, a.v!]))).catch(() => new Map<string, string>()));
function Detalhe({ t, r, nome, onClose }: { t: Tema; r: Regras; nome: string; onClose: () => void }) {
  const [vs, setVs] = useState<Map<string, string>>(new Map()), [todas, setTodas] = useState(false); useEffect(() => { if (t.tema === 'valores' || t.tema === 'familia') void leValores().then(setVs); }, [t.tema]);
  const porValor = VALORES.map(([k, n]) => { const a = t.feitas.filter(x => vs.get(x.aula) === k); return { n, aulas: a.length, acertos: a.reduce((s, x) => s + x.acertos, 0), total: a.reduce((s, x) => s + x.total, 0) }; }).filter(x => x.total);
  const quando = ['Há 3 semanas', 'Há 2 semanas', 'Semana passada', 'Esta semana'];
  return <Folha titulo={nomeTema(t.tema, r)} onClose={onClose} test="f-evolucao"><div className="ev-d">
    <p className="ev-n"><strong>{pc(t)}%</strong> de acerto</p><p className="ed-p" style={{ marginTop: 2 }}>{t.acertos} {t.acertos === 1 ? 'certa' : 'certas'} e {t.total - t.acertos} {t.total - t.acertos === 1 ? 'errada' : 'erradas'}, em {t.aulas} {t.aulas === 1 ? 'aula' : 'aulas'} e {min(Math.max(1, t.minutos))} de estudo.</p>
    <div className="ev-s" role="img" aria-label={t.semanas.map((s, i) => `${quando[i]}: ${s.total ? `${pc(s)}% de acerto` : 'sem aula'}`).join('. ')}>{t.semanas.map((s, i) => <div key={i}><em>{s.total ? `${pc(s)}%` : ''}</em><i className={i === 3 ? 'hoje' : ''} style={{ height: s.total ? Math.max(5, pc(s) * .82) : 0 }} /><span>{quando[i]}</span></div>)}</div>
    {porValor.length > 0 && <><h4>Por valor</h4><ul className="ed-ul">{porValor.map(x => <li key={x.n}><span>{x.n}<small>{x.aulas} {x.aulas === 1 ? 'aula' : 'aulas'}</small></span><b>{x.acertos} de {x.total}</b></li>)}</ul></>}
    <h4>O que {nome} errou</h4>
    {t.erros.length ? <ul className="ev-e">{t.erros.slice(0, todas ? 30 : 4).map((x, i) => <li key={i}><b>{x.p}</b><span>Marcou: {x.m}</span><span className="c">Certa: {x.c}</span><small>{x.titulo}, {dia(x.em)}</small></li>)}</ul> : <p className="ed-p">{t.acertos === t.total ? 'Nada até agora. Acertou tudo de primeira.' : 'As próximas respostas erradas aparecem aqui.'}</p>}
    {t.erros.length > 4 && !todas && <button type="button" className="ed-bt2" onClick={() => setTodas(true)}>Ver mais</button>}
    <h4>Aulas feitas</h4><ul className="ed-ul">{t.feitas.slice(0, 12).map((x, i) => <li key={i}><span>{x.titulo}<small>{dia(x.em)}</small></span><b>{x.acertos} de {x.total}</b></li>)}</ul>
  </div></Folha>;
}

/* ---------- Aulas da família ---------- */
type Perg = { p: string; c: string; e: string[] };
type Minha = { id: number; tema: string; titulo: string; texto: string; perguntas: Perg[] };
const vazia = (): Perg => ({ p: '', c: '', e: ['', ''] });
export function Minhas({ id, r, irmaos, onClose }: { id: number; r: Regras; irmaos: boolean; onClose: () => void }) {
  const [l, setL] = useState<Minha[] | null>(null), [ed, setEd] = useState<Partial<Minha> | null>(null), [e, setE] = useState('');
  const busca = () => api<Minha[]>(`/edu/${id}/minhas`).then(setL).catch((x: Error) => setE(x.message)); useEffect(() => { void busca(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (ed) return <Escreve key={ed.id ?? 'nova'} id={id} r={r} m={ed} irmaos={irmaos} depois={() => { setEd(null); void busca(); }} voltar={() => setEd(null)} />;
  return <Folha titulo="Aulas da família" onClose={onClose} test="f-minhas">
    <p className="ed-p">Escreva do jeito da sua casa: a fé de vocês, um combinado, um valor. Elas entram antes das outras aulas do mesmo tema.</p>{e && <p className="ed-e">{e}</p>}
    {l && l.length > 0 && <div className="mi-l">{l.map(m => <button key={m.id} type="button" onClick={() => { tocar('toque'); setEd(m); }}><span>{m.titulo}<small>{nomeTema(m.tema, r)}, {m.perguntas.length} {m.perguntas.length === 1 ? 'pergunta' : 'perguntas'}</small></span><Pencil size={18} /></button>)}</div>}
    <button type="button" className="fol-b" style={{ marginTop: 16 }} onClick={() => { tocar('botao'); setEd({ tema: r.fe === 'nenhuma' ? 'valores' : 'biblia' }); }} data-testid="mi-nova">Escrever uma aula</button></Folha>;
}
function Escreve({ id, r, m, irmaos, depois, voltar }: { id: number; r: Regras; m: Partial<Minha>; irmaos: boolean; depois: () => void; voltar: () => void }) {
  const [tema, setTema] = useState(m.tema!), [titulo, setTitulo] = useState(m.titulo ?? ''), [texto, setTexto] = useState(m.texto ?? ''), [q, setQ] = useState<Perg[]>(m.perguntas?.map(x => ({ ...x, e: [...x.e, '', ''].slice(0, Math.max(2, x.e.length)) })) ?? [vazia()]), [todos, setTodos] = useState(false), [e, setE] = useState(''), [ok, setOk] = useState(false), [apaga, setApaga] = useState(false);
  const muda = (i: number, v: Partial<Perg>) => { setE(''); setQ(a => a.map((x, k) => (k === i ? { ...x, ...v } : x))); };
  const vai = async () => { setOk(true); try { await api(`/edu/${id}/minhas${m.id ? `/${m.id}` : ''}`, { method: m.id ? 'PUT' : 'POST', body: JSON.stringify({ tema, titulo, texto, perguntas: q.filter(x => x.p || x.c), todos }) }); tocar('sucesso'); depois(); } catch (x) { setE((x as Error).message); setOk(false); } };
  return <Folha titulo={m.id ? 'Mudar a aula' : 'Nova aula'} onClose={voltar} test="f-escreve"><div className="edw">
    <label>Tema<select className="campo" value={tema} onChange={x => setTema(x.target.value)} data-testid="es-tema">{temasDe(r).map(([k]) => <option key={k} value={k}>{nomeTema(k, r)}</option>)}</select></label>
    <label>Nome da aula<input className="campo" value={titulo} maxLength={80} onChange={x => { setE(''); setTitulo(x.target.value); }} data-testid="es-titulo" /></label>
    <label>Texto<textarea className="campo" rows={5} maxLength={1500} value={texto} onChange={x => { setE(''); setTexto(x.target.value); }} data-testid="es-texto" /><small>Cada parágrafo vira uma tela. Frases curtas funcionam melhor.</small></label>
    {q.map((x, i) => <fieldset key={i}><legend>Pergunta {i + 1}{q.length > 1 && <button type="button" aria-label={`Tirar a pergunta ${i + 1}`} onClick={() => setQ(a => a.filter((_, k) => k !== i))}><Trash2 size={17} /></button>}</legend>
      <input className="campo" aria-label="Pergunta" placeholder="Pergunta" maxLength={200} value={x.p} onChange={y => muda(i, { p: y.target.value })} data-testid={`es-p${i}`} /><input className="campo" aria-label="Resposta certa" placeholder="Resposta certa" maxLength={100} value={x.c} onChange={y => muda(i, { c: y.target.value })} data-testid={`es-c${i}`} />
      {x.e.map((y, k) => <input key={k} className="campo" aria-label={`Resposta errada ${k + 1}`} placeholder={k ? 'Outra errada, se quiser' : 'Resposta errada'} maxLength={100} value={y} onChange={z => muda(i, { e: x.e.map((w, j) => (j === k ? z.target.value : w)) })} data-testid={`es-e${i}${k}`} />)}</fieldset>)}
    {q.length < 5 && <button type="button" className="edw-m" onClick={() => { tocar('toque'); setQ(a => [...a, vazia()]); }}><Plus size={18} />Outra pergunta</button>}
    {irmaos && !m.id && <div className="ed-ch"><label><span>Usar também para os irmãos</span><input type="checkbox" checked={todos} onChange={() => setTodos(!todos)} /></label></div>}
    {e && <p className="ed-e" role="alert">{e}</p>}<button type="button" className="fol-b" disabled={ok || !titulo.trim() || !texto.trim()} onClick={() => void vai()} data-testid="es-salva">Salvar aula</button>
    {m.id && <button type="button" className="ed-bt2" onClick={() => { if (!apaga) { setApaga(true); return; } void api(`/edu/${id}/minhas/${m.id}`, { method: 'DELETE' }).then(depois).catch((x: Error) => setE(x.message)); }}>{apaga ? 'Toque de novo para apagar' : 'Apagar esta aula'}</button>}
  </div></Folha>;
}
