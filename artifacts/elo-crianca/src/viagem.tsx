import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useLocation, useParams } from 'wouter';
import type { Map as MlMap } from 'maplibre-gl';
import { ArrowRight, Baby, BusFront, Check, ChevronRight, CircleHelp, Eye, EyeOff, LockKeyhole, PackageSearch, Share2, ShieldAlert, Star, X } from 'lucide-react';
import { getListChildrenQueryKey, useListChildren } from '@workspace/api-client-react';
import { useVoltar } from '@/casca';
import { EmptyState, Skeleton } from '@/components/elo-ui';
import { Folha, TopoTela } from '@/folha';
import { meters } from '@/mapa';
import { tocar } from '@/som';
import { useDark } from '@/tema';
import { api, bahiaToday, Face, kidName, kmText, photoSrc, type Kid, type Place } from '@/trajeto';

export type Marcas = { sentidos: Record<string, 'ida' | 'volta'>; ocultas: number[]; notas: Record<string, number> };
type Leitura = { id: number; title: string; time: string; how: 'pulseira' | 'botao'; byName: string | null; lat: number | null; lng: number | null };
type Pedido = { id: number; kind: 'objeto' | 'seguranca'; note: string; status: string; answeredBy: string | null };
type Info = { id: number; childId: number; date: string; sentido: 'ida' | 'volta'; leituras: Leitura[]; path: [number, number][] | null; van: { driverName: string; driverPhotoUrl: string | null; model: string | null; plate: string | null } | null; casa: Place | null; escola: Place | null; estrelas: number | null; oculta: boolean; ocorrencias: { id: number; label: string; note: string; time: string }[]; pedidos: Pedido[]; motoristaVe: { conectada: boolean; casa: boolean; ficha: boolean; alergias: boolean; observacoes: boolean; telefone: boolean; documentos: number } };
type Ponto = { lat: number; lng: number };

export const nomeViagem = (s: 'ida' | 'volta') => (s === 'ida' ? 'Ida para a escola' : 'Volta para casa');
export const Estrelas = ({ n }: { n: number }) => <span className="est-m" role="img" aria-label={`${n} de 5 estrelas`}>{[1, 2, 3, 4, 5].map(i => <Star key={i} className={i <= n ? 'on' : ''} />)}</span>;

/** O caminho que a van fez com a criança. Sem o caminho gravado, ficam só os pontos que existem. */
function Mapa({ de, ate, path, solto = false }: { de: Ponto | null; ate: Ponto | null; path: [number, number][] | null; solto?: boolean }) {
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
        if (!path) return;
        m.addSource('cam', { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: path.map(([a, o]) => [o, a]) } } });
        for (const [id, w, c] of [['cam-b', 9, dark ? '#0b1f1e' : '#ffffff'], ['cam-l', 5, '#12a392']] as const) m.addLayer({ id, type: 'line', source: 'cam', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': c, 'line-width': w } });
      });
      for (const [p, c] of [[de, 'vi-p'], [ate, 'vi-p fim']] as const) if (p) { const el = document.createElement('div'); el.className = c; new ml.Marker({ element: el }).setLngLat([p.lng, p.lat]).addTo(m); }
    })().catch(() => undefined);
    return () => { dead = true; map?.remove(); };
  }, [dark, solto, de?.lat, de?.lng, ate?.lat, ate?.lng, path]); // eslint-disable-line react-hooks/exhaustive-deps
  return <div className="map-bg absolute inset-0"><div ref={box} className="h-full w-full" /></div>;
}

/** Linha com ícone. Com href ou onClick ela abre algo; sem os dois, só informa. */
export function Li({ icon: Icon, t, s, href, onClick, fim, perigo, test }: { icon: React.ElementType; t: string; s?: React.ReactNode; href?: string; onClick?: () => void; fim?: React.ReactNode; perigo?: boolean; test?: string }) {
  const dentro = <><Icon /><span><span><b>{t}</b>{s && <small>{s}</small>}</span>{fim}{(href || onClick) && !fim && <ChevronRight className="ir" />}</span></>, c = `li ${perigo ? 'perigo' : ''}`;
  return href ? <Link href={href} className={c} data-testid={test}>{dentro}</Link> : onClick ? <button type="button" className={c} onClick={onClick} data-testid={test}>{dentro}</button> : <div className={c} data-testid={test}>{dentro}</div>;
}
/** Recado curto no pé da tela, com desfazer quando faz sentido. */
export function Avisinho({ children, onFim }: { children: React.ReactNode; onFim: () => void }) { const f = useRef(onFim); f.current = onFim; useEffect(() => { const t = setTimeout(() => f.current(), 4000); return () => clearTimeout(t); }, []); return createPortal(<div className="avs" role="status">{children}</div>, document.body); }

const DATA = new Intl.DateTimeFormat('pt-BR', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const minutos = (a: string, b: string) => { const n = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)), m = n(b) - n(a); return m < 1 ? '' : m < 60 ? ` (${m} min)` : ` (${Math.floor(m / 60)}h${m % 60 ? String(m % 60).padStart(2, '0') : ''})`; };
const PEDIDO: Record<string, string> = { aberto: 'O motorista ainda não respondeu', achado: 'O motorista achou', nao_achado: 'Não está na van' };

export function ViagemPage() {
  const id = Number(useParams<{ id: string }>().id), voltar = useVoltar(), qc = useQueryClient(), [, go] = useLocation();
  const { data: kids } = useListChildren({ query: { queryKey: getListChildrenQueryKey() } });
  const { data: v, error } = useQuery({ queryKey: ['viagem', id], queryFn: () => api<Info>(`/viagens/${id}`), staleTime: 10_000, retry: 1 });
  const [folha, setFolha] = useState<'nota' | 'objeto' | 'seguranca' | 've' | null>(null), [grande, setGrande] = useState(false), [aviso, setAviso] = useState('');
  const topo = <TopoTela titulo="Informações da viagem" onFechar={voltar} />;
  if (error) return <div className="max-w-2xl">{topo}<div className="pt-6"><EmptyState title="Viagem não encontrada" text="Ela pode ter sido apagada junto com o cadastro da criança." action={<button className="pil" onClick={() => go('/rotina', { replace: true })}>Ver o histórico</button>} /></div></div>;
  if (!v) return <div className="max-w-2xl">{topo}<div className="space-y-4 pt-1"><Skeleton className="h-[186px] !rounded-[22px]" /><Skeleton className="h-24" /><Skeleton className="h-40" /></div></div>;
  const kid = (kids as Kid[] | undefined)?.find(k => k.id === v.childId), nome = kidName(kid) || 'Criança';
  const sobe = v.leituras.find(l => l.title.startsWith('Embarcou')), desce = v.leituras.find(l => l.title.startsWith('Desembarcou')), ida = v.sentido === 'ida';
  const [saida, chegada] = ida ? [v.casa, v.escola] : [v.escola, v.casa], [nSaida, nChegada] = ida ? ['Casa', 'Escola'] : ['Escola', 'Casa'];
  const s = sobe && desce ? { t: 'Concluída', c: 'ok' } : sobe ? (v.date === bahiaToday() ? { t: 'Na van agora', c: 'van' } : { t: 'Sem leitura na saída', c: 'falta' }) : { t: 'Sem leitura na entrada', c: 'falta' };
  // O endereço só aparece como lugar da leitura quando a posição confirma; sem posição, é o endereço previsto.
  const onde = (l: Leitura | undefined, previsto: Place | null, n: string) => {
    if (l?.lat != null && l.lng != null) {
      const p = l as Ponto, [perto, qual] = ([[v.casa, 'Casa'], [v.escola, 'Escola']] as [Place | null, string][]).filter(x => x[0]).map(x => [meters(p, x[0]!), x[1], x[0]!.label] as const).sort((a, b) => a[0] - b[0])[0] ?? [];
      if (perto === undefined) return n;
      return perto < 400 ? (qual === 'Casa' ? v.casa : v.escola)!.label : `A ${kmText(perto)} ${qual === 'Casa' ? 'de casa' : 'da escola'}`;
    }
    return previsto?.label ?? n;
  };
  const feita = (l: Leitura, verbo: string) => `${verbo} às ${l.time} • ${l.how === 'pulseira' ? 'pulseira lida' : 'registrado no botão'}${l.byName ? ` por ${l.byName.split(' ')[0]}` : ''}`;
  const de = sobe?.lat != null ? (sobe as Ponto) : saida, ate = desce?.lat != null ? (desce as Ponto) : chegada;
  const dia = DATA.format(new Date(`${v.date}T12:00:00Z`)).replace(/\./g, ''), horas = sobe && desce ? `${sobe.time} às ${desce.time}${minutos(sobe.time, desce.time)}` : v.leituras[0].time;
  const marcar = async (b: { estrelas?: number; oculta?: boolean }) => { const r = await api<{ estrelas: number | null; oculta: boolean }>(`/viagens/${id}`, { method: 'PUT', body: JSON.stringify(b) }); qc.setQueryData(['viagem', id], (x?: Info) => x && { ...x, ...r }); void qc.invalidateQueries({ queryKey: ['viagens'] }); };
  const ocultar = async () => { try { await marcar({ oculta: !v.oculta }); tocar('toque'); setAviso(v.oculta ? 'mostrada' : 'oculta'); } catch (e) { setAviso((e as Error).message); } };
  const texto = `${nome} • ${nomeViagem(ida ? 'ida' : 'volta')}, ${dia}. ${sobe ? `Subiu na van às ${sobe.time}. ` : ''}${desce ? `Desceu às ${desce.time}.` : ''}`.trim();
  const enviar = async () => { try { if (navigator.share) await navigator.share({ text: texto }); else { await navigator.clipboard.writeText(texto); setAviso('Copiado. Agora é só colar na conversa.'); } } catch { /* a pessoa fechou */ } };
  const objetos = v.pedidos.filter(p => p.kind === 'objeto');
  return <div className="max-w-2xl" data-testid="viagem">{topo}
    {de || ate ? <button type="button" className="vi-m mt-1" onClick={() => setGrande(true)} aria-label="Abrir o mapa da viagem" data-testid="viagem-mapa"><Mapa de={de} ate={ate} path={v.path} /></button>
      : <Link href="/enderecos" className="vi-m mt-1 !grid place-items-center px-8 text-center text-[16px] font-semibold"><span>Coloque a casa e a escola para ver o mapa das próximas viagens</span></Link>}
    {grande && createPortal(<div className="vi-g" role="dialog" aria-modal="true" aria-label="Mapa da viagem"><button className="fol-x" autoFocus onClick={() => setGrande(false)} onKeyDown={e => e.key === 'Escape' && setGrande(false)} aria-label="Fechar o mapa" data-testid="mapa-fechar"><X size={22} /></button><Mapa de={de} ate={ate} path={v.path} solto /></div>, document.body)}
    <div className="mt-5 flex items-start justify-between gap-5"><h1 className="text-[31px] font-bold leading-[1.08] tracking-[-.045em]">{nomeViagem(ida ? 'ida' : 'volta')}</h1>
      <span className="grid h-[88px] w-[88px] shrink-0 place-items-center overflow-hidden rounded-full bg-foreground/[.08] text-[32px] font-bold" data-testid="viagem-motorista">{v.van?.driverPhotoUrl ? <img src={photoSrc(v.van.driverPhotoUrl)} alt={v.van.driverName} className="h-full w-full object-cover" /> : v.van ? v.van.driverName.slice(0, 1).toUpperCase() : <BusFront size={38} strokeWidth={1.6} />}</span></div>
    <p className="mt-1 text-[16.5px] first-letter:uppercase">{dia} • <span className="tabular-nums">{horas}</span></p>
    {v.van && <p className="mt-0.5 text-[16px] text-foreground/75">Com {[v.van.driverName, v.van.model, v.van.plate].filter(Boolean).join(' • ')}</p>}
    <div className="mt-2.5"><span className={`tag ${s.c}`} data-testid="viagem-situacao">{s.t}</span></div>
    <button className="pil mt-4" onClick={() => void enviar()} data-testid="viagem-enviar"><Share2 size={18} />Compartilhar</button>
    <div className="mt-5"><div className="vi-l"><i /><span><b>{onde(sobe, saida, nSaida)}</b><small>{sobe ? feita(sobe, 'Subiu') : 'Sem leitura na entrada'}</small></span></div><div className="vi-l fim"><i /><span><b>{onde(desce, chegada, nChegada)}</b><small>{desce ? feita(desce, 'Desceu') : s.c === 'van' ? 'Ainda na van' : 'Sem leitura na saída'}</small></span></div></div>
    <div className="mt-2 border-t border-foreground/10">
      <Li icon={Baby} t={nome} s="Quem viajou" href={`/criancas/${v.childId}`} fim={<i className="shrink-0 not-italic"><Face kid={kid} size={38} /></i>} />
      {v.ocorrencias.length ? v.ocorrencias.map(o => <Li key={o.id} icon={ShieldAlert} t={o.label} s={[o.time, o.note].filter(Boolean).join(' • ')} href={`/ocorrencias?id=${o.id}`} />) : <Li icon={Check} t="Nenhuma ocorrência registrada" />}
      <Li icon={Star} t={v.estrelas ? 'Sua avaliação' : 'Avaliar esta viagem'} s={v.estrelas ? <Estrelas n={v.estrelas} /> : 'Sem avaliação'} onClick={() => setFolha('nota')} test="viagem-avaliar" />
      <Li icon={v.oculta ? Eye : EyeOff} t={v.oculta ? 'Mostrar esta viagem' : 'Ocultar esta viagem'} s={v.oculta ? 'Ela volta para o seu histórico' : 'Ela sai do seu histórico, não do das outras pessoas'} onClick={() => void ocultar()} test="viagem-ocultar" />
    </div>
    <h2 className="mb-1 mt-8 text-[23px] font-bold tracking-[-.035em]">Ajuda e segurança</h2>
    {v.motoristaVe.conectada || v.van ? <Li icon={PackageSearch} t="Achar objeto perdido" s={objetos[0] ? `${objetos[0].note}: ${(PEDIDO[objetos[0].status] ?? '').toLowerCase()}` : 'O motorista recebe o pedido e responde aqui'} onClick={() => setFolha('objeto')} test="viagem-objeto" /> : null}
    <Li icon={ShieldAlert} t="Relatar problema de segurança" s="Vai para a equipe do ELO. O motorista não vê." onClick={() => setFolha('seguranca')} test="viagem-seguranca" />
    <Link href="/ajuda" className="atd"><CircleHelp size={25} /><span>Ajuda do ELO</span><i><ArrowRight size={20} /></i></Link>
    <div className="mt-7 border-t border-foreground/10"><Li icon={LockKeyhole} t="O que o motorista vê" s="Os dados da criança que ele enxerga, e como mudar" onClick={() => setFolha('ve')} test="viagem-ve" /></div>

    {folha === 'nota' && <Nota atual={v.estrelas} motorista={v.van?.driverName.split(' ')[0]} onSalvar={n => marcar({ estrelas: n })} onClose={() => setFolha(null)} />}
    {(folha === 'objeto' || folha === 'seguranca') && <Pedir kind={folha} id={id} feitos={v.pedidos.filter(p => p.kind === folha)} onFeito={p => qc.setQueryData(['viagem', id], (x?: Info) => x && { ...x, pedidos: [p, ...x.pedidos] })} onClose={() => setFolha(null)} />}
    {folha === 've' && <Folha titulo="O que o motorista vê" onClose={() => setFolha(null)} test="folha-ve"><Ve v={v} nome={nome} onIr={p => { setFolha(null); go(p); }} /></Folha>}
    {aviso && <Avisinho key={aviso} onFim={() => setAviso('')}>{aviso === 'oculta' || aviso === 'mostrada' ? <>{aviso === 'oculta' ? 'Viagem oculta' : 'Viagem de volta no histórico'}<button onClick={() => { setAviso(''); void marcar({ oculta: aviso !== 'oculta' }).catch(() => undefined); }} data-testid="desfazer">Desfazer</button></> : aviso}</Avisinho>}
  </div>;
}

function Nota({ atual, motorista, onSalvar, onClose }: { atual: number | null; motorista?: string; onSalvar: (n: number) => Promise<void>; onClose: () => void }) {
  const [n, setN] = useState(atual ?? 0), [busy, setBusy] = useState(false), [erro, setErro] = useState('');
  return <Folha titulo="Como foi a viagem?" onClose={onClose} test="folha-nota">{fechar => <><p className="text-[16px] text-foreground/75">{motorista ? `A nota ajuda o ELO a acompanhar o transporte. ${motorista} não vê a sua.` : 'A nota ajuda o ELO a acompanhar o transporte.'}</p>
    <div className="est" role="radiogroup" aria-label="Nota">{[1, 2, 3, 4, 5].map(i => <button key={i} type="button" role="radio" aria-checked={n === i} aria-label={`${i} ${i === 1 ? 'estrela' : 'estrelas'}`} className={i <= n ? 'on' : ''} onClick={() => { tocar('toque'); setN(i); }} data-testid={`estrela-${i}`}><Star /></button>)}</div>
    {erro && <p className="mb-3 text-[15px] font-semibold text-destructive" role="alert">{erro}</p>}
    <button className="fol-b" disabled={!n || busy} onClick={async () => { setBusy(true); try { await onSalvar(n); tocar('sucesso'); fechar(); } catch (e) { setErro((e as Error).message); setBusy(false); } }} data-testid="nota-salvar">Salvar</button></>}</Folha>;
}

function Pedir({ kind, id, feitos, onFeito, onClose }: { kind: 'objeto' | 'seguranca'; id: number; feitos: Pedido[]; onFeito: (p: Pedido) => void; onClose: () => void }) {
  const obj = kind === 'objeto', [t, setT] = useState(''), [busy, setBusy] = useState(false), [erro, setErro] = useState(''), [foi, setFoi] = useState(false);
  const enviar = async () => { setBusy(true); setErro(''); try { onFeito(await api<Pedido>(`/viagens/${id}/pedido`, { method: 'POST', body: JSON.stringify({ kind, note: t }) })); tocar('sucesso'); setFoi(true); } catch (e) { setErro((e as Error).message); } finally { setBusy(false); } };
  return <Folha titulo={obj ? 'Objeto perdido' : 'Problema de segurança'} onClose={onClose} test={`folha-${kind}`}>{fechar => foi ? <><p className="flex items-start gap-3 pb-6 text-[17px] leading-relaxed" data-testid="pedido-ok"><span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#0f8f80] text-white"><Check size={17} strokeWidth={3} /></span>{obj ? 'Pedido enviado. Você recebe um aviso quando o motorista responder.' : 'Relato enviado. A equipe do ELO usa os contatos da sua conta para falar com você.'}</p><button className="fol-b" onClick={() => fechar()}>Pronto</button></>
    : <><p className="mb-3 text-[16px] leading-relaxed text-foreground/75">{obj ? 'Diga o que ficou na van. O motorista vê o pedido no app dele.' : 'Conte o que aconteceu. Se alguém corre perigo agora, ligue primeiro para o 190.'}</p>
      {obj && feitos.map(p => <p key={p.id} className="mb-3 rounded-[16px] bg-foreground/[.06] px-4 py-3 text-[15px]"><b className="block font-semibold">{p.note}</b>{PEDIDO[p.status]}</p>)}
      <textarea value={t} onChange={e => setT(e.target.value)} maxLength={500} placeholder={obj ? 'Ex.: casaco azul da escola' : 'O que aconteceu?'} aria-label={obj ? 'O que ficou na van' : 'O que aconteceu'} data-testid="pedido-texto" />
      {erro && <p className="mt-2 text-[15px] font-semibold text-destructive" role="alert">{erro}</p>}
      {!obj && <a href="tel:190" className="fol-b claro mt-4">Ligar para o 190</a>}
      <button className="fol-b mt-3" disabled={t.trim().length < 3 || busy} onClick={() => void enviar()} data-testid="pedido-enviar">{busy ? 'Enviando…' : 'Enviar'}</button></>}</Folha>;
}

function Ve({ v, nome, onIr }: { v: Info; nome: string; onIr: (p: string) => void }) {
  const m = v.motoristaVe;
  if (!m.conectada) return <p className="pb-3 text-[16px] leading-relaxed text-foreground/80">{nome} não está em nenhuma van agora. Nenhum motorista vê os dados.</p>;
  const lista: [string, boolean][] = [['Nome e foto', true], ['Endereço de casa, para montar a rota', m.casa], ['Alergias', m.ficha && m.alergias], ['Observações de saúde', m.ficha && m.observacoes], ['Telefone para ligar', m.ficha && m.telefone], [m.documentos ? `${m.documentos} ${m.documentos === 1 ? 'documento liberado' : 'documentos liberados'}` : 'Documentos', m.documentos > 0]];
  return <><div className="pb-5">{lista.map(([t, ok]) => <p key={t} className="flex items-center gap-3 border-b border-foreground/10 py-3 text-[16px] last:border-0"><span className="flex-1">{t}</span><b className={`text-[14.5px] font-semibold ${ok ? '' : 'text-foreground/55'}`}>{ok ? 'Vê' : 'Não vê'}</b></p>)}</div><button className="fol-b" onClick={() => onIr(m.documentos && !m.ficha ? `/criancas/${v.childId}?aba=documentos` : `/criancas/${v.childId}`)} data-testid="ve-mudar">Mudar o que ele vê</button></>;
}
