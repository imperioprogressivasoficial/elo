import { BotoesMapa, ligaGiro } from '@/giro';
import { ligaRelevo } from '@/relevo';
import { lugarNoMapa } from '@/mapa3d';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useLocation, useParams } from 'wouter';
import type { Map as MlMap } from 'maplibre-gl';
import { BusFront, Check, ChevronRight, Eye, MessageSquareText, PackageSearch, Send, ShieldAlert, Star, X } from 'lucide-react';
import { getListChildrenQueryKey, useListChildren } from '@workspace/api-client-react';
import { useVoltar } from '@/casca';
import { EmptyState, Skeleton } from '@/components/elo-ui';
import { Elos } from '@/elos';
import { Folha, TopoTela } from '@/folha';
import { meters } from '@/mapa';
import { fala, type Veiculo } from '@/veiculo';
import { tocar } from '@/som';
import { useDark } from '@/tema';
import { api, bahiaToday, kidName, kmText, photoSrc, type Kid, type Place } from '@/trajeto';

export type Marcas = { veiculos?: Record<string, Veiculo>; sentidos: Record<string, 'ida' | 'volta'>; ocultas: number[]; notas: Record<string, number> };
type Leitura = { id: number; title: string; time: string; how: 'pulseira' | 'botao'; byName: string | null; lat: number | null; lng: number | null };
type Pedido = { id: number; kind: 'objeto' | 'seguranca'; note: string; status: string; answeredBy: string | null };
type Info = { id: number; childId: number; date: string; sentido: 'ida' | 'volta'; leituras: Leitura[]; path: [number, number][] | null; van: { driverName: string; driverPhotoUrl: string | null; model: string | null; plate: string | null; tipo?: Veiculo } | null; casa: Place | null; escola: Place | null; estrelas: number | null; oculta: boolean; ocorrencias: { id: number; label: string; note: string; time: string }[]; pedidos: Pedido[]; motoristaVe: { conectada: boolean; casa: boolean; ficha: boolean; alergias: boolean; observacoes: boolean; telefone: boolean; documentos: number } };
type Ponto = { lat: number; lng: number };

export const nomeViagem = (s: 'ida' | 'volta') => (s === 'ida' ? 'Ida para a escola' : 'Volta para casa');
export const Estrelas = ({ n }: { n: number }) => <span className="est-m" role="img" aria-label={`${n} de 5 estrelas`}>{[1, 2, 3, 4, 5].map(i => <Star key={i} className={i <= n ? 'on' : ''} />)}</span>;

/** O caminho que a van fez com a criança. Sem o caminho gravado, ficam só os pontos que existem. */
function Mapa({ de, ate, ida, path, solto = false }: { de: Ponto | null; ate: Ponto | null; ida: boolean; path: [number, number][] | null; solto?: boolean }) {
  const box = useRef<HTMLDivElement>(null), dark = useDark();
  useEffect(() => {
    let dead = false, map: MlMap | null = null;
    (async () => {
      const [ml, worker] = await Promise.all([import('maplibre-gl'), import('maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'), import('maplibre-gl/dist/maplibre-gl.css')]);
      if (dead || !box.current) return;
      ml.setWorkerUrl(worker.default);
      const b = new ml.LngLatBounds(); for (const p of [de, ate]) if (p) b.extend([p.lng, p.lat]); path?.forEach(([a, o]) => b.extend([o, a]));
      const m = map = new ml.Map({ container: box.current, style: `https://tiles.openfreemap.org/styles/${dark ? 'dark' : 'positron'}`, bounds: b, fitBoundsOptions: { padding: solto ? { top: 110, bottom: 70, left: 50, right: 50 } : 38, maxZoom: 15.5 }, attributionControl: false, dragRotate: false, pitchWithRotate: false, interactive: solto });
      m.addControl(new ml.AttributionControl({ compact: true }), 'bottom-right');
      m.once('load', () => {
        m.getContainer().querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show');
        if (path) {
        m.addSource('cam', { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: path.map(([a, o]) => [o, a]) } } });
        for (const [id, w, c] of [['cam-b', 9, dark ? '#0b1f1e' : '#ffffff'], ['cam-l', 5, '#12a392']] as const) m.addLayer({ id, type: 'line', source: 'cam', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': c, 'line-width': w } });
        }
        if (solto) ligaRelevo(m, { antes: 'cam-b', escuro: dark, graus: 46 });
      });
      if (solto) ligaGiro(m, 'viagem');
      for (const [p, casa] of [[de, ida], [ate, !ida]] as const) if (p) { const el = document.createElement('div'); el.className = 'vi-m'; el.innerHTML = lugarNoMapa(casa ? 'home' : 'school'); new ml.Marker({ element: el, offset: [0, 0] }).setLngLat([p.lng, p.lat]).addTo(m); }
    })().catch(() => undefined);
    return () => { dead = true; map?.remove(); };
  }, [dark, solto, de?.lat, de?.lng, ate?.lat, ate?.lng, path]); // eslint-disable-line react-hooks/exhaustive-deps
  return <div className="map-bg absolute inset-0"><div ref={box} className="h-full w-full" />{solto && <BotoesMapa mapa="viagem" className="solto" />}</div>;
}

/** Recado curto no pé da tela, com desfazer quando faz sentido. */
export function Avisinho({ children, onFim }: { children: React.ReactNode; onFim: () => void }) { const f = useRef(onFim); f.current = onFim; useEffect(() => { const t = setTimeout(() => f.current(), 4000); return () => clearTimeout(t); }, []); return createPortal(<div className="avs" role="status">{children}</div>, document.body); }

const DATA = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const minutos = (a: string, b: string) => { const n = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)), m = n(b) - n(a); return m < 1 ? '' : m < 60 ? `${m} min a bordo` : `${Math.floor(m / 60)}h${m % 60 ? String(m % 60).padStart(2, '0') : ''} a bordo`; };
const PEDIDO: Record<string, string> = { aberto: 'O motorista ainda não respondeu', achado: 'O motorista achou', nao_achado: 'Não está no transporte' };
const Bloco = ({ icon: Icon, t, s, cor, onClick, test }: { icon: React.ElementType; t: string; s?: string; cor: string; onClick: () => void; test: string }) => <button type="button" className={`vb ${cor}`} onClick={onClick} data-testid={test}><i><Icon size={21} /></i><b>{t}</b>{s && <small>{s}</small>}</button>;

/** A viagem de uma criança: os anéis contam o que aconteceu, depois vêm o caminho, o motorista e o que a família pode fazer. */
export function ViagemPage() {
  const id = Number(useParams<{ id: string }>().id), voltar = useVoltar(), qc = useQueryClient(), [, go] = useLocation();
  const { data: kids } = useListChildren({ query: { queryKey: getListChildrenQueryKey() } });
  const { data: v, error } = useQuery({ queryKey: ['viagem', id], queryFn: () => api<Info>(`/viagens/${id}`), staleTime: 10_000, retry: 1 });
  const [folha, setFolha] = useState<'nota' | 'objeto' | 'seguranca' | 've' | null>(null), [grande, setGrande] = useState(false), [aviso, setAviso] = useState('');
  if (error) return <div className="max-w-2xl"><TopoTela titulo="Viagem" onFechar={voltar} seta /><div className="pt-6"><EmptyState title="Viagem não encontrada" text="Ela pode ter sido apagada junto com o cadastro da criança." action={<button className="pil" onClick={() => go('/rotina', { replace: true })}>Ver o histórico</button>} /></div></div>;
  if (!v) return <div className="max-w-2xl"><TopoTela titulo="Viagem" onFechar={voltar} seta /><div className="space-y-4 pt-1"><Skeleton className="h-[270px] !rounded-[28px]" /><Skeleton className="h-24" /><Skeleton className="h-40" /></div></div>;
  const kid = (kids as Kid[] | undefined)?.find(k => k.id === v.childId), nome = kidName(kid) || 'Criança', ida = v.sentido === 'ida';
  const sobe = v.leituras.find(l => l.title.startsWith('Embarcou')), desce = v.leituras.find(l => l.title.startsWith('Desembarcou')), agora = !desce && v.date === bahiaToday();
  const [saida, chegada] = ida ? [v.casa, v.escola] : [v.escola, v.casa], comeco = ida ? 'casa' as const : 'escola' as const, fim = ida ? 'escola' as const : 'casa' as const;
  // Longe de casa e da escola, a tela diz a distância: só vale como lugar da leitura o que a posição confirma.
  const longe = (l?: Leitura) => {
    if (l?.lat == null || l.lng == null) return '';
    const [perto, qual] = ([[v.casa, 'de casa'], [v.escola, 'da escola']] as [Place | null, string][]).filter(x => x[0]).map(x => [meters(l as Ponto, x[0]!), x[1]] as const).sort((a, b) => a[0] - b[0])[0] ?? [];
    return perto === undefined || perto < 400 ? '' : `A ${kmText(perto)} ${qual}`;
  };
  const lado = (l: 'casa' | 'escola') => { const r = l === comeco ? sobe : desce, verbo = l === comeco ? 'Subiu' : 'Desceu', p = l === 'casa' ? v.casa : v.escola; return <div data-testid={`viagem-${l}`}><b>{l === 'casa' ? 'Casa' : 'Escola'}</b><small className="tabular-nums">{r ? `${verbo} às ${r.time}` : l === fim && agora ? 'A caminho' : 'Sem leitura'}</small><small className="line-clamp-2">{longe(r) || p?.label}</small></div>; };
  const de = sobe?.lat != null ? (sobe as Ponto) : saida, ate = desce?.lat != null ? (desce as Ponto) : chegada;
  const dia = DATA.format(new Date(`${v.date}T12:00:00Z`)), tempo = sobe && desce ? minutos(sobe.time, desce.time) : '';
  const v2 = fala(v.van?.tipo);
  const frase = sobe && desce ? 'Subida e descida registradas.' : sobe ? (agora ? `${nome} está ${v2.no}.` : 'A pulseira não foi lida na descida.') : 'A pulseira não foi lida na subida.';
  const como = v.leituras.every(l => l.how === 'pulseira') ? 'Leituras feitas pela pulseira' : v.leituras.every(l => l.how === 'botao') ? 'Registrada no botão do motorista' : 'Uma leitura pela pulseira e outra no botão';
  const marcar = async (b: { estrelas?: number; oculta?: boolean }) => { const r = await api<{ estrelas: number | null; oculta: boolean }>(`/viagens/${id}`, { method: 'PUT', body: JSON.stringify(b) }); qc.setQueryData(['viagem', id], (x?: Info) => x && { ...x, ...r }); void qc.invalidateQueries({ queryKey: ['viagens'] }); };
  const guardar = async () => { try { await marcar({ oculta: !v.oculta }); tocar('toque'); setAviso(v.oculta ? 'mostrada' : 'oculta'); } catch (e) { setAviso((e as Error).message); } };
  const texto = `${nome}: ${nomeViagem(v.sentido).toLowerCase()}, ${dia}. ${sobe ? `Subiu ${v2.no} às ${sobe.time}. ` : ''}${desce ? `Desceu às ${desce.time}.` : ''}`.trim();
  const enviar = async () => { try { if (navigator.share) await navigator.share({ text: texto }); else { await navigator.clipboard.writeText(texto); setAviso('Copiado. Agora é só colar na conversa.'); } } catch { /* a pessoa fechou */ } };
  const objeto = v.pedidos.find(p => p.kind === 'objeto'), relato = v.pedidos.find(p => p.kind === 'seguranca');
  return <div className="max-w-2xl" data-testid="viagem"><TopoTela titulo={`Viagem de ${nome}`} onFechar={voltar} seta />
    <section className="elo-c mt-1"><h1 className="text-[25px] font-bold leading-tight tracking-[-.04em]">{nomeViagem(v.sentido)}</h1><p className="mb-5 mt-0.5 text-[15.5px] text-foreground/75"><span className="inline-block first-letter:uppercase">{dia}</span>{tempo && ` · ${tempo}`}</p>
      <Elos kid={kid} parado={!agora} onde={desce ? fim : sobe ? 'van' : null} feito={sobe && desce ? 'tudo' : sobe ? comeco : desce ? fim : ''} falta={!sobe ? comeco : !desce && !agora ? fim : ''} casa={lado('casa')} escola={lado('escola')} />
      <p className={`vf ${sobe && desce ? 'ok' : agora ? 'van' : 'falta'}`} data-testid="viagem-situacao">{sobe && desce ? <Check size={18} strokeWidth={3} /> : <BusFront size={18} />}<span><b>{frase}</b><small>{como}</small></span></p></section>

    {v.van && <section className="elo-c mt-3.5 !p-4"><div className="flex items-center gap-3.5" data-testid="viagem-motorista"><span className="grid h-[58px] w-[58px] shrink-0 place-items-center overflow-hidden rounded-[19px] bg-[#0f8f80]/15 text-[23px] font-bold text-[#0b7568] dark:text-[#6fe0d1]">{v.van.driverPhotoUrl ? <img src={photoSrc(v.van.driverPhotoUrl)} alt="" className="h-full w-full object-cover" /> : v.van.driverName.slice(0, 1).toUpperCase()}</span><span className="min-w-0 flex-1"><b className="block truncate text-[17px]">{v.van.driverName}</b><small className="block truncate text-[14.5px] text-foreground/70">{[v.van.model, v.van.plate].filter(Boolean).join(' · ') || v2.nome}</small></span>
      <button className="flex min-h-[44px] shrink-0 items-center text-[15px] font-bold text-[#0a7568] dark:text-[#6fe0d1]" onClick={() => setFolha('nota')} data-testid="viagem-avaliar">{v.estrelas ? <Estrelas n={v.estrelas} /> : 'Dar nota'}</button></div></section>}

    <h2 className="vt">Caminho {v2.do}</h2>
    {de || ate ? <button type="button" className="vi-m" onClick={() => setGrande(true)} aria-label="Abrir o mapa da viagem" data-testid="viagem-mapa"><Mapa de={de} ate={ate} ida={ida} path={v.path} /></button>
      : <Link href="/enderecos" className="vi-m !grid place-items-center px-8 text-center text-[16px] font-semibold"><span>Coloque a casa e a escola para ver o mapa das próximas viagens</span></Link>}
    {grande && createPortal(<div className="vi-g" role="dialog" aria-modal="true" aria-label="Mapa da viagem"><button className="fol-x" autoFocus onClick={() => setGrande(false)} onKeyDown={e => e.key === 'Escape' && setGrande(false)} aria-label="Fechar o mapa" data-testid="mapa-fechar"><X size={22} /></button><Mapa de={de} ate={ate} ida={ida} path={v.path} solto /></div>, document.body)}

    {v.ocorrencias.length > 0 && <><h2 className="vt">Recados desta viagem</h2><div className="elo-c !py-1">{v.ocorrencias.map(o => <Link key={o.id} href={`/ocorrencias?id=${o.id}`} className="lin"><MessageSquareText /><span className="min-w-0">{o.label}<small>{[o.time, o.note].filter(Boolean).join(' · ')}</small></span><ChevronRight size={20} className="ir" /></Link>)}</div></>}

    <h2 className="vt">Precisa de algo?</h2>
    <div className="grid grid-cols-2 gap-3">
      {(v.motoristaVe.conectada || v.van) && <Bloco icon={PackageSearch} cor="rosa" t="Esqueceu algo?" s={objeto ? PEDIDO[objeto.status] : 'Peça ao motorista'} onClick={() => setFolha('objeto')} test="viagem-objeto" />}
      <Bloco icon={ShieldAlert} cor="ambar" t="Contar um problema" s={relato ? 'Relato enviado' : 'Só o ELO recebe'} onClick={() => setFolha('seguranca')} test="viagem-seguranca" />
      <Bloco icon={Eye} cor="verde" t="O que o motorista vê" s={`Sobre ${nome}`} onClick={() => setFolha('ve')} test="viagem-ve" />
      <Bloco icon={Send} cor="azul" t="Mandar para a família" s="Horários por mensagem" onClick={() => void enviar()} test="viagem-enviar" />
    </div>
    <div className="mt-5 flex justify-center gap-7 text-[15px] font-semibold text-foreground/75"><button className="py-3" onClick={() => void guardar()} data-testid="viagem-ocultar">{v.oculta ? 'Voltar ao histórico' : 'Tirar do histórico'}</button><Link href="/ajuda" className="py-3">Ajuda</Link></div>

    {folha === 'nota' && <Nota atual={v.estrelas} motorista={v.van?.driverName.split(' ')[0]} onSalvar={n => marcar({ estrelas: n })} onClose={() => setFolha(null)} />}
    {(folha === 'objeto' || folha === 'seguranca') && <Pedir kind={folha} id={id} feitos={v.pedidos.filter(p => p.kind === folha)} onFeito={p => qc.setQueryData(['viagem', id], (x?: Info) => x && { ...x, pedidos: [p, ...x.pedidos] })} onClose={() => setFolha(null)} />}
    {folha === 've' && <Folha titulo="O que o motorista vê" onClose={() => setFolha(null)} test="folha-ve"><Ve v={v} nome={nome} onIr={p => { setFolha(null); go(p); }} /></Folha>}
    {aviso && <Avisinho key={aviso} onFim={() => setAviso('')}>{aviso === 'oculta' || aviso === 'mostrada' ? <>{aviso === 'oculta' ? 'Saiu do histórico' : 'Voltou ao histórico'}<button onClick={() => { setAviso(''); void marcar({ oculta: aviso !== 'oculta' }).catch(() => undefined); }} data-testid="desfazer">Desfazer</button></> : aviso}</Avisinho>}
  </div>;
}

function Nota({ atual, motorista, onSalvar, onClose }: { atual: number | null; motorista?: string; onSalvar: (n: number) => Promise<void>; onClose: () => void }) {
  const [n, setN] = useState(atual ?? 0), [busy, setBusy] = useState(false), [erro, setErro] = useState('');
  return <Folha titulo="Que nota você dá?" onClose={onClose} test="folha-nota">{fechar => <><p className="text-[16px] text-foreground/75">{motorista ? `A nota ajuda o ELO a acompanhar o transporte. ${motorista} não vê a sua.` : 'A nota ajuda o ELO a acompanhar o transporte.'}</p>
    <div className="est" role="radiogroup" aria-label="Nota">{[1, 2, 3, 4, 5].map(i => <button key={i} type="button" role="radio" aria-checked={n === i} aria-label={`${i} ${i === 1 ? 'estrela' : 'estrelas'}`} className={i <= n ? 'on' : ''} onClick={() => { tocar('toque'); setN(i); }} data-testid={`estrela-${i}`}><Star /></button>)}</div>
    {erro && <p className="mb-3 text-[15px] font-semibold text-destructive" role="alert">{erro}</p>}
    <button className="fol-b" disabled={!n || busy} onClick={async () => { setBusy(true); try { await onSalvar(n); tocar('sucesso'); fechar(); } catch (e) { setErro((e as Error).message); setBusy(false); } }} data-testid="nota-salvar">Salvar</button></>}</Folha>;
}

function Pedir({ kind, id, feitos, onFeito, onClose }: { kind: 'objeto' | 'seguranca'; id: number; feitos: Pedido[]; onFeito: (p: Pedido) => void; onClose: () => void }) {
  const obj = kind === 'objeto', [t, setT] = useState(''), [busy, setBusy] = useState(false), [erro, setErro] = useState(''), [foi, setFoi] = useState(false);
  const enviar = async () => { setBusy(true); setErro(''); try { onFeito(await api<Pedido>(`/viagens/${id}/pedido`, { method: 'POST', body: JSON.stringify({ kind, note: t }) })); tocar('sucesso'); setFoi(true); } catch (e) { setErro((e as Error).message); } finally { setBusy(false); } };
  return <Folha titulo={obj ? 'Esqueceu algo?' : 'Contar um problema'} onClose={onClose} test={`folha-${kind}`}>{fechar => foi ? <><p className="flex items-start gap-3 pb-6 text-[17px] leading-relaxed" data-testid="pedido-ok"><span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#0f8f80] text-white"><Check size={17} strokeWidth={3} /></span>{obj ? 'Pedido enviado. Você recebe um aviso quando o motorista responder.' : 'Relato enviado. A equipe do ELO usa os contatos da sua conta para falar com você.'}</p><button className="fol-b" onClick={() => fechar()}>Pronto</button></>
    : <><p className="mb-3 text-[16px] leading-relaxed text-foreground/75">{obj ? 'Diga o que ficou no transporte. O motorista vê o pedido no app dele.' : 'Conte o que aconteceu. Se alguém corre perigo agora, ligue primeiro para o 190.'}</p>
      {obj && feitos.map(p => <p key={p.id} className="mb-3 rounded-[16px] bg-foreground/[.06] px-4 py-3 text-[15px]"><b className="block font-semibold">{p.note}</b>{PEDIDO[p.status]}</p>)}
      <textarea value={t} onChange={e => setT(e.target.value)} maxLength={500} placeholder={obj ? 'Ex.: casaco azul da escola' : 'O que aconteceu?'} aria-label={obj ? 'O que ficou no transporte' : 'O que aconteceu'} data-testid="pedido-texto" />
      {erro && <p className="mt-2 text-[15px] font-semibold text-destructive" role="alert">{erro}</p>}
      {!obj && <a href="tel:190" className="fol-b claro mt-4">Ligar para o 190</a>}
      <button className="fol-b mt-3" disabled={t.trim().length < 3 || busy} onClick={() => void enviar()} data-testid="pedido-enviar">{busy ? 'Enviando…' : 'Enviar'}</button></>}</Folha>;
}

function Ve({ v, nome, onIr }: { v: Info; nome: string; onIr: (p: string) => void }) {
  const m = v.motoristaVe;
  if (!m.conectada) return <p className="pb-3 text-[16px] leading-relaxed text-foreground/80">{nome} não está em nenhum transporte agora. Nenhum motorista vê os dados.</p>;
  const lista: [string, boolean][] = [['Nome e foto', true], ['Endereço de casa, para montar a rota', m.casa], ['Alergias', m.ficha && m.alergias], ['Observações de saúde', m.ficha && m.observacoes], ['Telefone para ligar', m.ficha && m.telefone], [m.documentos ? `${m.documentos} ${m.documentos === 1 ? 'documento liberado' : 'documentos liberados'}` : 'Documentos', m.documentos > 0]];
  return <><div className="pb-5">{lista.map(([t, ok]) => <p key={t} className="flex items-center gap-3 border-b border-foreground/10 py-3 text-[16px] last:border-0"><span className="flex-1">{t}</span><b className={`text-[14.5px] font-semibold ${ok ? '' : 'text-foreground/55'}`}>{ok ? 'Vê' : 'Não vê'}</b></p>)}</div><button className="fol-b" onClick={() => onIr(m.documentos && !m.ficha ? `/criancas/${v.childId}?aba=documentos` : `/criancas/${v.childId}`)} data-testid="ve-mudar">Mudar o que ele vê</button></>;
}
