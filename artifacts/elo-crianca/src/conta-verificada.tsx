import { useCallback, useEffect, useState } from 'react';
import { Link } from 'wouter';
import { BadgeCheck, Camera, ChevronRight, Clock3, ScanFace, ShieldAlert } from 'lucide-react';
import { EnvioIdentidade, type Estado } from '@/identidade';
import { enviaFoto } from '@/equipe';
import { ate } from '@/libera';
import { api } from '@/trajeto';
import { fala, pintado } from '@/veiculo';
import { EnvioVeiculo, type EstadoVeiculo } from '@/veiculo-conta';
import '@/esquecido.css';
import '@/identidade.css';

const SIT = { nova: 'Falta fazer', analise: 'Em análise', aprovado: 'Verificado', recusado: 'Enviar de novo' };
/** Conta do motorista: verificada quando o rosto e o veículo foram conferidos pelo ELO. */
export function ContaVerificada({ code, foto, onMudou }: { code: string; foto?: string | null; onMudou: () => void }) {
  const [r, setR] = useState<Estado | null>(null), [v, setV] = useState<EstadoVeiculo | null>(null), [erro, setErro] = useState(''), [faz, setFaz] = useState<'rosto' | 'veiculo' | null>(null), [envio, setEnvio] = useState('');
  const carrega = useCallback(() => Promise.all([api<Estado>(`/driver/${code}/identidade`).then(setR), api<EstadoVeiculo>(`/driver/${code}/veiculo`).then(setV)]).catch(x => setErro((x as Error).message)), [code]);
  useEffect(() => { void carrega(); const volta = () => { if (!document.hidden) void carrega(); }; document.addEventListener('visibilitychange', volta); return () => document.removeEventListener('visibilitychange', volta); }, [carrega]);
  if (!r || !v) return erro ? <p className="es-e" role="alert">{erro}</p> : <div className="skeleton h-72 rounded-[28px]" />;
  const feitos = [r, v].filter(x => x.status === 'aprovado').length, tudo = feitos === 2, espera = !tudo && [r, v].every(x => x.status === 'aprovado' || x.status === 'analise');
  const feito = () => { setFaz(null); window.scrollTo(0, 0); void carrega(); onMudou(); }, t = fala(v.dados.tipo), Topo = tudo ? BadgeCheck : espera ? Clock3 : ShieldAlert;
  const passo = (k: 'rosto' | 'veiculo', status: Estado['status'], img: React.ReactNode, nome: string, sub: string) => { const abre = status === 'nova' || status === 'recusado' || (k === 'veiculo' && status === 'aprovado' && !v.empresa); return <button type="button" className={`cv-p ${status}`} disabled={!abre} onClick={() => setFaz(k)} data-testid={`verificar-${k}`} data-status={status}>
    <span className="cv-i">{img}</span><span className="min-w-0 flex-1"><b>{nome}</b><small>{sub}</small><em>{status === 'aprovado' ? <BadgeCheck size={15} /> : status === 'analise' ? <Clock3 size={15} /> : null}{SIT[status]}</em></span>{abre && <ChevronRight size={21} className="shrink-0 opacity-50" />}</button>; };
  return <div className="id" data-testid="conta-verificada" data-verificada={tudo}>
    <section className={`id-topo ${tudo ? '' : 'nao'}`}><Topo size={46} strokeWidth={1.9} aria-hidden="true" /><h1>{tudo ? 'Conta verificada' : espera ? 'Conta em análise' : 'Conta não verificada'}</h1>
      <p>{tudo ? 'Os pais veem o selo ao lado do seu nome, no mapa e no crachá.' : espera ? `Recebemos tudo. ${ate([r.prazo, v.prazo].filter(Boolean).sort().at(-1))}. Avisamos no celular. Você inicia o primeiro trajeto assim que sair a aprovação.` : 'Faça os dois passos. A equipe do ELO confere em até 2 dias. Até lá, dá para deixar tudo pronto; o primeiro trajeto começa depois da aprovação.'}</p>
      <div className="cv-b" role="img" aria-label={`${feitos} de 2 passos verificados`}>{[r, v].map((x, i) => <i key={i} className={x.status} />)}</div></section>
    {!foto && r.status !== 'aprovado' && <label className="cv-p nova" data-testid="verificar-foto"><span className="cv-i"><i className="cv-f"><Camera size={32} strokeWidth={1.8} /></i></span><span className="min-w-0 flex-1"><b>Sua foto para os pais</b><small>Conferimos junto com o documento</small><em>{envio || 'Colocar foto'}</em></span><ChevronRight size={21} className="shrink-0 opacity-50" /><input type="file" accept="image/*" className="sr-only" onChange={async e => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; setEnvio('Enviando…'); try { await enviaFoto(code, f); setEnvio(''); onMudou(); } catch (x) { setEnvio((x as Error).message); } }} /></label>}
    {passo('rosto', r.status, foto ? <img src={foto} alt="" className="foto" /> : <i className="cv-f"><ScanFace size={34} strokeWidth={1.8} /></i>, 'Seu rosto e sua CNH', r.status === 'recusado' ? r.motivo ?? '' : r.status === 'aprovado' ? r.nome : r.status === 'analise' ? 'Fotos recebidas' : 'Foto da CNH e câmera ao vivo')}
    {passo('veiculo', v.status, <img src={v.foto ?? `/avisos/${pintado(v.dados.tipo, v.dados.cor)}.webp`} alt="" className={v.foto ? 'foto' : ''} />, v.status === 'nova' ? 'Cadastrar o veículo' : [v.dados.model, v.dados.plate].filter(Boolean).join(' · '), v.status === 'recusado' ? v.motivo ?? '' : v.status === 'aprovado' ? `${[v.dados.cor, v.dados.ano, v.dados.lugares && `${v.dados.lugares} lugares`].filter(Boolean).join(' · ')}${v.empresa ? '' : '. Toque se trocou de veículo'}` : v.status === 'analise' ? 'Fotos recebidas' : `Placa, foto e documento ${t.do}`)}
    <p className="id-nota">Seus documentos só são abertos por quem confere, e apagados depois da decisão. Os pais veem a sua foto, a foto {t.do} e a placa. <Link href="/privacidade" className="font-semibold underline underline-offset-4">Privacidade</Link></p>
    {faz === 'rosto' && <EnvioIdentidade base={`/driver/${code}`} motorista nome={r.nome} onClose={() => setFaz(null)} onFeito={feito} />}
    {faz === 'veiculo' && <EnvioVeiculo code={code} estado={v} onClose={() => setFaz(null)} onFeito={feito} />}
  </div>;
}
