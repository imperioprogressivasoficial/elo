import { useCallback, useEffect, useRef, useState } from 'react';
import { BadgeCheck, Building2, Check, ChevronRight, Clock3, Copy, KeyRound, Landmark, Mail, Phone, Share2, TriangleAlert, UserRound } from 'lucide-react';
import { Field } from '@/components/elo-ui';
import { Folha } from '@/folha';
import { Passos } from '@/identidade';
import { money, monthLabel } from '@/painel-ui';
import { tocar } from '@/som';
import '@/esquecido.css';
import '@/receber.css';

/** Pedido ao servidor: o motorista usa a chave dele, a escola e a empresa usam o login do painel. */
export type Pede = <T>(path: string, init?: RequestInit) => Promise<T>;
type Endereco = { cep: string; rua: string; numero: string; complemento: string; bairro: string; cidade: string; uf: string };
type PixTipo = 'doc' | 'celular' | 'email' | 'aleatoria';
export type ContaReceber = { status: 'nova' | 'analise' | 'aprovado' | 'recusado'; sugestao?: string; motivo?: string | null; tipo?: 'pf' | 'pj'; doc?: string; nome?: string; fantasia?: string | null; pixTipo?: PixTipo; pix?: string; endereco?: Endereco };
const VAZIO: Endereco = { cep: '', rua: '', numero: '', complemento: '', bairro: '', cidade: '', uf: '' };
const nums = (v: string) => v.replace(/\D/g, '');
const cpf = (v: string) => nums(v).slice(0, 11).replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d{1,2})$/, '$1-$2');
const cnpj = (v: string) => { const s = v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 14); return [s.slice(0, 2), s.slice(2, 5), s.slice(5, 8)].filter(Boolean).join('.') + (s.length > 8 ? `/${s.slice(8, 12)}` : '') + (s.length > 12 ? `-${s.slice(12)}` : ''); };
const cepBonito = (v: string) => nums(v).slice(0, 8).replace(/(\d{5})(\d)/, '$1-$2');
const fone = (v: string) => { const d = nums(v).replace(/^55(?=\d{11})/, '').slice(0, 11); return d.length > 6 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : d.length > 2 ? `(${d.slice(0, 2)}) ${d.slice(2)}` : d; };
export const PIX_NOME: Record<PixTipo, string> = { doc: 'CPF ou CNPJ', celular: 'Celular', email: 'E-mail', aleatoria: 'Chave aleatória' };

export function useConta(pede: Pede, base: string, on = true) {
  const [c, setC] = useState<ContaReceber | null>(null), ref = useRef(pede); ref.current = pede;
  const load = useCallback(() => ref.current<ContaReceber>(`${base}/conta-receber`).then(setC).catch(() => undefined), [base]);
  useEffect(() => { if (on) void load(); }, [load, on]);
  return { c, setC, load };
}

const SIT = { nova: 'Falta cadastrar', analise: 'Em conferência', aprovado: 'Conferida', recusado: 'Corrija os dados' };
/** Cartão da conta: quem recebe, em qual chave e se já foi conferida. */
export function CartaoConta({ c, onAbre }: { c: ContaReceber | null; onAbre: () => void }) {
  if (!c) return <div className="skeleton h-[104px] rounded-[23.5px]" />;
  const nova = c.status === 'nova';
  return <button type="button" className={`rc-c ${c.status}`} onClick={onAbre} data-testid="conta-receber" data-status={c.status}>
    <i>{c.tipo === 'pj' ? <Building2 size={22} /> : <Landmark size={22} />}</i>
    <span className="min-w-0 flex-1"><b className="truncate">{nova ? 'Cadastre onde você recebe' : c.fantasia || c.nome}</b><small className={nova ? '!whitespace-normal' : 'truncate'}>{nova ? 'CPF ou CNPJ, endereço e chave Pix' : c.status === 'recusado' ? c.motivo : `Pix ${c.pix}`}</small>
      <em>{c.status === 'aprovado' ? <BadgeCheck size={15} /> : c.status === 'analise' ? <Clock3 size={15} /> : <TriangleAlert size={15} />}{nova ? 'Só antes do primeiro Pix' : c.status === 'analise' ? 'Em conferência, até 2 dias' : SIT[c.status]}</em></span>
    <ChevronRight size={21} className="shrink-0 opacity-45" /></button>;
}

/** Cadastro em três passos. O CNPJ e o CEP preenchem o que é público. */
export function CadastroReceber({ pede, base, c, onClose, onFeito }: { pede: Pede; base: string; c: ContaReceber; onClose: () => void; onFeito: (c: ContaReceber) => void }) {
  const tem = c.status !== 'nova';
  const [passo, setPasso] = useState(0), [tipo, setTipo] = useState<'pf' | 'pj' | null>(c.tipo ?? null), [doc, setDoc] = useState(''), [nome, setNome] = useState(c.nome ?? ''), [fantasia, setFantasia] = useState(c.fantasia ?? '');
  const [end, setEnd] = useState<Endereco>(c.endereco ? { ...c.endereco, cep: cepBonito(c.endereco.cep) } : VAZIO), [pixTipo, setPixTipo] = useState<PixTipo>(c.pixTipo ?? 'doc'), [pix, setPix] = useState(''), [aceite, setAceite] = useState(false);
  const [erro, setErro] = useState(''), [busy, setBusy] = useState(false), [achou, setAchou] = useState<{ ativa: boolean; situacao: string } | null>(null), [lendo, setLendo] = useState(false), num = useRef<HTMLInputElement>(null);
  const pj = tipo === 'pj', cheio = pj ? cnpj(doc).length === 18 : cpf(doc).length === 14, mesmoTipo = tem && c.tipo === tipo;
  // O CNPJ completo traz o nome e o endereço do cadastro público.
  useEffect(() => {
    if (!pj || !cheio) { setAchou(null); return; } let vale = true; setLendo(true); setErro('');
    pede<{ nome: string; fantasia: string | null; ativa: boolean; situacao: string; endereco: Endereco }>(`${base}/consulta?cnpj=${encodeURIComponent(doc)}`).then(r => { if (!vale) return; setNome(r.nome); setFantasia(r.fantasia ?? ''); setEnd({ ...VAZIO, ...r.endereco, cep: cepBonito(r.endereco.cep) }); setAchou(r); if (!r.ativa) setErro(`Este CNPJ está com a situação ${r.situacao.toLowerCase()} na Receita. Para receber, ele precisa estar ativo.`); })
      .catch(e => { if (vale) { if ((e as { status?: number }).status !== 503) setErro((e as Error).message); } }).finally(() => { if (vale) setLendo(false); });
    return () => { vale = false; };
  }, [doc, pj, cheio]); // eslint-disable-line react-hooks/exhaustive-deps
  const cep = (v: string) => {
    const novo = cepBonito(v); setEnd(e => ({ ...e, cep: novo })); if (nums(novo).length !== 8 || nums(novo) === nums(end.cep)) return; setLendo(true); setErro('');
    pede<Endereco>(`${base}/consulta?cep=${nums(novo)}`).then(r => { setEnd(e => ({ ...e, rua: r.rua || e.rua, bairro: r.bairro || e.bairro, cidade: r.cidade, uf: r.uf })); num.current?.focus(); }).catch(e => { if ((e as { status?: number }).status === 404) setErro((e as Error).message); }).finally(() => setLendo(false));
  };
  const campo = (k: keyof Endereco, label: string, p: Omit<React.ComponentProps<typeof Field>, 'label'> = {}) => <Field label={label} value={end[k]} onChange={e => setEnd({ ...end, [k]: e.target.value })} data-testid={`rc-${k}`} {...p} />;
  const ok = [!!tipo && (cheio || (mesmoTipo && !doc)) && nome.trim().length > 2 && !lendo && achou?.ativa !== false, nums(end.cep).length === 8 && !!end.rua && !!end.numero && !!end.bairro && !!end.cidade && end.uf.length === 2, aceite && (pixTipo === 'doc' || pix.trim().length > 4 || (tem && c.pixTipo === pixTipo))][passo];
  const segue = async () => {
    if (passo < 2) { setErro(''); setPasso(passo + 1); return; } setBusy(true); setErro('');
    try { const r = await pede<ContaReceber>(`${base}/conta-receber`, { method: 'PUT', body: JSON.stringify({ tipo, doc, nome, fantasia, endereco: end, pixTipo, pix, aceite }) }); tocar('sucesso'); onFeito(r); }
    catch (x) { setErro((x as Error).message); setBusy(false); const f = (x as { campo?: string }).campo; if (f === 'doc' || f === 'nome') setPasso(0); else if (f === 'cep' || f === 'rua') setPasso(1); }
  };
  const lado = (t: 'pf' | 'pj', Icone: typeof UserRound, a: string, b: string) => <button type="button" role="radio" aria-checked={tipo === t} className="rc-t" onClick={() => { tocar('toque'); if (tipo !== t) { setTipo(t); setDoc(''); setNome(t === c.tipo ? c.nome ?? '' : t === 'pf' ? c.sugestao ?? '' : ''); setAchou(null); setErro(''); } }} data-testid={`rc-${t}`}><Icone size={24} strokeWidth={1.9} /><span><b>{a}</b><small>{b}</small></span></button>;
  const CHAVES: [PixTipo, typeof KeyRound, string][] = [['doc', tipo === 'pj' ? Building2 : UserRound, tipo === 'pj' ? 'CNPJ' : 'CPF'], ['celular', Phone, 'Celular'], ['email', Mail, 'E-mail'], ['aleatoria', KeyRound, 'Aleatória']];
  return <Passos rotulo="Conta para receber" passo={passo} total={3} onVoltar={() => { setErro(''); if (passo) setPasso(passo - 1); else onClose(); }} erro={erro} test="receber-cadastro" botao={<button className="fol-b" disabled={!ok || busy} onClick={() => void segue()} data-testid="rc-segue">{busy ? 'Enviando…' : passo < 2 ? 'Continuar' : <><Check size={19} strokeWidth={3} />Enviar para conferência</>}</button>}>
    {passo === 0 && <><h2>Quem recebe</h2><p>A conta do banco precisa estar neste mesmo nome.</p>
      <div className="rc-ts" role="radiogroup" aria-label="Quem recebe">{lado('pf', UserRound, 'Eu, com CPF', 'Pessoa física')}{lado('pj', Building2, 'Minha empresa', 'MEI ou CNPJ')}</div>
      {tipo && <><Field label={pj ? 'CNPJ' : 'CPF'} value={doc} onChange={e => setDoc(pj ? cnpj(e.target.value) : cpf(e.target.value))} inputMode={pj ? 'text' : 'numeric'} placeholder={mesmoTipo ? c.doc : pj ? '00.000.000/0000-00' : '000.000.000-00'} autoComplete="off" data-testid="rc-doc" />
        {pj && lendo && <p className="rc-a">Consultando o cadastro público…</p>}{achou?.ativa && <p className="rc-a ok" data-testid="rc-achou"><BadgeCheck size={17} />Empresa ativa na Receita</p>}
        {(!pj || cheio || mesmoTipo) && !lendo && <><Field label={pj ? 'Nome da empresa (razão social)' : 'Nome completo'} value={nome} onChange={e => setNome(e.target.value)} disabled={!!achou} maxLength={160} autoComplete={pj ? 'organization' : 'name'} data-testid="rc-nome" />{pj && <Field label="Nome conhecido (opcional)" value={fantasia} onChange={e => setFantasia(e.target.value)} maxLength={120} data-testid="rc-fantasia" />}</>}</>}</>}
    {passo === 1 && <><h2>{pj ? 'Endereço da empresa' : 'Seu endereço'}</h2><p>Digite o CEP e a rua aparece.</p>
      <Field label="CEP" value={end.cep} onChange={e => cep(e.target.value)} inputMode="numeric" placeholder="00000-000" autoComplete="postal-code" data-testid="rc-cep" />
      {campo('rua', 'Rua', { autoComplete: 'address-line1', maxLength: 120 })}<div className="grid grid-cols-[1fr_1.6fr] gap-2.5"><Field label="Número" ref={num} value={end.numero} onChange={e => setEnd({ ...end, numero: e.target.value })} maxLength={20} data-testid="rc-numero" />{campo('complemento', 'Complemento', { maxLength: 60, placeholder: 'Opcional' })}</div>
      {campo('bairro', 'Bairro', { maxLength: 80 })}<div className="grid grid-cols-[1fr_84px] gap-2.5">{campo('cidade', 'Cidade', { maxLength: 80 })}{campo('uf', 'UF', { maxLength: 2, autoCapitalize: 'characters' })}</div></>}
    {passo === 2 && <><h2>Sua chave Pix</h2><p>É para ela que o ELO manda os seus ganhos.</p>
      <div className="rc-ks" role="radiogroup" aria-label="Tipo de chave">{CHAVES.map(([k, I, t]) => <button key={k} type="button" role="radio" aria-checked={pixTipo === k} onClick={() => { tocar('toque'); setPixTipo(k); setPix(''); setErro(''); }} data-testid={`rc-pix-${k}`}><I size={20} strokeWidth={1.9} />{t}</button>)}</div>
      {pixTipo === 'doc' ? <p className="rc-chave"><small>Chave</small><b>{doc || c.doc}</b></p> : <Field label={PIX_NOME[pixTipo]} value={pix} onChange={e => setPix(pixTipo === 'celular' ? fone(e.target.value) : e.target.value.trim())} type={pixTipo === 'email' ? 'email' : 'text'} inputMode={pixTipo === 'celular' ? 'tel' : pixTipo === 'email' ? 'email' : 'text'} placeholder={tem && c.pixTipo === pixTipo ? c.pix : pixTipo === 'aleatoria' ? 'Cole a chave aqui' : ''} autoComplete="off" autoCapitalize="none" data-testid="rc-pix" />}
      <dl className="rc-r"><div><dt>Quem recebe</dt><dd>{fantasia || nome}</dd></div><div><dt>{pj ? 'CNPJ' : 'CPF'}</dt><dd>{doc || c.doc}</dd></div><div><dt>Endereço</dt><dd>{end.rua}, {end.numero}, {end.cidade}/{end.uf.toUpperCase()}</dd></div></dl>
      <label className="id-aceite"><input type="checkbox" checked={aceite} onChange={e => setAceite(e.target.checked)} data-testid="rc-aceite" /><span>Os dados são verdadeiros e a chave Pix está no nome de quem recebe.</span></label></>}
  </Passos>;
}

export type Pago = { em: string; pixId: string | null; para: string | null; chave: string | null };
const QUANDO = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'America/Bahia' });
/** Comprovante do Pix de um mês, para guardar ou mandar. */
export function Comprovante({ mes, cents, pago, onClose }: { mes: string; cents: number; pago: Pago; onClose: () => void }) {
  const [ok, setOk] = useState(''), linhas = ([['Referente a', `Ganhos de ${monthLabel(mes)}`], ['Enviado em', QUANDO.format(new Date(pago.em))], ['Para', pago.para], ['Chave Pix', pago.chave], ['Pago por', 'ELO Criança']] as [string, string | null][]).filter((l): l is [string, string] => !!l[1]);
  const texto = [`Comprovante ELO: ${money(cents)}`, ...linhas.map(([a, b]) => `${a}: ${b}`), pago.pixId && `Código da transação: ${pago.pixId}`].filter(Boolean).join('\n');
  const manda = async () => { try { if (navigator.share) await navigator.share({ title: 'Comprovante ELO', text: texto }); else { await navigator.clipboard.writeText(texto); setOk('Comprovante copiado'); } } catch { /* fechou sem mandar */ } };
  return <Folha titulo="Comprovante" onClose={onClose} test="comprovante"><div className="rc-p"><span className="rc-ok"><Check size={26} strokeWidth={3} /></span><small>Pix enviado</small><strong data-testid="comprovante-valor">{money(cents)}</strong></div>
    <dl className="rc-r">{linhas.map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}</dl>
    {pago.pixId && <button type="button" className="rc-id" onClick={() => void navigator.clipboard?.writeText(pago.pixId!).then(() => setOk('Código copiado'))}><span><small>Código da transação</small><b>{pago.pixId}</b></span><Copy size={18} /></button>}
    {ok && <p className="rc-a ok" role="status">{ok}</p>}<button type="button" className="fol-b mt-4" onClick={() => void manda()} data-testid="comprovante-manda"><Share2 size={18} />Enviar comprovante</button></Folha>;
}
