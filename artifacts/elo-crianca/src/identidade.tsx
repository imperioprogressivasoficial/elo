import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, BadgeCheck, Camera, Check, Clock3, RotateCcw, TriangleAlert } from 'lucide-react';
import { Obj, type Objeto } from '@/objetos';
import { tocar } from '@/som';
import { api } from '@/trajeto';
import '@/esquecido.css';
import '@/identidade.css';

type Estado = { status: 'nova' | 'analise' | 'aprovado' | 'recusado'; desde: string | null; motivo: string | null; enviadoEm: string | null; nome: string };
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

/** Verificação de identidade do motorista (base /driver/CÓDIGO) ou do responsável (base vazia). */
export function Identidade({ base, motorista, onMudou }: { base: string; motorista: boolean; onMudou?: () => void }) {
  const [e, setE] = useState<Estado | null>(null), [erro, setErro] = useState(''), [fazendo, setFazendo] = useState(false);
  const carrega = useCallback(() => api<Estado>(`${base}/identidade`).then(setE).catch(x => setErro((x as Error).message)), [base]);
  useEffect(() => { void carrega(); }, [carrega]);
  if (!e) return erro ? <p className="es-e" role="alert">{erro}</p> : <div className="skeleton h-72 rounded-[28px]" />;
  const linha = (nome: Objeto, t: string, s: string) => <li><span><Obj nome={nome} /></span><div><b>{t}</b><p>{s}</p></div></li>;
  const topo = e.status === 'aprovado' ? { Icon: BadgeCheck, t: 'Identidade verificada', s: `Conferida em ${DIA.format(new Date(e.desde!))}.` } : e.status === 'analise' ? { Icon: Clock3, t: 'Em análise', s: 'Recebemos suas fotos. Uma pessoa do ELO vai conferir e o resultado aparece aqui.' }
    : e.status === 'recusado' ? { Icon: TriangleAlert, t: 'Envie de novo', s: e.motivo ?? '' } : { Icon: BadgeCheck, t: 'Verifique sua identidade', s: motorista ? 'Os pais confiam mais quando sabem que você é você.' : 'O motorista e a escola sabem com quem estão falando.' };
  return <div className="id" data-testid="identidade" data-status={e.status}>
    <section className={`id-topo ${e.status}`}><topo.Icon size={46} strokeWidth={1.9} aria-hidden="true" /><h1>{topo.t}</h1><p>{topo.s}</p></section>
    <ul className="id-lista">{linha('documentos', 'O que conferimos', 'Seu documento com foto e uma selfie. Uma pessoa do ELO compara os dois.')}
      {linha(motorista ? 'mapa' : 'embarque', motorista ? 'O que os pais veem' : 'O que o motorista vê', motorista ? 'Só o selo ao lado do seu nome, no mapa e no crachá. Nunca o documento.' : 'Só o selo ao lado do nome da criança. Nunca o documento.')}
      {linha('seguranca', 'O que acontece com as fotos', 'Só quem confere abre. Depois da decisão, elas são apagadas.')}</ul>
    {(e.status === 'nova' || e.status === 'recusado') && <button className="fol-b" onClick={() => setFazendo(true)} data-testid="identidade-comecar">{e.status === 'recusado' ? 'Enviar de novo' : 'Verificar agora'}</button>}
    {e.status === 'aprovado' && <p className="id-nota">Se você mudar o nome{motorista ? ' ou a foto' : ''}, o selo sai e é preciso conferir de novo.</p>}
    {fazendo && <Envio base={base} nome={e.nome} onClose={() => setFazendo(false)} onFeito={() => { setFazendo(false); window.scrollTo(0, 0); void carrega(); onMudou?.(); }} />}
  </div>;
}

type Foto = { ver: string; path?: string; erro?: boolean };
type Qual = 'frente' | 'verso' | 'selfie';
function Envio({ base, nome: nomeConta, onClose, onFeito }: { base: string; nome: string; onClose: () => void; onFeito: () => void }) {
  const [passo, setPasso] = useState(0), [nome, setNome] = useState(nomeConta.trim().includes(' ') ? nomeConta : ''), [doc, setDoc] = useState('CNH'), [aceite, setAceite] = useState(false);
  const [f, setF] = useState<Partial<Record<Qual, Foto>>>({}), [erro, setErro] = useState(''), [busy, setBusy] = useState(false), alvo = useRef<Qual>('frente'), arq = useRef<HTMLInputElement>(null), caixa = useRef<HTMLDivElement>(null), urls = useRef<string[]>([]);
  useEffect(() => { const old = document.body.style.overflow; document.body.style.overflow = 'hidden'; caixa.current?.focus({ preventScroll: true }); const t = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; addEventListener('keydown', t); return () => { document.body.style.overflow = old; removeEventListener('keydown', t); urls.current.forEach(u => URL.revokeObjectURL(u)); }; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const pede = (q: Qual) => { alvo.current = q; const a = arq.current!; a.setAttribute('capture', q === 'selfie' ? 'user' : 'environment'); a.value = ''; a.click(); };
  const chega = async (file?: File) => {
    if (!file) return; const q = alvo.current, por = (x: Foto) => setF(v => ({ ...v, [q]: x })); setErro('');
    let ver = ''; try { const blob = await menor(file); ver = URL.createObjectURL(blob); urls.current.push(ver); por({ ver });
      const { uploadURL, objectPath } = await api<{ uploadURL: string; objectPath: string }>(`${base}/identidade/foto`, { method: 'POST', body: '{}' });
      if (!(await fetch(uploadURL, { method: 'PUT', body: blob, headers: { 'Content-Type': 'image/jpeg' } })).ok) throw new Error('A foto não chegou. Tire de novo.');
      por({ ver, path: objectPath });
    } catch (x) { if (ver) por({ ver, erro: true }); setErro((x as Error).message || 'Não deu para abrir essa foto. Tire outra.'); }
  };
  const quadro = (q: Qual, t: string, s: string) => { const x = f[q]; return <button type="button" className={`id-foto ${q} ${x ? 'tem' : ''}`} onClick={() => pede(q)} data-testid={`identidade-${q}`} data-ok={!!x?.path}>{x ? <><img src={x.ver} alt={t} /><em>{x.path ? <><RotateCcw size={16} />Tirar outra</> : x.erro ? <><RotateCcw size={16} />Tentar de novo</> : 'Enviando…'}</em></> : <><Camera size={34} strokeWidth={1.8} /><b>{t}</b><small>{s}</small></>}</button>; };
  const passos = [
    { t: 'Seu documento', s: 'O nome precisa estar igual ao do documento.', ok: nome.trim().split(/\s+/).length > 1, c: <><label className="id-campo"><span>Nome completo</span><input className="es-txt" value={nome} onChange={e => setNome(e.target.value)} autoComplete="name" maxLength={120} data-testid="identidade-nome" /></label><div className="es-op" role="radiogroup" aria-label="Documento">{DOCS.map(d => <button key={d} type="button" role="radio" aria-checked={doc === d} aria-pressed={doc === d} onClick={() => setDoc(d)} data-testid={`identidade-doc-${d}`}>{d}</button>)}</div></> },
    { t: 'Foto do documento', s: 'Em lugar claro, sem reflexo e com tudo legível.', ok: !!f.frente?.path && (!f.verso || !!f.verso.path), c: <>{quadro('frente', 'Frente', 'Lado com a sua foto')}{doc !== 'Passaporte' && quadro('verso', 'Verso', 'Se o documento for aberto, uma foto basta')}</> },
    { t: 'Agora uma selfie', s: 'Rosto inteiro, sem boné e sem óculos escuros.', ok: !!f.selfie?.path && aceite, c: <>{quadro('selfie', 'Tirar selfie', 'Só do rosto')}<label className="id-aceite"><input type="checkbox" checked={aceite} onChange={e => setAceite(e.target.checked)} data-testid="identidade-aceite" /><span>Autorizo o ELO a usar estas fotos só para conferir minha identidade. Elas são apagadas depois da decisão.</span></label></> },
  ], p = passos[passo];
  const segue = async () => {
    if (passo < 2) { setErro(''); setPasso(passo + 1); return; } setBusy(true); setErro('');
    try { await api(`${base}/identidade`, { method: 'POST', body: JSON.stringify({ nome, documento: doc, frente: f.frente?.path, verso: f.verso?.path, selfie: f.selfie?.path, aceite }) }); tocar('sucesso'); onFeito(); }
    catch (x) { setErro((x as Error).message); setBusy(false); }
  };
  return <div className="es" role="dialog" aria-modal="true" aria-label="Verificar identidade" tabIndex={-1} ref={caixa} data-testid="identidade-envio">
    <input ref={arq} type="file" accept="image/*" className="hidden" onChange={e => void chega(e.target.files?.[0])} data-testid="identidade-arquivo" />
    <div className="es-t"><button type="button" onClick={() => (passo ? setPasso(passo - 1) : onClose())} aria-label="Voltar" className="topo-bt"><ArrowLeft size={22} /></button><span className="es-p" aria-label={`Passo ${passo + 1} de 3`}>{passos.map((x, i) => <i key={x.t} className={i <= passo ? 'on' : ''} />)}</span></div>
    <div className="es-c" key={passo}><h2>{p.t}</h2><p>{p.s}</p>{p.c}</div>
    <div className="es-r">{erro && <p className="es-e" role="alert">{erro}</p>}<button className="fol-b" disabled={!p.ok || busy} onClick={() => void segue()} data-testid="identidade-segue">{busy ? 'Enviando…' : passo < 2 ? 'Continuar' : <><Check size={19} strokeWidth={3} />Enviar para análise</>}</button></div>
  </div>;
}
