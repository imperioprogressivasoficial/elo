import { useCallback, useEffect, useRef, useState } from 'react';
import { BellRing, AppWindow, BookOpen, CalendarDays, ChevronRight, CircleAlert, Clock3, Eye, Hourglass, KeyRound, LockKeyhole, ListChecks, LockOpen, PenLine, Plus, Search, Smartphone, Smile, Sparkles, SunMedium } from 'lucide-react';
import { ouveApp } from '@/app-loja';
import { estadoAvisos, ligarAvisos, type EstadoAvisos } from '@/avisos';
import { Folha, FolhaEscolha } from '@/folha';
import { api, Face } from '@/trajeto';
import { tocar } from '@/som';
import { vivoFamilia } from '@/vivo';
import { Carregando } from '@/casca';
import { Turma } from '@/educacao-turma';
import { combinado, Comeco, Evolucao, FAIXA_TEMPO, FAIXAS, Minhas, nomeTema, Quanto, temasDe, TEMAS, type Regras, type Salva } from '@/educacao-aprender';
import '@/educacao.css';

/* ELO Educação, lado dos pais: regras, bloqueio e liberação de longe, aparelhos e o que a criança aprendeu. */
type Uso = 'livre' | 'diversao' | 'fechado';
type Aparelho = { id: number; nome: string; apps: { p: string; n: string; e?: boolean }[]; estado: { protecao: boolean; motivo?: string | null; falta?: number | null }; vistoEm: string };
type Filho = { id: number; nome: string; foto: string | null; idade: number | null; regras: Regras; pausado: boolean; extraAte: string | null; temPin: boolean; hoje: { segundos: number; aulas: number }; aparelhos: Aparelho[] };
type Relatorio = { dias: { dia: string; segundos: number; aulas: number }[]; apps: { nome: string; segundos: number }[]; temas: { tema: string; aulas: number; acertos: number; total: number }[]; ultimas: { titulo: string; tema: string; acertos: number; total: number; em: string }[] };

const DIAS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'], DIAS_L = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const tempo = (s: number) => { const m = Math.round(s / 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)}h${m % 60 ? String(m % 60).padStart(2, '0') : ''}`; };
const hora = (d: string) => new Date(d).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Bahia' });
const calado = (a: Aparelho) => Date.now() - Date.parse(a.vistoEm);
const haQuanto = (ms: number) => { const m = Math.round(ms / 60_000); return m < 60 ? `${m} min` : m < 2880 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} dias`; };
const diasTexto = (d: number[]) => (d.length === 7 ? 'Todos os dias' : d.join() === '1,2,3,4,5' ? 'Segunda a sexta' : d.join() === '0,6' ? 'Sábado e domingo' : d.length ? d.map(x => DIAS_L[x].slice(0, 3)).join(', ') : 'Nenhum dia');

function situacao(f: Filho): { t: string; p: string; fechado: boolean } {
  const vivos = f.aparelhos.filter(a => calado(a) < 180_000 && a.estado.protecao), a = vivos.find(x => x.estado.motivo) ?? vivos[0];
  if (f.pausado) return { t: 'Bloqueado por você', p: 'Os aplicativos só voltam quando você liberar.', fechado: true };
  if (f.extraAte) return { t: `Liberado até ${hora(f.extraAte)}`, p: 'Depois disso, as regras voltam sozinhas.', fechado: false };
  if (!a) return f.aparelhos.some(x => !x.estado.protecao) ? { t: 'Bloqueio desligado', p: 'Falta ligar o bloqueio no celular da criança.', fechado: false } : { t: 'Celular fora de uso', p: 'As regras continuam valendo nele, até sem internet.', fechado: false };
  const m = a.estado.motivo;
  if (m === 'aula') return { t: 'Hora da aula', p: `O celular volta depois de ${tempo(f.regras.aula * 60)} de aula.`, fechado: true };
  if (m === 'limite') return { t: 'Limite do dia usado', p: 'Os aplicativos voltam amanhã.', fechado: true };
  if (m === 'horario') return { t: 'Fora do horário', p: `Os aplicativos funcionam das ${f.regras.inicio} às ${f.regras.fim}.`, fechado: true };
  return { t: `Faltam ${tempo(Math.max(60, a.estado.falta ?? 0))}`, p: 'de uso até a próxima pausa.', fechado: false };
}

export default function EducacaoPage() {
  const [dados, setDados] = useState<{ cuida: boolean; filhos: Filho[] } | null>(null), [erro, setErro] = useState(''), [qual, setQual] = useState<number | null>(null);
  const [folha, setFolha] = useState(''), [rel, setRel] = useState<Relatorio | null>(null), [aviso, setAviso] = useState(''), [ocupado, setOcupado] = useState(false);
  const busca = useCallback(() => api<{ cuida: boolean; filhos: Filho[] }>('/edu').then(d => { setDados(d); setErro(''); }).catch((e: Error) => setErro(e.message)), []);
  useEffect(() => { void busca(); const t = window.setInterval(() => { if (!document.hidden) void busca(); }, 10_000), s = vivoFamilia.ouve({ muda: busca }); return () => { clearInterval(t); s(); }; }, [busca]);
  const f = dados?.filhos.find(x => x.id === qual) ?? dados?.filhos[0], id = f?.id, aulasHoje = f?.hoje.aulas;
  useEffect(() => { if (!id) return; let vale = true; api<Relatorio>(`/edu/${id}/relatorio?dias=7`).then(r => { if (vale) setRel(r); }).catch(() => undefined); return () => { vale = false; }; }, [id, aulasHoje]);
  useEffect(() => { if (!aviso) return; const t = window.setTimeout(() => setAviso(''), 3800); return () => clearTimeout(t); }, [aviso]);
  if (!dados) return <Carregando aviso={erro || undefined} />;
  if (!f || folha === 'crianca') return <NovaCrianca primeira={!f} cuida={dados.cuida} depois={() => { setFolha(''); void busca(); }} sair={() => setFolha('')} />;

  const r = f.regras, s = situacao(f), pais = !dados.cuida, sem = !f.aparelhos.length;
  const regra = async (v: Partial<Regras>) => { try { const x = await api<{ regras: Regras }>(`/edu/${f.id}/regras`, { method: 'PUT', body: JSON.stringify(v) }); setDados(d => d && { ...d, filhos: d.filhos.map(k => (k.id === f.id ? { ...k, regras: x.regras } : k)) }); tocar('sucesso'); } catch (e) { setAviso((e as Error).message); } };
  const agora = async (acao: string, min?: number) => { setOcupado(true); tocar('botao'); try { await api(`/edu/${f.id}/agora`, { method: 'POST', body: JSON.stringify({ acao, minutos: min }) }); await busca(); } catch (e) { setAviso((e as Error).message); } finally { setOcupado(false); } };
  const linha = (Icone: typeof Clock3, t: string, v: string, qualFolha: string, teste: string) => <button type="button" className="ed-l" disabled={!pais} onClick={() => { tocar('toque'); setFolha(qualFolha); }} data-testid={teste}><Icone size={21} /><span>{t}</span><b>{v}</b>{pais && <ChevronRight size={18} />}</button>;
  const maior = Math.max(1, ...(rel?.dias.map(d => d.segundos) ?? [1]));

  if (folha === 'perguntas') return <Comeco key={f.id} nome={f.nome} r={r} salva={regra} sair={() => setFolha('')} depois={() => { window.scrollTo(0, 0); setFolha(sem ? (f.temPin ? 'ligar' : 'pin-ligar') : ''); }} />;
  return <div className="ed" data-testid="educacao">
    <div className="ed-t"><h1>{dados.filhos.length > 1 ? 'Seus filhos' : f.nome}</h1>{pais && <button type="button" onClick={() => { tocar('toque'); setFolha('crianca'); }} aria-label="Adicionar criança" data-testid="ed-mais-um"><Plus size={20} /></button>}</div>
    {dados.filhos.length > 1 && <div className="ed-f" role="tablist">{dados.filhos.map(k => <button key={k.id} type="button" role="tab" aria-selected={k.id === f.id} onClick={() => { tocar('toque'); setRel(null); setQual(k.id); }}><Face kid={{ id: k.id, name: k.nome, photoUrl: k.foto } as never} size={30} />{k.nome}</button>)}</div>}

    {sem ? <section className="ed-cap" data-testid="ed-comeco"><img src="/edu/turma/grupo.webp" alt="" width={1000} height={394} />
      <h2>Tempo de tela que vira aula</h2><p>{f.nome} usa o celular, os aplicativos pausam na hora que você escolher e voltam depois de uma aula curta.</p>
      {pais && <button type="button" className="ed-bt" onClick={() => { tocar('botao'); setFolha(!r.pronto ? 'perguntas' : f.temPin ? 'ligar' : 'pin-ligar'); }} data-testid="ed-ligar">{r.pronto ? `Ligar o celular de ${f.nome}` : 'Começar'}</button>}
      <a className="ed-bt2" href={`/edu/index.html?faixa=${r.faixa}&aula=1&nome=${encodeURIComponent(f.nome)}`}>Ver como {f.nome} vai ver</a></section>
      : <section className={`ed-cap com ${s.fechado ? 'fechado' : ''}`} data-testid="ed-situacao">
        <h2>{s.t}</h2><p>{s.p}</p>
        <dl><div><dt>Uso hoje</dt><dd>{tempo(f.hoje.segundos)}{r.limite > 0 && <small> de {tempo(r.limite * 60)}</small>}</dd></div><div><dt>Aulas hoje</dt><dd>{f.hoje.aulas}</dd></div></dl>
        {pais && <div className="ed-ac">{f.pausado || f.extraAte
          ? <><button type="button" className="ed-bt" disabled={ocupado} onClick={() => void agora('normal')} data-testid="ed-normal"><LockOpen size={20} />Voltar às regras</button>{f.extraAte && <button type="button" className="ed-bt claro" disabled={ocupado} onClick={() => void agora('bloquear')} data-testid="ed-bloquear"><LockKeyhole size={20} />Bloquear</button>}</>
          : <><button type="button" className="ed-bt" disabled={ocupado} onClick={() => void agora('bloquear')} data-testid="ed-bloquear"><LockKeyhole size={20} />Bloquear agora</button><button type="button" className="ed-bt claro" disabled={ocupado} onClick={() => setFolha('mais')} data-testid="ed-mais"><Plus size={20} />Dar tempo</button></>}</div>}
      </section>}

    {!sem && <Evolucao key={f.id} id={f.id} nome={f.nome} r={r} conta={f.hoje.aulas} />}

    <h3>Regras</h3>
    <div className="ed-c">
      {linha(Hourglass, 'Tempo de uso', tempo(r.uso * 60), 'uso', 'ed-uso')}
      {linha(BookOpen, 'Tempo de estudo', tempo(r.aula * 60), 'aula', 'ed-aula')}
      {linha(SunMedium, 'Limite do dia', r.limite ? tempo(r.limite * 60) : 'Sem limite', 'limite', 'ed-limite')}
      {linha(CalendarDays, 'Dias e horário', `${r.inicio} às ${r.fim}`, 'horario', 'ed-horario')}
    </div>
    <h3>Aulas</h3>
    <div className="ed-c">
      {linha(Smile, 'A turma dos Elos', '10 amigos', 'turma', 'ed-turma')}
      {linha(Sparkles, 'Idade das aulas', FAIXAS[r.faixa][1], 'faixa', 'ed-faixa')}
      {linha(BookOpen, 'Temas', temasDe(r).every(([k]) => r.temas.includes(k)) ? 'Todos' : `${temasDe(r).filter(([k]) => r.temas.includes(k)).length} de ${temasDe(r).length}`, 'temas', 'ed-temas')}
      {linha(PenLine, 'Aulas da família', '', 'minhas', 'ed-minhas')}
      {linha(ListChecks, 'O que você quer reforçar', '', 'perguntas', 'ed-reforco')}
      <a className="ed-l" href={`/edu/index.html?faixa=${r.faixa}&aula=1&nome=${encodeURIComponent(f.nome)}&temas=${r.temas.join(',')}`}><Eye size={21} /><span>Experimentar uma aula</span><ChevronRight size={18} /></a>
    </div>
    {!sem && <><h3>Aparelhos</h3>
      <div className="ed-c">
        <Avisos />
        {f.aparelhos.map(a => { const c = calado(a), ruim = !a.estado.protecao; return <button key={a.id} type="button" className={`ed-l alto ${ruim ? 'ruim' : ''}`} disabled={!pais} onClick={() => setFolha(`aparelho-${a.id}`)} data-testid="ed-aparelho">{ruim ? <CircleAlert size={21} /> : <Smartphone size={21} />}<span>{a.nome}<small>{ruim ? 'Bloqueio desligado. Toque para ver como ligar.' : c < 180_000 ? 'Bloqueio ligado, em uso agora' : `Bloqueio ligado, último sinal há ${haQuanto(c)}`}</small></span>{pais && <ChevronRight size={18} />}</button>; })}
        {linha(AppWindow, 'Aplicativos', '', 'apps', 'ed-apps')}
        {linha(KeyRound, 'PIN dos pais', f.temPin ? 'Criado' : 'Falta criar', 'pin', 'ed-pin')}
        {pais && <button type="button" className="ed-l" onClick={() => setFolha('ligar')} data-testid="ed-outro"><Plus size={21} /><span>Ligar outro aparelho</span><ChevronRight size={18} /></button>}
      </div></>}

    {rel && !sem && <><h3>Tempo de tela em 7 dias</h3>
      <div className="ed-c pad" data-testid="ed-relatorio">
        <div className="ed-g" role="img" aria-label={`Tempo de uso por dia: ${rel.dias.map(d => `${DIAS_L[new Date(`${d.dia}T12:00:00Z`).getUTCDay()]} ${tempo(d.segundos)}`).join(', ')}`}>{rel.dias.map(d => <div key={d.dia}><em>{d.segundos ? tempo(d.segundos) : ''}</em><i style={{ height: d.segundos ? Math.max(4, Math.round((d.segundos / maior) * 112)) : 0 }} /><span>{DIAS[new Date(`${d.dia}T12:00:00Z`).getUTCDay()]}</span></div>)}</div>
        {rel.apps.length > 0 && <><h4>Onde o tempo foi</h4><ul className="ed-ul">{rel.apps.slice(0, 5).map(a => <li key={a.nome}><span>{a.nome}</span><b>{tempo(a.segundos)}</b></li>)}</ul></>}
      </div></>}

    {folha === 'uso' && <FolhaTempo titulo="Tempo de uso" texto={`Quanto tempo ${f.nome} usa os aplicativos antes de estudar. Você escolhe quais contam em Aplicativos.`} valor={r.uso} k="uso" rapidas={[15, 30, 45, 60, 90]} conta={v => combinado(f.nome, v, r.aula, r.limite)} onAplicar={v => void regra({ uso: v })} onClose={() => setFolha('')} />}
    {folha === 'aula' && <FolhaTempo titulo="Tempo de estudo" texto={`Quanto tempo ${f.nome} estuda para os aplicativos voltarem.`} valor={r.aula} k="aula" rapidas={[5, 10, 15, 30, 60]} conta={v => combinado(f.nome, r.uso, v, r.limite)} onAplicar={v => void regra({ aula: v })} onClose={() => setFolha('')} />}
    {folha === 'limite' && <FolhaTempo titulo="Limite do dia" texto="O máximo de uso no dia, somando todos os aparelhos." valor={r.limite} k="limite" rapidas={[60, 120, 180, 240, 0]} conta={v => combinado(f.nome, r.uso, r.aula, v)} onAplicar={v => void regra({ limite: v })} onClose={() => setFolha('')} />}
    {folha === 'turma' && <Turma r={r} nome={f.nome} onClose={() => setFolha('')} />}
    {folha === 'faixa' && <FolhaEscolha titulo="Idade das aulas" valor={String(r.faixa)} opcoes={FAIXAS.map(([k, t]) => [k, t] as [string, string])} onAplicar={v => void regra({ faixa: Number(v) })} onClose={() => setFolha('')} test="f-faixa" />}
    {folha === 'mais' && <FolhaTempo titulo="Dar tempo sem estudo" texto="Os aplicativos abrem agora por este tempo. Depois, as regras voltam sozinhas." valor={30} k="mais" rapidas={[15, 30, 60, 120]} onAplicar={v => void agora('liberar', v)} onClose={() => setFolha('')} />}
    {folha === 'horario' && <Horario r={r} salva={regra} onClose={() => setFolha('')} />}
    {folha === 'temas' && <Temas r={r} salva={regra} onClose={() => setFolha('')} />}
    {folha === 'minhas' && <Minhas id={f.id} r={r} irmaos={dados.filhos.length > 1} onClose={() => setFolha('')} />}
    {folha === 'apps' && <Apps f={f} salva={regra} onClose={() => setFolha('')} />}
    {folha.startsWith('pin') && <Pin f={f} depois={() => { void busca(); setFolha(folha === 'pin-ligar' ? 'ligar' : ''); }} onClose={() => setFolha('')} />}
    {folha === 'ligar' && <Ligar f={f} semPin={() => setFolha('pin-ligar')} onClose={() => setFolha('')} />}
    {f.aparelhos.filter(a => folha === `aparelho-${a.id}`).map(a => <UmAparelho key={a.id} f={f} a={a} depois={() => { void busca(); setFolha(''); }} onClose={() => setFolha('')} />)}
    {aviso && <p className="ed-aviso" role="alert">{aviso}</p>}
  </div>;
}

function FolhaTempo({ titulo, texto, valor, k, rapidas, conta, onAplicar, onClose }: { titulo: string; texto: string; valor: number; k: keyof typeof FAIXA_TEMPO; rapidas: number[]; conta?: (v: number) => string; onAplicar: (v: number) => void; onClose: () => void }) {
  const [v, setV] = useState(valor), [de, ate] = FAIXA_TEMPO[k];
  return <Folha titulo={titulo} onClose={onClose} test={`f-${k}`}>{fechar => <>
    <p className="ed-p">{texto}</p>{v ? <Quanto t={titulo} v={v} de={de} ate={ate} muda={setV} teste={`q-${k}`} /> : <div className="qt nada">Sem limite</div>}
    <div className="fol-op qt-r">{rapidas.map(m => <button key={m} type="button" aria-pressed={v === m} onClick={() => { tocar('toque'); setV(m); }} data-testid={`op-${m}`}>{m ? tempo(m * 60) : 'Sem limite'}</button>)}</div>
    {conta && <p className="ed-dica" aria-live="polite">{conta(v)}</p>}
    <button type="button" className="fol-b" style={{ marginTop: 16 }} onClick={() => { onAplicar(v); fechar(); }} data-testid="folha-aplicar">Aplicar</button></>}</Folha>;
}

function Horario({ r, salva, onClose }: { r: Regras; salva: Salva; onClose: () => void }) {
  const [dias, setDias] = useState(r.dias), [ini, setIni] = useState(r.inicio), [fim, setFim] = useState(r.fim), ruim = !ini || !fim || ini >= fim;
  return <Folha titulo="Dias e horário" onClose={onClose} test="f-horario">{fechar => <>
    <p className="ed-p">Em que dias e horas os aplicativos abrem. Fora disso, só os que estão em Sempre aberto.</p>
    <div className="ed-dias">{DIAS.map((d, i) => <button key={i} type="button" aria-label={DIAS_L[i]} aria-pressed={dias.includes(i)} onClick={() => { tocar('toque'); setDias(x => (x.includes(i) ? x.filter(k => k !== i) : [...x, i].sort())); }}>{d}</button>)}</div><p className="ed-p">{diasTexto(dias)}</p>
    <div className="ed-hs"><label>Das<input type="time" className="campo" value={ini} onChange={e => setIni(e.target.value)} /></label><label>Até as<input type="time" className="campo" value={fim} onChange={e => setFim(e.target.value)} /></label></div>
    {ruim && <p className="ed-e">A hora de terminar precisa ser depois da hora de começar.</p>}
    <button type="button" className="fol-b" disabled={ruim} onClick={() => { void salva({ dias, inicio: ini, fim }); fechar(); }} data-testid="folha-aplicar">Aplicar</button></>}</Folha>;
}
function Temas({ r, salva, onClose }: { r: Regras; salva: Salva; onClose: () => void }) {
  const [t, setT] = useState(r.temas);
  return <Folha titulo="Temas das aulas" onClose={onClose} test="f-temas">{fechar => <>
    <div className="ed-ch">{temasDe(r).map(([k]) => <label key={k}><span>{nomeTema(k, r)}</span><input type="checkbox" checked={t.includes(k)} onChange={() => { tocar('toque'); setT(x => (x.includes(k) ? x.filter(y => y !== k) : [...x, k])); }} /></label>)}</div>
    {!t.length && <p className="ed-e">Deixe pelo menos um tema ligado.</p>}
    <button type="button" className="fol-b" disabled={!t.length} onClick={() => { void salva({ temas: t }); fechar(); }} data-testid="folha-aplicar">Aplicar</button></>}</Folha>;
}
const USOS: [Uso, string][] = [['livre', 'Sempre aberto'], ['diversao', 'Com tempo'], ['fechado', 'Bloqueado']];
function Apps({ f, salva, onClose }: { f: Filho; salva: Salva; onClose: () => void }) {
  const [q, setQ] = useState(''), [m, setM] = useState(f.regras.apps);
  const todos = new Map(f.aparelhos.flatMap(a => a.apps.map(x => [x.p, x] as const)));
  const lista = [...todos.values()].filter(x => x.n.toLowerCase().includes(q.trim().toLowerCase())).sort((a, b) => a.n.localeCompare(b.n, 'pt-BR'));
  return <Folha titulo="Aplicativos" onClose={onClose} test="f-apps">{fechar => <>
    <p className="ed-p">Vale para qualquer aplicativo do celular. Com tempo: conta e pausa para a aula. Sempre aberto: nunca pausa, como telefone e mensagens. Bloqueado: não abre.</p>
    <label className="ed-q"><Search size={18} /><input value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar aplicativo" /></label>
    <div className="ed-as">{lista.map(x => { const v = m[x.p] ?? (x.e ? 'livre' : 'diversao'); return <label key={x.p}><span>{x.n}</span><select value={v} onChange={e => { tocar('toque'); setM(k => ({ ...k, [x.p]: e.target.value as Uso })); }} data-v={v}>{USOS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>; })}{!lista.length && <p className="ed-p">{todos.size ? 'Nenhum aplicativo com esse nome.' : 'A lista chega assim que o celular da criança se conectar.'}</p>}</div>
    <button type="button" className="fol-b" onClick={() => { void salva({ apps: m }); fechar(); }} data-testid="folha-aplicar">Aplicar</button></>}</Folha>;
}
function Pin({ f, depois, onClose }: { f: Filho; depois: () => void; onClose: () => void }) {
  const [v, setV] = useState(''), [e, setE] = useState(''), [ok, setOk] = useState(false);
  const vai = async () => { setOk(true); try { await api(`/edu/${f.id}/pin`, { method: 'PUT', body: JSON.stringify({ pin: v }) }); tocar('sucesso'); depois(); } catch (x) { setE((x as Error).message); setOk(false); } };
  return <Folha titulo={f.temPin ? 'Trocar o PIN' : 'Crie o PIN dos pais'} onClose={onClose} test="f-pin">
    <p className="ed-p">No celular de {f.nome}, as Configurações e a loja de aplicativos só abrem com este PIN. Não use a data de nascimento.</p>
    <input className="campo ed-pin" inputMode="numeric" autoComplete="off" maxLength={6} placeholder="4 a 6 números" value={v} onChange={x => { setE(''); setV(x.target.value.replace(/\D/g, '')); }} data-testid="pin-campo" />
    {e && <p className="ed-e">{e}</p>}<button type="button" className="fol-b" disabled={v.length < 4 || ok} onClick={() => void vai()} data-testid="pin-salva">Salvar PIN</button></Folha>;
}
function Ligar({ f, semPin, onClose }: { f: Filho; semPin: () => void; onClose: () => void }) {
  const [c, setC] = useState<{ codigo: string; expiraEm: string } | null>(null), [qr, setQr] = useState(''), [e, setE] = useState(''), pediu = useRef(false), antes = useRef(f.aparelhos.length);
  const gera = useCallback(async () => { setE(''); setC(null); try { const r = await api<{ codigo: string; expiraEm: string }>(`/edu/${f.id}/codigo`, { method: 'POST' }); setC(r); const Q = await import('qrcode'); setQr(await Q.toDataURL(`${location.origin}/edu/parear.html?c=${r.codigo}`, { width: 520, margin: 1, color: { dark: '#03282b', light: '#ffffff' } })); } catch (x) { if ((x as { status?: number }).status === 409) semPin(); else setE((x as Error).message); } }, [f.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!pediu.current) { pediu.current = true; void gera(); } }, [gera]);
  const chegou = f.aparelhos.length > antes.current;
  if (chegou) return <Folha titulo="Celular ligado" onClose={onClose} test="f-ligado"><p className="ed-p">{f.aparelhos.at(-1)!.nome} já está na conta. Agora siga na tela dele para ligar o bloqueio.</p><button type="button" className="fol-b" onClick={onClose}>Entendi</button></Folha>;
  return <Folha titulo={`Ligar o celular de ${f.nome}`} onClose={onClose} test="f-ligar">
    <div className="ed-qr"><p className="ed-p">Abra a câmera do celular da criança e aponte para o código. Funciona em Android 8 ou mais novo.</p>
      {c && qr ? <><img src={qr} alt="QR Code para ligar o celular" width={260} height={260} /><p className="ed-cod" data-testid="ed-codigo">{c.codigo}</p><p className="ed-p">Se preferir, abra {location.host}/edu/parear.html nele e escreva este código. Vale até {hora(c.expiraEm)}.</p></> : e ? <><p className="ed-e">{e}</p><button type="button" className="fol-b" onClick={() => void gera()}>Tentar de novo</button></> : <div className="ed-esp" aria-label="Gerando o código" />}
      <p className="ed-p">No iPhone o bloqueio ainda não funciona: depende de uma autorização da Apple.</p></div></Folha>;
}
/** O aviso de bloqueio desligado só serve se chegar: enquanto está desligado neste celular, aparece aqui. */
function Avisos() {
  const [e, setE] = useState<EstadoAvisos>('on'), [erro, setErro] = useState('');
  useEffect(() => { const f = () => void estadoAvisos().then(setE).catch(() => undefined); f(); return ouveApp(f); }, []);
  if (e !== 'off' && e !== 'blocked') return null;
  return <button type="button" className="ed-l alto" disabled={e === 'blocked'} onClick={() => { tocar('botao'); void ligarAvisos().then(setE).catch((x: Error) => setErro(x.message)); }} data-testid="ed-avisos"><BellRing size={21} /><span>{e === 'blocked' ? 'Avisos bloqueados neste celular' : 'Ligar os avisos neste celular'}<small>{erro || (e === 'blocked' ? 'Libere as notificações nas configurações do celular.' : 'Você fica sabendo se o bloqueio for desligado.')}</small></span>{e === 'off' && <ChevronRight size={18} />}</button>;
}
function UmAparelho({ f, a, depois, onClose }: { f: Filho; a: Aparelho; depois: () => void; onClose: () => void }) {
  const [certeza, setCerteza] = useState(false), [e, setE] = useState('');
  return <Folha titulo={a.nome} onClose={onClose} test="f-aparelho">
    {!a.estado.protecao && <p className="ed-p">O bloqueio está desligado. No celular da criança, abra o ELO Educação e toque em Ligar o bloqueio.</p>}
    <p className="ed-p">Último sinal: {calado(a) < 60_000 ? 'agora mesmo' : `há ${haQuanto(calado(a))}`}.</p>
    {certeza ? <><p className="ed-p">O celular fica sem nenhuma regra e sai da conta de {f.nome}. O histórico de uso dele também é apagado.</p>{e && <p className="ed-e">{e}</p>}<button type="button" className="fol-b perigo" onClick={() => void api(`/edu/${f.id}/aparelhos/${a.id}`, { method: 'DELETE' }).then(depois).catch((x: Error) => setE(x.message))} data-testid="ed-tira-sim">Sim, tirar</button></> : <button type="button" className="ed-bt2" onClick={() => setCerteza(true)} data-testid="ed-tira">Tirar este aparelho</button>}</Folha>;
}

function NovaCrianca({ primeira, cuida, depois, sair }: { primeira: boolean; cuida: boolean; depois: () => void; sair: () => void }) {
  const [n, setN] = useState(''), [d, setD] = useState(''), [e, setE] = useState(''), [ok, setOk] = useState(false), hoje = new Date().toISOString().slice(0, 10);
  if (cuida) return <div className="ed"><h1>Nenhuma criança ainda</h1><p className="ed-p">Quando os pais adicionarem, ela aparece aqui.</p></div>;
  const vai = async (x: React.FormEvent) => { x.preventDefault(); if (n.trim().length < 2) { setE('Escreva o nome da criança.'); return; } if (!d || d > hoje || d < '2005-01-01') { setE('Confira a data de nascimento.'); return; } setOk(true); try { await api('/children', { method: 'POST', body: JSON.stringify({ name: n.trim(), birthDate: d }) }); tocar('sucesso'); depois(); } catch (y) { setE((y as Error).message); setOk(false); } };
  return <form className="ed ec" onSubmit={x => void vai(x)} noValidate data-testid="ed-crianca"><div className="ec-q"><img className="ec-img" src="/edu/turma/grupo.webp" alt="" width={1000} height={394} /><h1>{primeira ? 'Quem vai aprender com a turma?' : 'Adicionar criança'}</h1><p className="ed-p">A idade escolhe as aulas certas para começar.</p>
    <div className="edw"><label>Nome<input className="campo" autoComplete="off" value={n} maxLength={80} onChange={x => { setE(''); setN(x.target.value); }} data-testid="nc-nome" /></label><label>Nascimento<input className="campo" type="date" max={hoje} value={d} onChange={x => { setE(''); setD(x.target.value); }} data-testid="nc-data" /></label></div>{e && <p className="ed-e" role="alert">{e}</p>}</div>
    <button type="submit" className="ed-bt" disabled={ok} data-testid="nc-salva">Continuar</button>{!primeira && <button type="button" className="ed-bt2" onClick={sair}>Cancelar</button>}</form>;
}
