import { useEffect, useState } from 'react';
import { call, Empty, Head } from '@/painel-ui';
import { fmtPhone } from '@/ficha';
import '@/identidade-admin.css';

type Item = { id: number; quem: 'motorista' | 'responsavel'; conta: string; contato: string; veiculo: string; nome: string; documento: string; status: 'analise' | 'aprovado' | 'recusado'; motivo: string | null; enviadoEm: string; decididoEm: string | null; verso: boolean; perfil: boolean };
const quando = (iso: string) => new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'America/Bahia' }).format(new Date(iso));
const MOTIVOS = ['A foto do documento não dá para ler.', 'O rosto da selfie não aparece por inteiro.', 'O nome não é o do documento.', 'O documento está vencido.'];

/** Foto fechada: só abre com a chave do administrador, que vai no cabeçalho e nunca no endereço. */
function Foto({ id, qual, nome, headers }: { id: number; qual: string; nome: string; headers: Record<string, string> }) {
  const [src, setSrc] = useState<string | null>(null), [erro, setErro] = useState(false), [grande, setGrande] = useState(false);
  useEffect(() => { let url = '', fim = false; fetch(`/api/admin/identidades/${id}/${qual}`, { headers }).then(r => { if (!r.ok) throw new Error(); return r.blob(); }).then(b => { url = URL.createObjectURL(b); if (fim) URL.revokeObjectURL(url); else setSrc(url); }).catch(() => setErro(true)); return () => { fim = true; if (url) URL.revokeObjectURL(url); }; }, [id, qual]); // eslint-disable-line react-hooks/exhaustive-deps
  return <><button type="button" className="ida-foto" onClick={() => src && setGrande(true)} aria-label={`Ampliar ${nome}`} data-testid={`ida-${qual}`} data-ok={!!src}>{src ? <img src={src} alt={nome} /> : <i>{erro ? 'Não abriu' : 'Abrindo…'}</i>}<span>{nome}</span></button>
    {grande && src && <div className="ida-g" role="dialog" aria-modal="true" aria-label={nome} onClick={() => setGrande(false)}><img src={src} alt={nome} /><button type="button">Fechar</button></div>}</>;
}

export function IdentidadeTab({ headers }: { headers: Record<string, string> }) {
  const [items, setItems] = useState<Item[] | null>(null), [erro, setErro] = useState(''), [recusa, setRecusa] = useState<number | null>(null), [motivo, setMotivo] = useState(''), [busy, setBusy] = useState(false);
  const load = () => call<{ items: Item[] }>('/admin/identidades', { headers }).then(r => setItems(r.items)).catch(e => setErro((e as Error).message));
  useEffect(() => { void load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!items) return erro ? <p className="pn-err">{erro}</p> : <div className="skeleton h-72 rounded-[22px]" />;
  const decide = async (i: Item, ok: boolean) => { setBusy(true); setErro(''); try { await call(`/admin/identidades/${i.id}`, { method: 'POST', headers, body: JSON.stringify({ ok, motivo }) }); setRecusa(null); setMotivo(''); await load(); } catch (e) { setErro((e as Error).message); } setBusy(false); };
  const espera = items.filter(i => i.status === 'analise'), feitas = items.filter(i => i.status !== 'analise');
  return <><Head title="Identidade" text={espera.length ? `${espera.length} ${espera.length === 1 ? 'pessoa espera' : 'pessoas esperam'} a sua conferência` : 'Ninguém esperando'} />{erro && <p className="pn-err mb-3" role="alert">{erro}</p>}
    <div className="grid gap-4">{espera.map(i => <section key={i.id} className="pn-card" data-testid="ida-pedido"><h2>{i.nome}</h2><p className="mt-1 text-[15px] text-muted-foreground">{[i.quem === 'motorista' ? 'Motorista' : 'Responsável', i.documento, i.veiculo, i.contato && fmtPhone(i.contato), quando(i.enviadoEm)].filter(Boolean).join(' · ')}</p>{i.conta !== i.nome && <p className="mt-2 text-[15px] font-semibold">Nome na conta: {i.conta}</p>}
      <div className="ida-fotos"><Foto id={i.id} qual="frente" nome="Documento" headers={headers} />{i.verso && <Foto id={i.id} qual="verso" nome="Verso" headers={headers} />}<Foto id={i.id} qual="selfie" nome="Selfie" headers={headers} />{i.perfil && <Foto id={i.id} qual="perfil" nome="Foto no app" headers={headers} />}</div>
      {recusa === i.id ? <div className="grid gap-3"><div className="pn-opts flex-wrap">{MOTIVOS.map(m => <button key={m} type="button" className={motivo === m ? 'on' : ''} onClick={() => setMotivo(m)}>{m}</button>)}</div><input className="pn-in w-full" value={motivo} onChange={e => setMotivo(e.target.value)} placeholder="O que a pessoa precisa corrigir" aria-label="Motivo" maxLength={200} data-testid="ida-motivo" /><div className="flex flex-wrap gap-2"><button className="pn-btn" disabled={busy || motivo.trim().length < 4} onClick={() => void decide(i, false)} data-testid="ida-recusa-envia">Recusar e avisar</button><button className="pn-btn alt" onClick={() => setRecusa(null)}>Voltar</button></div></div>
        : <div className="flex flex-wrap gap-2"><button className="pn-btn" disabled={busy} onClick={() => void decide(i, true)} data-testid="ida-aprova">É a mesma pessoa: aprovar</button><button className="pn-btn alt" onClick={() => { setRecusa(i.id); setMotivo(''); }} data-testid="ida-recusa">Recusar</button></div>}
      <p className="mt-3 text-[14px] text-muted-foreground">As fotos do documento são apagadas assim que você decide.</p></section>)}
      {!espera.length && <Empty title="Nada para conferir" text="Quando alguém enviar o documento, aparece aqui." />}
      {feitas.length > 0 && <section className="pn-list"><h2 className="px-4 pb-1 pt-4 text-[19px] font-bold tracking-tight">Já decididas</h2>{feitas.map(i => <div key={i.id} className="pn-row"><span className="tx"><b>{i.nome}</b><small>{[i.quem === 'motorista' ? 'Motorista' : 'Responsável', i.decididoEm && quando(i.decididoEm), i.motivo].filter(Boolean).join(' · ')}</small></span><span className="text-[14.5px] font-semibold">{i.status === 'aprovado' ? 'Aprovada' : 'Recusada'}</span></div>)}</section>}</div></>;
}
