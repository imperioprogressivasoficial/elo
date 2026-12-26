import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, BadgeCheck, Camera, Check, Clock3, RotateCcw, ScanFace, TriangleAlert } from 'lucide-react';
import { Obj, type Objeto } from '@/objetos';
import { ate } from '@/libera';
import { tocar } from '@/som';
import { api } from '@/trajeto';
import '@/esquecido.css';
import type { Rosto } from '@/rosto-vivo';
import '@/identidade.css';

const RostoVivo = lazy(() => import('@/rosto-vivo').then(m => ({ default: m.RostoVivo })));

export type Estado = { status: 'nova' | 'analise' | 'aprovado' | 'recusado'; desde: string | null; motivo: string | null; enviadoEm: string | null; prazo?: string | null; nome: string };
const DOCS = ['CNH', 'RG', 'CIN', 'Passaporte'], DIA = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Bahia' });

async function menor(file: Blob) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image(); img.src = url; await img.decode();
    const k = Math.min(1, 1800 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    const out = await new Promise<Blob | null>(r => c.toBlob(r, 'image/jpeg', .88)); if (!out) throw new Error(); return out;
  } finally { URL.revokeObjectURL(url); }
}

/** Verificação de identidade do responsável. A do motorista fica em conta-verificada.tsx, junto com o veículo. */
export function Identidade() {
  const base = '';
  const [e, setE] = useState<Estado | null>(null), [erro, setErro] = useState(''), [fazendo, setFazendo] = useState(false);
  const carrega = useCallback(() => api<Estado>(`${base}/identidade`).then(setE).catch(x => setErro((x as Error).message)), [base]);
  useEffect(() => { void carrega(); }, [carrega]);
  if (!e) return erro ? <p className="es-e" role="alert">{erro}</p> : <div className="skeleton h-72 rounded-[28px]" />;
  const linha = (nome: Objeto, t: string, s: string) => <li><span><Obj nome={nome} /></span><div><b>{t}</b><p>{s}</p></div></li>;
  const topo = e.status === 'aprovado' ? { Icon: BadgeCheck, t: 'Identidade verificada', s: `Conferida em ${DIA.format(new Date(e.desde!))}.` } : e.status === 'analise' ? { Icon: Clock3, t: 'Em análise', s: `Recebemos suas fotos. ${ate(e.prazo)}. Avisamos no celular.` }
    : e.status === 'recusado' ? { Icon: TriangleAlert, t: 'Envie de novo', s: e.motivo ?? '' } : { Icon: BadgeCheck, t: 'Verifique sua identidade', s: 'O motorista e a escola sabem com quem estão falando.' };
  return <div className="id" data-testid="identidade" data-status={e.status}>
    <section className={`id-topo ${e.status}`}><topo.Icon size={46} strokeWidth={1.9} aria-hidden="true" /><h1>{topo.t}</h1><p>{topo.s}</p></section>
    <ul className="id-lista">{linha('documentos', 'O que conferimos', 'Seu documento e o seu rosto ao vivo na câmera. Uma pessoa do ELO compara os dois.')}
      {linha('embarque', 'O que o motorista vê', 'Só o selo ao lado do nome da criança. Nunca o documento.')}
      {linha('seguranca', 'O que acontece com as fotos', 'Só quem confere abre. Depois da decisão, elas são apagadas.')}</ul>
    {(e.status === 'nova' || e.status === 'recusado') && <button className="fol-b" onClick={() => setFazendo(true)} data-testid="identidade-comecar">{e.status === 'recusado' ? 'Enviar de novo' : 'Verificar agora'}</button>}
    {e.status === 'aprovado' && <p className="id-nota">Se você mudar o nome, o selo sai e é preciso conferir de novo.</p>}
    {fazendo && <EnvioIdentidade base={base} nome={e.nome} onClose={() => setFazendo(false)} onFeito={() => { setFazendo(false); window.scrollTo(0, 0); void carrega(); }} />}
  </div>;
}

type Foto = { ver: string; path?: string; erro?: boolean };
const manda = async (base: string, blob: Blob) => {
  const { uploadURL, objectPath } = await api<{ uploadURL: string; objectPath: string }>(`${base}/identidade/foto`, { method: 'POST', body: '{}' });
  if (!(await fetch(uploadURL, { method: 'PUT', body: blob, headers: { 'Content-Type': 'image/jpeg' } })).ok) throw new Error('A foto não chegou. Tire de novo.');
  return objectPath;
};
/** Fotos fechadas (documento, veículo): cada quadro abre a câmera de trás, envia na hora e deixa trocar. */
export function useFotos<Q extends string>(base: string, setErro: (e: string) => void) {
  const [f, setF] = useState<Partial<Record<Q, Foto>>>({}), alvo = useRef<Q | null>(null), arq = useRef<HTMLInputElement>(null), urls = useRef<string[]>([]);
  useEffect(() => () => urls.current.forEach(u => URL.revokeObjectURL(u)), []);
  const chega = async (file?: File) => {
    const q = alvo.current; if (!file || !q) return; const por = (x: Foto) => setF(v => ({ ...v, [q]: x })); setErro('');
    let ver = ''; try { const blob = await menor(file); ver = URL.createObjectURL(blob); urls.current.push(ver); por({ ver }); por({ ver, path: await manda(base, blob) }); }
    catch (x) { if (ver) por({ ver, erro: true }); setErro((x as Error).message || 'Não deu para abrir essa foto. Tire outra.'); }
  };
  const quadro = (q: Q, t: string, s: string, Icone = Camera) => { const x = f[q]; return <button type="button" className={`id-foto ${x ? 'tem' : ''}`} onClick={() => { alvo.current = q; const a = arq.current!; a.value = ''; a.click(); }} data-testid={`foto-${q}`} data-ok={!!x?.path}>{x ? <><img src={x.ver} alt={t} /><em>{x.path ? <><RotateCcw size={16} />Tirar outra</> : x.erro ? <><RotateCcw size={16} />Tentar de novo</> : 'Enviando…'}</em></> : <><Icone size={34} strokeWidth={1.8} /><b>{t}</b><small>{s}</small></>}</button>; };
  const campo = <input ref={arq} type="file" accept="image/*" capture="environment" className="hidden" onChange={e => void chega(e.target.files?.[0])} data-testid="foto-arquivo" />;
  return { f, quadro, campo };
}

/** Tela cheia em passos: volta, barrinha do caminho, conteúdo e o botão embaixo. */
export function Passos({ rotulo, passo, total, onVoltar, erro, botao, children, test }: { rotulo: string; passo: number; total: number; onVoltar: () => void; erro: string; botao: React.ReactNode; children: React.ReactNode; test: string }) {
  const caixa = useRef<HTMLDivElement>(null), volta = useRef(onVoltar); volta.current = onVoltar;
  useEffect(() => { const old = document.body.style.overflow; document.body.style.overflow = 'hidden'; caixa.current?.focus({ preventScroll: true }); const t = (e: KeyboardEvent) => { if (e.key === 'Escape') volta.current(); }; addEventListener('keydown', t); return () => { document.body.style.overflow = old; removeEventListener('keydown', t); }; }, []);
  return <div className="es" role="dialog" aria-modal="true" aria-label={rotulo} tabIndex={-1} ref={caixa} data-testid={test}>
    <div className="es-t"><button type="button" onClick={onVoltar} aria-label="Voltar" className="topo-bt"><ArrowLeft size={22} /></button><span className="es-p" aria-label={`Passo ${passo + 1} de ${total}`}>{Array.from({ length: total }, (_, i) => <i key={i} className={i <= passo ? 'on' : ''} />)}</span></div>
    <div className="es-c" key={passo}>{children}</div>
    <div className="es-r">{erro && <p className="es-e" role="alert">{erro}</p>}{botao}</div>
  </div>;
}

/** Documento, fotos do documento e o rosto ao vivo. Serve ao motorista (base /driver/CÓDIGO) e ao responsável (base vazia). */
export function EnvioIdentidade({ base, nome: nomeConta, motorista, onClose, onFeito }: { base: string; nome: string; motorista?: boolean; onClose: () => void; onFeito: () => void }) {
  const [passo, setPasso] = useState(0), [nome, setNome] = useState(nomeConta.trim().includes(' ') ? nomeConta : ''), [doc, setDoc] = useState('CNH'), [aceite, setAceite] = useState(false);
  const [rosto, setRosto] = useState<{ fotos: Rosto[]; sozinho: boolean } | null>(null), [erro, setErro] = useState(''), [busy, setBusy] = useState(false), { f, quadro, campo } = useFotos<'frente' | 'verso'>(base, setErro);
  const envia = useCallback((b: Blob) => manda(base, b), [base]), pronto = useCallback((fotos: Rosto[], sozinho: boolean) => setRosto({ fotos, sozinho }), []);
  // Motorista conduz crianças: o documento dele é a CNH.
  const docs = motorista ? ['CNH'] : DOCS, ok = [nome.trim().split(/\s+/).length > 1, !!f.frente?.path && (!f.verso || !!f.verso.path), !!rosto && aceite][passo];
  const segue = async () => {
    if (passo < 2) { setErro(''); setPasso(passo + 1); return; } setBusy(true); setErro('');
    try { await api(`${base}/identidade`, { method: 'POST', body: JSON.stringify({ nome, documento: doc, frente: f.frente?.path, verso: f.verso?.path, rosto: rosto!.fotos.map(x => x.path), sozinho: rosto!.sozinho, aceite }) }); tocar('sucesso'); onFeito(); }
    catch (x) { setErro((x as Error).message); setBusy(false); if ((x as { status?: number }).status === 409) setRosto(null); }
  };
  return <Passos rotulo="Verificar identidade" passo={passo} total={3} onVoltar={() => (passo ? setPasso(passo - 1) : onClose())} erro={erro} test="identidade-envio" botao={(passo < 2 || rosto) && <button className="fol-b" disabled={!ok || busy} onClick={() => void segue()} data-testid="identidade-segue">{busy ? 'Enviando…' : passo < 2 ? 'Continuar' : <><Check size={19} strokeWidth={3} />Enviar para análise</>}</button>}>
    {campo}
    {passo === 0 && <><h2>{motorista ? 'Sua CNH' : 'Seu documento'}</h2><p>O nome precisa estar igual ao do documento.</p><label className="id-campo"><span>Nome completo</span><input className="es-txt" value={nome} onChange={e => setNome(e.target.value)} autoComplete="name" maxLength={120} data-testid="identidade-nome" /></label>{docs.length > 1 && <div className="es-op" role="radiogroup" aria-label="Documento">{docs.map(d => <button key={d} type="button" role="radio" aria-checked={doc === d} aria-pressed={doc === d} onClick={() => setDoc(d)} data-testid={`identidade-doc-${d}`}>{d}</button>)}</div>}</>}
    {passo === 1 && <><h2>Foto do documento</h2><p>Em lugar claro, sem reflexo e com tudo legível.</p>{quadro('frente', 'Frente', 'Lado com a sua foto')}{doc !== 'Passaporte' && quadro('verso', 'Verso', 'Se o documento for aberto, uma foto basta')}</>}
    {passo === 2 && (!rosto ? <><h2>Agora o seu rosto</h2><p>Sem boné e sem óculos escuros. Siga os movimentos.</p><Suspense fallback={<div className="skeleton h-72 rounded-[28px]" />}><RostoVivo base={base} envia={envia} onPronto={pronto} /></Suspense></>
      : <><h2>Rosto registrado</h2><p>Confira se ficou nítido.</p><div className="rv-f">{rosto.fotos.map((x, i) => <img key={x.path} src={x.ver} alt={i ? '' : 'Seu rosto'} />)}</div><button type="button" className="es-l" onClick={() => setRosto(null)} data-testid="rosto-refazer"><ScanFace size={18} className="mr-1.5 inline" />Fazer de novo</button>
        <label className="id-aceite"><input type="checkbox" checked={aceite} onChange={e => setAceite(e.target.checked)} data-testid="identidade-aceite" /><span>Autorizo o ELO a comparar meu rosto com o documento, só para conferir minha identidade. As fotos são apagadas depois da decisão.</span></label></>)}
  </Passos>;
}
