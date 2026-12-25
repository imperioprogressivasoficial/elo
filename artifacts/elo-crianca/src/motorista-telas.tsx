import { useState } from 'react';
import { Link } from 'wouter';
import { BadgeCheck, Camera, Check, ChevronRight, Copy, FileText, Gift, IdCard, KeyRound, LogOut, Phone, Search, ShieldCheck, Star, TriangleAlert, UserRound } from 'lucide-react';
import { EloSymbol } from '@/components/brand';
import { Field } from '@/components/elo-ui';
import type { DriverInfo, DriverKid } from '@/driver';
import { enviaFoto, Helpers, KitSheet, proximoBrinde, type Equipe } from '@/equipe';
import { absentText } from '@/faltas';
import { telHref } from '@/ficha';
import { Folha } from '@/folha';
import type { Trajeto } from '@/trajetos';
import { AcessoForm } from '@/motorista-entrar';
import { Obj, type Objeto } from '@/objetos';
import { SeloConta } from '@/selo';
import { EscolheVeiculo, fala, type Veiculo } from '@/veiculo';
import { tocar } from '@/som';
import { api, Face, photoSrc } from '@/trajeto';
import { ThemeSwitch } from '@/tema';

export const Titulo = ({ t, s, children }: { t: string; s?: string; children?: React.ReactNode }) => <div className="dv-tit"><div className="min-w-0"><h1>{t}</h1>{s && <p>{s}</p>}</div>{children}</div>;

/** Peça do Início e da Conta: objeto de verdade em um cartão. */
export function Peca({ nome, label, sub, href, onClick, test, conta }: { nome: Objeto; label: string; sub?: string; href?: string; onClick?: () => void; test: string; conta?: number }) {
  const dentro = <><span className="dv-peca-i"><Obj nome={nome} /></span><span className="min-w-0"><b>{label}</b>{sub && <small>{sub}</small>}</span>{!!conta && <em>{conta}</em>}</>;
  return href ? <Link href={href} className="dv-peca" data-testid={test}>{dentro}</Link> : <button type="button" className="dv-peca" onClick={onClick} data-testid={test}>{dentro}</button>;
}

/** Código que liga a criança a este transporte, com envio pronto para o WhatsApp. */
/** Tela só do código: abre no presente, no alto do app. */
export const ConvidarTela = ({ code }: { code: string }) => <div className="dv-col dv-convida" data-testid="convidar"><img src="/objetos/indique.webp" alt="" /><h1>Convide as famílias</h1><p>Mande este código. A criança aparece no seu app assim que a família conectar.</p><CodigoDosPais code={code} /></div>;

function CodigoDosPais({ code }: { code: string }) {
  const [ok, setOk] = useState(false);
  return <div className="dv-codigo"><div className="flex items-end justify-between gap-3"><div className="min-w-0"><small>Código para os pais</small><p className="font-data">{code}</p></div>
    <button onClick={async () => { try { await navigator.clipboard.writeText(code); setOk(true); setTimeout(() => setOk(false), 1600); } catch { window.prompt('Código:', code); } }} className="pil shrink-0" data-testid="copiar-codigo">{ok ? <Check size={17} /> : <Copy size={17} />}{ok ? 'Copiado' : 'Copiar'}</button></div>
    <a className="fol-b mt-4" href={`https://wa.me/?text=${encodeURIComponent(`Olá! No app ELO Criança, conecte seu filho ao meu transporte com o código ${code}. Você recebe um aviso quando ele embarca e quando desce.`)}`} target="_blank" rel="noreferrer">Enviar no WhatsApp</a></div>;
}

type Estado = 'todos' | 'aguardando' | 'bordo' | 'desceu' | 'falta' | 'outro';
/** Aba Alunos: quem está a bordo, quem falta e o que fazer com cada um. */
export function AlunosTela({ code, trajetos, atual, kids, out, onFicha, onManual }: { code: string; trajetos: Trajeto[]; atual: Trajeto | null; kids: DriverKid[]; out: DriverKid[]; onFicha: (k: DriverKid) => void; onManual: (k: DriverKid) => Promise<void> }) {
  const [filtro, setFiltro] = useState<Estado>('todos'), [busca, setBusca] = useState(''), [indo, setIndo] = useState(0);
  const de = (k: DriverKid): Estado => (k.last?.type === 'board' ? 'bordo' : k.fora ? 'outro' : out.includes(k) ? 'falta' : k.last ? 'desceu' : 'aguardando');
  const n = (e: Estado) => kids.filter(k => de(k) === e).length, vao = kids.filter(k => !k.fora && !out.includes(k)).length, bordo = n('bordo');
  const limpa = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const ordem: Estado[] = ['aguardando', 'bordo', 'desceu', 'falta', 'outro'], vistos = kids.filter(k => (filtro === 'todos' || de(k) === filtro) && limpa(k.name).includes(limpa(busca))).sort((a, b) => ordem.indexOf(de(a)) - ordem.indexOf(de(b)));
  const outros = (k: DriverKid) => trajetos.filter(t => t.kids.includes(k.id) && t.id !== atual?.id).map(t => t.hora), vai = (k: DriverKid) => { const h = outros(k); return h.length ? `Vai ${h.length === 1 ? 'no trajeto' : 'nos trajetos'} das ${h.join(' e ')}` : 'Ainda sem trajeto'; };
  if (!kids.length) return <div className="dv-col"><Titulo t="Alunos" /><div className="dv-vazio"><img src="/home/mochila.webp" alt="" /><h2>Sua turma começa aqui</h2><p>Cada criança conectada entra nesta lista com foto, ficha e telefone.</p><Link href={`/motorista/${code}/convidar`} className="fol-b"><Gift size={18} />Convidar famílias</Link></div></div>;
  const opcoes: [Estado, string][] = [['todos', 'Todos'], ['aguardando', 'Aguardando'], ['bordo', 'A bordo'], ['desceu', 'Desceram'], ['falta', 'Não vão'], ['outro', 'Outro trajeto']];
  return <div className="dv-col larga" data-testid="alunos"><Titulo t="Alunos" s={`${kids.length} ${kids.length === 1 ? 'criança' : 'crianças'} no seu transporte`} />
    <section className="dv-turma"><Anel parte={bordo} de={vao} /><div className="min-w-0"><b>{bordo === 0 ? 'Ninguém a bordo' : bordo === vao ? 'Todos a bordo' : `${bordo} de ${vao} a bordo`}</b><p>{out.length ? `${out.length} ${out.length === 1 ? 'não vai' : 'não vão'} neste trajeto` : n('aguardando') ? `${n('aguardando')} aguardando embarque` : 'Nenhuma falta avisada'}</p></div></section>
    <div className="dv-filtros" role="group" aria-label="Mostrar">{opcoes.filter(([id]) => id === 'todos' || n(id)).map(([id, l]) => <button key={id} aria-pressed={filtro === id} onClick={() => setFiltro(id)} data-testid={`filtro-${id}`}>{l}<span>{id === 'todos' ? kids.length : n(id)}</span></button>)}</div>
    {kids.length > 6 && <label className="dv-busca"><Search size={19} /><input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Procurar pelo nome" aria-label="Procurar pelo nome" data-testid="busca-aluno" /></label>}
    <div className="dv-lista">{vistos.map(k => { const e = de(k), falta = e === 'falta'; return <article key={k.id} className={`dv-aluno ${e} ${falta ? 'falta-row' : ''}`} data-testid={`row-driver-kid-${k.id}`}>
      <button type="button" className="dv-aluno-t" onClick={() => onFicha(k)} aria-label={`Ficha de ${k.name}`} data-testid={`button-ficha-${k.id}`}><span className="dv-face"><Face kid={k} size={44} /></span><span className="min-w-0 flex-1"><b>{k.name}</b>
        {falta ? <small className="falta-tag" data-testid={`falta-kid-${k.id}`}>{absentText(k.absent!)}{k.absent?.note ? ` · ${k.absent.note}` : ''}</small> : <small className={`sit ${e}`}>{e === 'bordo' ? `A bordo desde ${k.last?.time}` : e === 'desceu' ? `Desceu às ${k.last?.time}` : e === 'outro' ? vai(k) : 'Aguardando embarque'}</small>}
        {k.ficha?.allergies && <small className="alergia" data-testid={`allergy-${k.id}`}><TriangleAlert size={14} />Alergia: {k.ficha.allergies}</small>}
        {!falta && k.absent?.period === 'volta' && e !== 'bordo' && <small className="falta-next">Na volta não vai</small>}{k.absentTomorrow && <small className="falta-next">Amanhã não vai{k.absentTomorrow === 'ida' ? ' na ida' : k.absentTomorrow === 'volta' ? ' na volta' : ''}</small>}</span><ChevronRight size={20} className="shrink-0 opacity-45" /></button>
      <div className="dv-aluno-a"><button className={`pri ${e === 'bordo' ? 'desce' : ''}`} disabled={indo === k.id} onClick={async () => { setIndo(k.id); await onManual(k); setIndo(0); }} data-testid={`button-manual-${k.id}`}>{e === 'bordo' ? 'Desceu' : 'Embarcou'}</button>
        {k.ficha?.phone && <a href={telHref(k.ficha.phone)} aria-label={`Ligar para o responsável de ${k.name}`} data-testid={`call-${k.id}`}><Phone size={18} />Ligar</a>}
        {!!k.documents?.length && <button onClick={() => onFicha(k)} aria-label={`Documentos de ${k.name}`} data-testid={`button-docs-${k.id}`}><FileText size={18} />Documentos</button>}</div></article>; })}</div>
    {!vistos.length && <p className="dv-nota py-8 text-center">Ninguém por aqui agora.</p>}
    <p className="dv-nota">Embarcou e Desceu servem para quando a pulseira não está à mão. Os pais recebem o aviso do mesmo jeito.</p>
    </div>;
}
/** Anel com quantos já estão a bordo. */
export function Anel({ parte, de, size = 58 }: { parte: number; de: number; size?: number }) {
  const r = 32, c = 2 * Math.PI * r, f = de ? Math.min(1, parte / de) : 0;
  return <span className="dv-anel" style={{ width: size, height: size }}><svg viewBox="0 0 76 76" aria-hidden="true"><circle cx="38" cy="38" r={r} /><circle className="f" cx="38" cy="38" r={r} strokeDasharray={`${c * f} ${c}`} opacity={f ? 1 : 0} /></svg><b>{parte}<small>/{de}</small></b></span>;
}

const CHAMADAS: [string, string, string][] = [['190', 'Polícia', 'Assalto, ameaça ou briga'], ['192', 'SAMU', 'Criança passando mal ou acidente'], ['193', 'Bombeiros', 'Fogo, resgate ou alguém preso']];
/** Segurança: o que o app faz pela turma e os telefones de emergência. */
export function SegurancaTela({ base, tipo, kids, sharing, equipe, badge, onConferir, onFicha }: { base: string; tipo?: Veiculo; kids: DriverKid[]; sharing: boolean; equipe: Equipe; badge?: string; onConferir: () => void; onFicha: (k: DriverKid) => void }) {
  const alergia = kids.filter(k => k.ficha?.allergies), bordo = kids.filter(k => k.last?.type === 'board').length;
  const item = (nome: Objeto, t: string, s: string, p: { href?: string; onClick?: () => void; test: string }) => { const d = <><span className="dv-peca-i"><Obj nome={nome} /></span><span className="min-w-0 flex-1"><b>{t}</b><small>{s}</small></span><ChevronRight size={20} className="shrink-0 opacity-45" /></>; return p.href ? <Link href={p.href} className="dv-seg-i" data-testid={p.test}>{d}</Link> : <button className="dv-seg-i" onClick={p.onClick} data-testid={p.test}>{d}</button>; };
  return <div className="dv-col" data-testid="seguranca"><Titulo t="Segurança" s="Tudo para cuidar da turma em um lugar só." />
    <section className={`dv-vivo ${sharing ? 'on' : ''}`}><span className="dv-peca-i"><Obj nome="mapa" /></span><div><b>{sharing ? `Os pais estão vendo ${fala(tipo).o}` : `Os pais não estão vendo ${fala(tipo).o}`}</b><p>{sharing ? 'A posição vai para o mapa das famílias em tempo real.' : 'A posição só aparece no mapa das famílias depois que você inicia o trajeto.'}</p></div></section>
    <div className="dv-seg">{item('embarque', `Conferir ${fala(tipo).o}`, bordo ? `${bordo} ${bordo === 1 ? 'criança consta' : 'crianças constam'} a bordo` : 'Ninguém consta a bordo', { onClick: onConferir, test: 'seg-conferir' })}
      {item('documentos', 'Registrar ocorrência', 'Com foto, hora e local. Os pais recebem na hora', { href: `${base}/ocorrencias`, test: 'seg-ocorrencia' })}
      {item('pessoas', 'Quem usa este transporte', equipe.helpers.length ? `Você e ${equipe.helpers.length} ${equipe.helpers.length === 1 ? 'auxiliar' : 'auxiliares'}` : 'Só você tem acesso', { href: `${base}/conta`, test: 'seg-acesso' })}
      {badge && item('seguranca', 'Mostrar meu crachá', 'A escola e os pais conferem pela câmera', { href: `/cracha/${badge}`, test: 'seg-cracha' })}</div>
    <h2 className="dv-h">Alergias da turma</h2>
    {alergia.length ? <div className="dv-seg">{alergia.map(k => <button key={k.id} className="dv-seg-i" onClick={() => onFicha(k)}><Face kid={k} size={48} /><span className="min-w-0 flex-1"><b>{k.name}</b><small className="!text-[#b3261e] dark:!text-[#ffb4aa]">{k.ficha!.allergies}</small></span><ChevronRight size={20} className="shrink-0 opacity-45" /></button>)}</div> : <p className="dv-nota">Nenhuma alergia informada pelos pais.</p>}
    <h2 className="dv-h">Emergência</h2><div className="dv-tel">{CHAMADAS.map(([n, q, s]) => <a key={n} href={`tel:${n}`} data-testid={`tel-${n}`}><strong>{n}</strong><span><b>{q}</b><small>{s}</small></span><i><Phone size={20} /></i></a>)}</div></div>;
}

/** Conta do motorista: crachá, equipe, brindes, dados e login. */
export function ContaTela({ code, info, equipe, onChanged, onSair }: { code: string; info: DriverInfo; equipe: Equipe; onChanged: () => void; onSair: () => void }) {
  const [folha, setFolha] = useState<'dados' | 'acesso' | 'aux' | 'kit' | null>(null), [msg, setMsg] = useState(''), base = `/motorista/${code}`;
  const v = info.van, foto = photoSrc(v.driverPhotoUrl), brinde = proximoBrinde(equipe.kit), demo = !!info.isDemo;
  const manda = async (file?: File) => { if (!file) return; setMsg('Enviando a foto…'); try { await enviaFoto(code, file); setMsg(''); onChanged(); } catch (e) { setMsg((e as Error).message); } };
  return <div className="dv-col" data-testid="conta-motorista">
    <section className="cart"><EloSymbol className="cart-m" /><div className="flex items-center gap-4"><label className="dv-foto" aria-label="Trocar minha foto">{foto ? <img src={foto} alt="" /> : <span>{v.driverName.slice(0, 1)}</span>}<i><Camera size={16} /></i>{!demo && <input type="file" accept="image/*" className="sr-only" onChange={e => { void manda(e.target.files?.[0]); e.target.value = ''; }} data-testid="input-driver-photo" />}</label>
      <div className="min-w-0 flex-1"><h1 className="break-words text-[25px] font-bold leading-[1.08] tracking-[-.04em]">{v.driverName}</h1><p className="mt-1 text-[15px] text-white/85">{[info.model, info.plate].filter(Boolean).join(' · ') || 'Motorista cadastrado no ELO'}</p>{!demo && <Link href={`${base}/identidade`} className="mt-1.5 inline-flex" data-testid="conta-selo"><SeloConta claro ok={v.verified} /></Link>}</div></div>
      <div className="mt-5 flex items-center justify-between gap-3"><span className="min-w-0 text-[14.5px] text-white/85">Código <b className="font-data text-[17px] tracking-[.1em] text-white">{v.code}</b></span>{info.badge && <Link href={`/cracha/${info.badge}`} className="cart-b" data-testid="link-badge">Ver crachá</Link>}</div></section>
    {msg && <p className="dv-nota" role="status">{msg}</p>}
    <div className="dv-pecas"><Peca nome="pessoas" label="Auxiliares" sub={equipe.helpers.length ? equipe.helpers.map(h => h.name).join(', ') : 'Divida a leitura'} onClick={() => setFolha('aux')} test="button-helpers" />
      <Peca nome="chegou" label="Brindes" sub={brinde ? brinde.nome : 'Ganhe com famílias'} onClick={() => setFolha('kit')} test="button-kit" />
      <Peca nome="historico" label="Meus números" sub="Embarques e faltas" href={`${base}/numeros`} test="conta-numeros" /><Peca nome="seguranca" label="Segurança" sub="Alergias e emergência" href={`${base}/seguranca`} test="conta-seguranca" /></div>
    <div className="dv-menu">{!demo && <Link href={`${base}/nota`} className="lin" data-testid="conta-nota"><Star /><span>Minha nota<small>O que as famílias acham da viagem</small></span><ChevronRight size={20} className="ir" /></Link>}{!demo && <Link href={`${base}/identidade`} className="lin" data-testid="conta-identidade"><BadgeCheck /><span>{v.verified ? 'Conta verificada' : 'Verificar minha conta'}<small>{v.verified ? 'Rosto e veículo conferidos' : info.conta?.rosto ? 'Falta o veículo' : info.conta?.veiculo ? 'Falta o seu rosto' : 'Seu rosto e seu veículo'}</small></span><ChevronRight size={20} className="ir" /></Link>}<button className="lin" onClick={() => setFolha('dados')} data-testid="conta-dados"><UserRound /><span>Meus dados<small>{info.company ? 'Nome e veículo são da empresa' : 'Nome, veículo e placa'}</small></span><ChevronRight size={20} className="ir" /></button>
      <button className="lin" onClick={() => setFolha('acesso')} data-testid="conta-acesso"><KeyRound /><span className="min-w-0">E-mail e senha<small className="truncate">{info.loginEmail ?? 'Crie para entrar em qualquer celular'}</small></span><ChevronRight size={20} className="ir" /></button>
      {info.badge && <Link href={`/cracha/${info.badge}`} className="lin"><IdCard /><span>Crachá<small>Para imprimir ou mostrar na escola</small></span><ChevronRight size={20} className="ir" /></Link>}
      <Link href="/privacidade" className="lin"><ShieldCheck /><span>Privacidade<small>Como os dados das crianças são usados</small></span><ChevronRight size={20} className="ir" /></Link></div>
    <div className="flex flex-wrap items-center justify-between gap-3"><ThemeSwitch texto /><button className="pil" onClick={() => (info.loginEmail ? onSair() : setFolha('acesso'))} data-testid="motorista-sair"><LogOut size={18} />Sair da conta</button></div>
    {folha === 'aux' && <Helpers code={code} items={equipe.helpers} onChange={equipe.load} onClose={() => setFolha(null)} />}
    {folha === 'kit' && equipe.kit && <KitSheet code={code} kit={equipe.kit} demo={demo} onChange={equipe.load} onClose={() => setFolha(null)} />}
    {folha === 'acesso' && <Folha titulo={info.loginEmail ? 'E-mail e senha' : 'Crie seu acesso'} onClose={() => setFolha(null)} test="folha-acesso">{fechar => <><p className="dv-nota mb-4">{info.loginEmail ? 'Ao trocar a senha, os outros celulares saem da conta e o link antigo para de abrir.' : 'Com e-mail e senha você sai e volta quando quiser, em qualquer celular.'}</p><AcessoForm code={code} email={info.loginEmail ?? null} onFeito={() => { onChanged(); fechar(); }} /></>}</Folha>}
    {folha === 'dados' && <Dados code={code} info={info} onClose={() => setFolha(null)} onFeito={onChanged} />}
  </div>;
}
function Dados({ code, info, onClose, onFeito }: { code: string; info: DriverInfo; onClose: () => void; onFeito: () => void }) {
  const [f, setF] = useState({ driverName: info.van.driverName, model: info.model ?? '', plate: info.plate ?? '' }), [tipo, setTipo] = useState<Veiculo>(info.van.tipo ?? 'van'), [erro, setErro] = useState(''), [busy, setBusy] = useState(false), fixo = !!info.company || !!info.isDemo;
  const campo = (k: keyof typeof f, l: string, max: number) => <Field label={l} value={f[k]} maxLength={max} disabled={fixo} onChange={e => setF({ ...f, [k]: e.target.value })} data-testid={`dados-${k}`} />;
  return <Folha titulo="Meus dados" onClose={onClose} test="folha-dados">{fechar => <form className="space-y-4" onSubmit={async e => { e.preventDefault(); setBusy(true); setErro(''); try { await api(`/driver/${code}/dados`, { method: 'PUT', body: JSON.stringify({ ...f, tipo }) }); tocar('sucesso'); onFeito(); fechar(); } catch (x) { setErro((x as Error).message); setBusy(false); } }}>
    {campo('driverName', 'Seu nome', 80)}<EscolheVeiculo valor={tipo} onMuda={setTipo} disabled={fixo} />{campo('model', 'Modelo', 60)}{campo('plate', 'Placa', 10)}{!fixo && info.conta?.veiculo && <p className="dv-nota">Se você mudar o veículo, o selo sai até a nova conferência.</p>}{erro && <p className="text-[15px] font-semibold text-destructive" role="alert">{erro}</p>}
    {fixo ? <p className="dv-nota">Quem muda esses dados é a empresa, no painel dela.</p> : <button className="fol-b" disabled={busy} data-testid="dados-salvar">{busy ? 'Salvando…' : 'Salvar'}</button>}</form>}</Folha>;
}
