import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Star, X } from 'lucide-react';
import { Folha } from '@/folha';
import { SeloConta } from '@/selo';
import { tocar } from '@/som';
import { api, photoSrc } from '@/trajeto';
import { fala, pintado, type Veiculo } from '@/veiculo';
import '@/nota.css';

export type NotaPublica = { media: number; familias: number } | null;
export const notaBR = (n: number) => n.toFixed(1).replace('.', ',');
export const MOTIVOS: Record<string, string> = { pontual: 'Chega na hora', cuidado: 'Cuidado com a criança', gentil: 'Trata bem', limpo: 'Veículo limpo', direcao: 'Dirige com calma', atraso: 'Atrasou', pressa: 'Dirigiu rápido', trato: 'Tratou mal', limpeza: 'Veículo sujo', cinto: 'Sem cinto' };
const BONS = ['pontual', 'cuidado', 'gentil', 'limpo', 'direcao'], RUINS = ['atraso', 'pressa', 'trato', 'limpeza', 'cinto'];
const DIZ = ['', 'Muito ruim', 'Ruim', 'Mais ou menos', 'Boa', 'Ótima'];

/** A nota ao lado do nome. Sem famílias suficientes, diz que ainda não tem, em vez de mostrar uma média que não vale. */
export const NotaMedia = ({ nota, claro }: { nota?: NotaPublica; claro?: boolean }) => (nota ? <span className={`nt ${claro ? 'claro' : ''}`} data-testid="nota-media" aria-label={`Nota ${notaBR(nota.media)} de 5, de ${nota.familias} famílias`}><Star size={15} aria-hidden="true" />{notaBR(nota.media)}</span> : <span className={`nt sem ${claro ? 'claro' : ''}`} data-testid="nota-sem">Sem nota ainda</span>);

/** Estrelas e o que a família quis destacar. */
export function DarNota({ atual, motivos: antes = [], motorista, onSalvar, onClose }: { atual: number | null; motivos?: string[]; motorista?: string; onSalvar: (n: number, motivos: string[]) => Promise<void>; onClose: () => void }) {
  const [n, setN] = useState(atual ?? 0), [m, setM] = useState<string[]>(antes), [busy, setBusy] = useState(false), [erro, setErro] = useState(''), lista = n > 3 ? BONS : RUINS;
  const muda = (i: number) => { tocar('toque'); if (i > 3 !== n > 3) setM([]); setN(i); };
  return <Folha titulo={n ? DIZ[n] : 'Como foi a viagem?'} onClose={onClose} test="folha-nota">{fechar => <>
    <div className="est" role="radiogroup" aria-label="Nota">{[1, 2, 3, 4, 5].map(i => <button key={i} type="button" role="radio" aria-checked={n === i} aria-label={`${i} ${i === 1 ? 'estrela' : 'estrelas'}`} className={i <= n ? 'on' : ''} onClick={() => muda(i)} data-testid={`estrela-${i}`}><Star /></button>)}</div>
    {n > 0 && <div className="nt-m" key={n > 3 ? 'bom' : 'ruim'}><p>{n > 3 ? 'O que foi bom?' : 'O que faltou?'}</p><div>{lista.map(k => <button key={k} type="button" aria-pressed={m.includes(k)} onClick={() => { tocar('toque'); setM(m.includes(k) ? m.filter(x => x !== k) : [...m, k]); }} data-testid={`motivo-${k}`}>{MOTIVOS[k]}</button>)}</div></div>}
    {erro && <p className="mb-3 text-[15px] font-semibold text-destructive" role="alert">{erro}</p>}
    <button className="fol-b" disabled={!n || busy} onClick={async () => { setBusy(true); try { await onSalvar(n, m.filter(k => lista.includes(k))); tocar('sucesso'); fechar(); } catch (e) { setErro((e as Error).message); setBusy(false); } }} data-testid="nota-salvar">Enviar nota</button>
    <p className="nt-p">{motorista ? `${motorista} vê só a média das famílias, nunca quem deu a nota.` : 'O motorista vê só a média das famílias, nunca quem deu a nota.'}</p></>}</Folha>;
}

/** Depois que a criança desce, um convite para dar nota na viagem de hoje. Some quando a nota foi dada ou a pessoa fecha. */
export function PedeNota({ viagem, nome, motorista }: { viagem: number; nome: string; motorista: string }) {
  const qc = useQueryClient(), chave = `elo.nota.${viagem}`, [foi, setFoi] = useState(() => { try { return !!localStorage.getItem(chave); } catch { return false; } }), [aberta, setAberta] = useState(0);
  const { data } = useQuery({ queryKey: ['viagens'], queryFn: () => api<{ notas: Record<string, number> }>('/viagens'), staleTime: 60_000, enabled: !foi });
  if (foi || !data || data.notas[viagem]) return null;
  const some = () => { try { localStorage.setItem(chave, '1'); } catch { /* modo privado */ } setFoi(true); };
  const salva = async (estrelas: number, motivos: string[]) => { await api(`/viagens/${viagem}`, { method: 'PUT', body: JSON.stringify({ estrelas, motivos }) }); try { localStorage.setItem(chave, '1'); } catch { /* modo privado */ } };
  return <div className="nt-c" data-testid="pede-nota"><div><b>Como foi a viagem de {nome}?</b><button type="button" onClick={some} aria-label="Agora não"><X size={18} /></button></div>
    <div className="nt-e">{[1, 2, 3, 4, 5].map(i => <button key={i} type="button" onClick={() => { tocar('toque'); setAberta(i); }} aria-label={`${i} ${i === 1 ? 'estrela' : 'estrelas'}`} data-testid={`pede-${i}`}><Star /></button>)}</div>
    {aberta > 0 && <DarNota atual={aberta} motorista={motorista.split(' ')[0]} onSalvar={salva} onClose={() => { setAberta(0); try { if (localStorage.getItem(chave)) { setFoi(true); void qc.invalidateQueries({ queryKey: ['viagens'] }); } } catch { /* modo privado */ } }} />}</div>;
}

type Ficha = { driverName: string; photoUrl: string | null; plate: string | null; model: string | null; tipo: Veiculo; cor: string | null; ano: number | null; veiculoFoto: string | null; verified: boolean; rosto: boolean; veiculo: boolean; company: string | null; since: string; nota: NotaPublica };
/** Quem leva a criança: rosto, veículo, placa, nota e o que já foi conferido. */
export function FichaMotorista({ cracha, onClose }: { cracha: string; onClose: () => void }) {
  const [b, setB] = useState<Ficha | null>(null), [erro, setErro] = useState('');
  useEffect(() => { api<Ficha>(`/cracha/${cracha}`).then(setB).catch(e => setErro((e as Error).message)); }, [cracha]);
  const t = fala(b?.tipo), linha = (ok: boolean, sim: string, nao: string) => <li className={ok ? 'on' : ''}><i aria-hidden="true" /><span>{ok ? sim : nao}</span></li>;
  return <Folha titulo="Quem leva" onClose={onClose} test="ficha-motorista">{!b ? (erro ? <p className="pb-4 text-[15px]">{erro}</p> : <div className="skeleton mb-4 h-64 rounded-[24px]" />) : <div className="fm">
    <div className="fm-q">{b.photoUrl ? <img src={photoSrc(b.photoUrl)} alt={`Foto de ${b.driverName}`} /> : <span>{b.driverName.slice(0, 1)}</span>}<div><b>{b.driverName}</b>{b.company && <small>{b.company}</small>}<NotaMedia nota={b.nota} />{b.nota && <small>{b.nota.familias} famílias avaliaram</small>}</div></div>
    <div className="fm-v"><img src={b.veiculoFoto ?? `/avisos/${pintado(b.tipo, b.cor)}.webp`} alt={t.nome} className={b.veiculoFoto ? 'foto' : ''} /><div><b>{b.model || t.nome}</b><small>{[b.cor, b.ano].filter(Boolean).join(' · ')}</small></div>{b.plate && <span className="placa">{b.plate}</span>}</div>
    <SeloConta ok={b.verified} /><ul className="fm-l">{linha(b.rosto, 'Rosto e CNH conferidos pelo ELO', 'Rosto e CNH ainda não conferidos')}{linha(b.veiculo, 'Veículo e documento conferidos pelo ELO', 'Veículo ainda não conferido')}</ul></div>}</Folha>;
}
