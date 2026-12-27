import { useEffect, useRef, useState } from 'react';
import { call, Empty, Head } from '@/painel-ui';
import { fmtPhone } from '@/ficha';
import { comparaRostos, type Comparacao } from '@/rosto';
import { fala, type Veiculo } from '@/veiculo';
import { Dados } from '@/gestao';
import '@/identidade-admin.css';

type Item = { id: number; quem: 'motorista' | 'responsavel'; conta: string; contato: string; veiculo: string; nome: string; documento: string; status: 'analise' | 'aprovado' | 'recusado'; motivo: string | null; enviadoEm: string; decididoEm: string | null; verso: boolean; perfil: boolean; vivo: { passos: string[]; sozinho: boolean } | null };
type Veic = { id: number; motorista: string; contato: string; tipo: Veiculo; placa: string; modelo: string; cor: string; ano: number; lugares: number; autorizacao: boolean; status: Item['status']; motivo: string | null; enviadoEm: string; decididoEm: string | null };
type Conta = { id: number; quem: string; conta: string; contato: string; pessoa: string; conferida: boolean; tipo: 'pf' | 'pj'; doc: string; nome: string; fantasia: string | null; endereco: string; pixTipo: string; pix: string; receita: { situacao: string; nome: string; socios: string[] } | null; bate: boolean; status: Item['status']; motivo: string | null; enviadoEm: string; decididoEm: string | null };
const MOTIVOS_C = ['O nome não é o do documento.', 'O CNPJ não está ativo na Receita.', 'O CNPJ não é da pessoa da conta.', 'A chave Pix não é da mesma pessoa.', 'O endereço está incompleto.'];
/** A pessoa ouviu "até 2 dias": mostra quanto falta, ou que passou. */
function Prazo({ em }: { em: string }) { const h = Math.ceil((Date.parse(em) + 48 * 3_600_000 - Date.now()) / 3_600_000); return <span className={`pg-sit ${h <= 0 ? 'al' : h <= 12 ? 'at' : 'ok'}`} data-testid="ida-prazo">{h <= 0 ? 'Passou de 2 dias' : h <= 24 ? `Faltam ${h} h` : 'No prazo'}</span>; }
const Topo = ({ t, em }: { t: string; em: string }) => <div className="flex items-start justify-between gap-3"><h2>{t}</h2><Prazo em={em} /></div>;
const MOVE: Record<string, string> = { esquerda: 'Virou à esquerda', direita: 'Virou à direita', perto: 'Aproximou' };
const quando = (iso: string) => new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'America/Bahia' }).format(new Date(iso));
const MOTIVOS_V = ['A placa não aparece na foto.', 'A placa da foto não é a do documento.', 'O documento não dá para ler.', 'O documento está vencido.', 'Falta a autorização de transporte escolar.'];
type FotoN = { id: number; nome: string; contato: string; veiculo: string; enviadoEm: string; atual: boolean };
const MOTIVOS_F = ['O rosto não aparece.', 'Não parece ser a mesma pessoa.', 'A foto está escura ou borrada.'];
const MOTIVOS = ['A foto do documento não dá para ler.', 'O rosto não aparece por inteiro na câmera.', 'O nome não é o do documento.', 'O documento está vencido.'];

/** Foto fechada: só abre com a chave do administrador, que vai no cabeçalho e nunca no endereço. */
function Foto({ id, qual, nome, headers, de = 'identidades', onImg }: { id: number; qual: string; nome: string; headers: Record<string, string>; de?: string; onImg?: (i: HTMLImageElement) => void }) {
  const [src, setSrc] = useState<string | null>(null), [erro, setErro] = useState(false), [grande, setGrande] = useState(false);
  useEffect(() => { let url = '', fim = false; fetch(`/api/admin/${de}/${id}/${qual}`, { headers }).then(r => { if (!r.ok) throw new Error(); return r.blob(); }).then(b => { url = URL.createObjectURL(b); if (fim) URL.revokeObjectURL(url); else setSrc(url); }).catch(() => setErro(true)); return () => { fim = true; if (url) URL.revokeObjectURL(url); }; }, [id, qual]); // eslint-disable-line react-hooks/exhaustive-deps
  return <><button type="button" className="ida-foto" onClick={() => src && setGrande(true)} aria-label={`Ampliar ${nome}`} data-testid={`ida-${qual}`} data-ok={!!src}>{src ? <img src={src} alt={nome} onLoad={e => onImg?.(e.currentTarget)} /> : <i>{erro ? 'Não abriu' : 'Abrindo…'}</i>}<span>{nome}</span></button>
    {grande && src && <div className="ida-g" role="dialog" aria-modal="true" aria-label={nome} onClick={() => setGrande(false)}><img src={src} alt={nome} /><button type="button">Fechar</button></div>}</>;
}

/** Decide um pedido: aprovar, ou recusar com o motivo que a pessoa vai ler. */
function Decide({ url, sim, motivos, headers, onFeito, mais }: { mais?: object; url: string; sim: string; motivos: string[]; headers: Record<string, string>; onFeito: () => Promise<unknown> }) {
  const [recusa, setRecusa] = useState(false), [motivo, setMotivo] = useState(''), [busy, setBusy] = useState(false), [erro, setErro] = useState('');
  const vai = async (ok: boolean) => { setBusy(true); setErro(''); try { await call(url, { method: 'POST', headers, body: JSON.stringify({ ok, motivo, ...mais }) }); await onFeito(); } catch (e) { setErro((e as Error).message); setBusy(false); } };
  return <>{erro && <p className="pn-err mb-3" role="alert">{erro}</p>}{recusa ? <div className="grid gap-3"><div className="pn-opts flex-wrap">{motivos.map(m => <button key={m} type="button" className={motivo === m ? 'on' : ''} onClick={() => setMotivo(m)}>{m}</button>)}</div><input className="pn-in w-full" value={motivo} onChange={e => setMotivo(e.target.value)} placeholder="O que a pessoa precisa corrigir" aria-label="Motivo" maxLength={200} data-testid="ida-motivo" /><div className="flex flex-wrap gap-2"><button className="pn-btn" disabled={busy || motivo.trim().length < 4} onClick={() => void vai(false)} data-testid="ida-recusa-envia">Recusar e avisar</button><button className="pn-btn alt" onClick={() => setRecusa(false)}>Voltar</button></div></div>
    : <div className="flex flex-wrap gap-2"><button className="pn-btn" disabled={busy} onClick={() => void vai(true)} data-testid="ida-aprova">{sim}</button><button className="pn-btn alt" onClick={() => setRecusa(true)} data-testid="ida-recusa">Recusar</button></div>}</>;
}
const Sub = ({ children }: { children: (string | number | false | null | undefined)[] }) => <p className="mt-1 text-[15px] text-muted-foreground">{children.filter(Boolean).join(' · ')}</p>;

function Pessoa({ i, headers, onFeito }: { i: Item; headers: Record<string, string>; onFeito: () => Promise<unknown> }) {
  const doc = useRef<HTMLImageElement | null>(null), eu = useRef<HTMLImageElement | null>(null), foi = useRef(false), [c, setC] = useState<Comparacao | null>(null);
  const chegou = () => { if (foi.current || !doc.current || !eu.current) return; foi.current = true; comparaRostos(doc.current, eu.current).then(setC).catch(() => setC({ nivel: 'sem', texto: 'A comparação automática não abriu. Compare você.' })); };
  return <section className="pn-card" data-testid="ida-pedido"><Topo t={i.nome} em={i.enviadoEm} /><Sub>{[i.quem === 'motorista' ? 'Motorista' : 'Responsável', i.documento, i.veiculo, i.contato && fmtPhone(i.contato), quando(i.enviadoEm)]}</Sub>{i.conta !== i.nome && <p className="mt-2 text-[15px] font-semibold">Nome na conta: {i.conta}</p>}
    <div className="ida-fotos"><Foto id={i.id} qual="frente" nome="Documento" headers={headers} onImg={x => { doc.current = x; chegou(); }} /><Foto id={i.id} qual="selfie" nome="Rosto na câmera" headers={headers} onImg={x => { eu.current = x; chegou(); }} />{i.vivo?.passos.map((p, n) => <Foto key={p} id={i.id} qual={`vivo${n}`} nome={MOVE[p] ?? p} headers={headers} />)}{i.verso && <Foto id={i.id} qual="verso" nome="Verso" headers={headers} />}{i.perfil && <Foto id={i.id} qual="perfil" nome="Foto no app" headers={headers} />}</div>
    <p className={`ida-c ${c?.nivel ?? ''}`} data-testid="ida-comparacao" data-nivel={c?.nivel ?? 'lendo'}><b>{c?.texto ?? 'Comparando os rostos…'}</b> {!i.vivo ? 'Este pedido foi feito sem a câmera ao vivo.' : i.vivo.sozinho ? 'O celular não reconheceu os movimentos e as fotos foram tiradas no botão. Confira se os movimentos batem com os nomes.' : 'Os movimentos foram reconhecidos ao vivo.'} A decisão é sua.</p>
    <Decide url={`/admin/identidades/${i.id}`} sim="É a mesma pessoa: aprovar" motivos={MOTIVOS} headers={headers} onFeito={onFeito} /><p className="mt-3 text-[14px] text-muted-foreground">As fotos são apagadas assim que você decide.</p></section>;
}

export function IdentidadeTab({ headers }: { headers: Record<string, string> }) {
  const [items, setItems] = useState<Item[] | null>(null), [veics, setVeics] = useState<Veic[] | null>(null), [contas, setContas] = useState<Conta[]>([]), [fotos, setFotos] = useState<FotoN[]>([]), [erro, setErro] = useState('');
  const load = () => Promise.all([call<{ items: Item[] }>('/admin/identidades', { headers }).then(r => setItems(r.items)), call<{ items: Veic[] }>('/admin/veiculos', { headers }).then(r => setVeics(r.items)), call<{ items: Conta[] }>('/admin/contas-receber', { headers }).then(r => setContas(r.items)), call<{ items: FotoN[] }>('/admin/fotos', { headers }).then(r => setFotos(r.items))]).catch(e => setErro((e as Error).message));
  useEffect(() => { void load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!items || !veics) return erro ? <p className="pn-err">{erro}</p> : <div className="skeleton h-72 rounded-[22px]" />;
  const espera = items.filter(i => i.status === 'analise'), carros = veics.filter(v => v.status === 'analise'), pix = contas.filter(c => c.status === 'analise'), n = espera.length + carros.length + pix.length + fotos.length;
  const feitas = [...items.map(i => ({ k: `i${i.id}`, que: i.quem === 'motorista' ? 'Rosto do motorista' : 'Responsável', ...i })), ...veics.map(v => ({ k: `v${v.id}`, nome: `${v.modelo} · ${v.placa}`, que: `Veículo de ${v.motorista}`, ...v })), ...contas.map(c => ({ k: `c${c.id}`, que: `Conta para receber de ${c.conta}`, ...c }))].filter(x => x.status !== 'analise').sort((a, b) => String(b.decididoEm).localeCompare(String(a.decididoEm)));
  return <><Head title="Verificações" text={n ? `${n} ${n === 1 ? 'pedido espera' : 'pedidos esperam'} a sua conferência` : 'Ninguém esperando'} />{erro && <p className="pn-err mb-3" role="alert">{erro}</p>}
    <div className="grid gap-4">{espera.map(i => <Pessoa key={`i${i.id}-${i.enviadoEm}`} i={i} headers={headers} onFeito={load} />)}
      {carros.map(v => <section key={`v${v.id}-${v.enviadoEm}`} className="pn-card" data-testid="ida-veiculo"><Topo t={`${v.modelo} · ${v.placa}`} em={v.enviadoEm} /><Sub>{[fala(v.tipo).nome, v.cor, v.ano, `${v.lugares} lugares`, v.motorista, v.contato && fmtPhone(v.contato), quando(v.enviadoEm)]}</Sub>
        <div className="ida-fotos"><Foto de="veiculos" id={v.id} qual="foto" nome="Veículo" headers={headers} /><Foto de="veiculos" id={v.id} qual="documento" nome="CRLV" headers={headers} />{v.autorizacao && <Foto de="veiculos" id={v.id} qual="autorizacao" nome="Autorização escolar" headers={headers} />}</div>
        <p className="ida-c"><b>Confira:</b> se a placa da foto é {v.placa}, se o documento é deste veículo e se está em dia.{!v.autorizacao && ' O motorista não mandou a autorização de transporte escolar.'}</p>
        <Decide url={`/admin/veiculos/${v.id}`} sim="Está certo: aprovar" motivos={MOTIVOS_V} headers={headers} onFeito={load} /><p className="mt-3 text-[14px] text-muted-foreground">Os documentos são apagados assim que você decide. A foto do veículo fica para as famílias.</p></section>)}
      {pix.map(c => <section key={`c${c.id}-${c.enviadoEm}`} className="pn-card" data-testid="ida-conta"><Topo t={`Conta para receber: ${c.conta}`} em={c.enviadoEm} /><Sub>{[c.quem, c.contato && fmtPhone(c.contato), quando(c.enviadoEm)]}</Sub>
        <Dados l={[[c.tipo === 'pj' ? 'Razão social' : 'Nome', c.nome], ['Nome fantasia', c.fantasia], [c.tipo === 'pj' ? 'CNPJ' : 'CPF', c.doc], ['Endereço', c.endereco], ['Chave Pix', c.pix], ['Na Receita', c.receita && [c.receita.situacao, c.receita.nome].filter(Boolean).join(' · ')], ['Sócios', c.receita?.socios.join(', ')], ['Pessoa da conta', c.pessoa]]} />
        <p className={`ida-c ${c.bate ? 'igual' : 'duvida'}`}><b>{c.bate ? 'O nome bate com o da conta.' : 'O nome não bate com o da conta.'}</b> {c.pixTipo === 'doc' ? 'A chave Pix é o próprio documento.' : 'A chave Pix não é o documento: ao pagar, confira o nome que o banco mostra.'}</p>
        <Decide url={`/admin/contas-receber/${c.id}`} mais={{ enviadoEm: c.enviadoEm }} sim="Está certo: aprovar" motivos={MOTIVOS_C} headers={headers} onFeito={load} /></section>)}
      {fotos.map(f => <section key={`f${f.id}-${f.enviadoEm}`} className="pn-card" data-testid="ida-foto-nova"><Topo t={`Foto nova: ${f.nome}`} em={f.enviadoEm} /><Sub>{['Motorista verificado', f.veiculo, f.contato && fmtPhone(f.contato), quando(f.enviadoEm)]}</Sub>
        <div className="ida-fotos">{f.atual && <Foto de="fotos" id={f.id} qual="atual" nome="Foto de hoje" headers={headers} />}<Foto de="fotos" id={f.id} qual="nova" nome="Foto nova" headers={headers} /></div>
        <p className="ida-c">{f.atual ? 'Os pais continuam vendo a foto de hoje até você decidir.' : <><b>Ele ainda não tinha foto.</b> Se não conhece o rosto, confirme por telefone antes.</>}</p>
        <Decide url={`/admin/fotos/${f.id}`} mais={{ enviadoEm: f.enviadoEm }} sim="É ele: usar a foto nova" motivos={MOTIVOS_F} headers={headers} onFeito={load} /></section>)}
      {!n && <Empty title="Nada para conferir" text="Quando alguém enviar o rosto, o veículo ou a conta para receber, aparece aqui." />}
      {feitas.length > 0 && <section className="pn-list"><h2 className="px-4 pb-1 pt-4 text-[19px] font-bold tracking-tight">Já decididas</h2>{feitas.map(i => <div key={i.k} className="pn-row"><span className="tx"><b>{i.nome}</b><small>{[i.que, i.decididoEm && quando(i.decididoEm), i.motivo].filter(Boolean).join(' · ')}</small></span><span className="text-[14.5px] font-semibold">{i.status === 'aprovado' ? 'Aprovado' : 'Recusado'}</span></div>)}</section>}</div></>;
}
