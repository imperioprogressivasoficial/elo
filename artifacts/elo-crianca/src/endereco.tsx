import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Map as MlMap } from 'maplibre-gl';
import { ArrowLeft, LocateFixed, MapPin, Search, X } from 'lucide-react';
import { Button } from '@/components/elo-ui';
import { tocar } from '@/som';
import { api, isDark, type Place } from '@/trajeto';

type Achado = { label: string; sub: string; full: string; lat: number; lng: number };

/** Mapa pequeno para acertar o portão: o pino fica parado e o mapa anda embaixo dele. */
function MapaPino({ at, onMove }: { at: { lat: number; lng: number }; onMove: (p: { lat: number; lng: number }) => void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let dead = false, map: MlMap | null = null;
    (async () => {
      const [ml, worker] = await Promise.all([import('maplibre-gl'), import('maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'), import('maplibre-gl/dist/maplibre-gl.css')]);
      if (dead || !box.current) return;
      ml.setWorkerUrl(worker.default);
      map = new ml.Map({ container: box.current, style: `https://tiles.openfreemap.org/styles/${isDark() ? 'dark' : 'positron'}`, center: [at.lng, at.lat], zoom: 16.6, attributionControl: false, dragRotate: false, pitchWithRotate: false });
      map.addControl(new ml.AttributionControl({ compact: true }), 'bottom-right');
      map.on('moveend', e => { if ((e as { originalEvent?: unknown }).originalEvent) { const c = map!.getCenter(); onMove({ lat: c.lat, lng: c.lng }); } });
    })().catch(() => undefined);
    return () => { dead = true; map?.remove(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <div className="map-bg absolute inset-0"><div ref={box} className="h-full w-full" /></div>;
}

/** Busca de endereço em tela cheia: a lista aparece enquanto a pessoa digita. Depois ela confere o ponto no mapa. */
export function BuscaEndereco({ titulo, dica, aqui = false, perto, onPick, onClose }: { titulo: string; dica: string; aqui?: boolean; perto?: Place | null; onPick: (p: { lat: number; lng: number; label: string }) => Promise<void>; onClose: () => void }) {
  const [q, setQ] = useState(''), [lista, setLista] = useState<Achado[] | null>(null), [busca, setBusca] = useState(false), [erro, setErro] = useState('');
  const [escolha, setEscolha] = useState<Achado | null>(null), [numero, setNumero] = useState(''), [salvando, setSalvando] = useState(false), [gps, setGps] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const bias = perto ? `&perto=${perto.lat.toFixed(4)},${perto.lng.toFixed(4)}` : '';
  useEffect(() => { const old = document.body.style.overflow; document.body.style.overflow = 'hidden'; const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', esc); return () => { document.body.style.overflow = old; window.removeEventListener('keydown', esc); }; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const texto = q.trim(); if (texto.length < 3) { setLista(null); setBusca(false); setErro(''); return; }
    const ctrl = new AbortController(); setBusca(true);
    const t = setTimeout(() => { api<Achado[]>(`/geocode?q=${encodeURIComponent(texto)}${bias}`, { signal: ctrl.signal }).then(r => { setLista(r); setErro(''); setBusca(false); }).catch(e => { if (ctrl.signal.aborted) return; setErro((e as Error).message); setBusca(false); }); }, 180);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [q, bias]);
  const escolher = (a: Achado) => { tocar('toque'); input.current?.blur(); setNumero(''); setErro(''); setEscolha(a); };
  const localizar = () => {
    if (!navigator.geolocation) { setErro('Este aparelho não tem localização.'); return; }
    setGps(true); setErro('');
    navigator.geolocation.getCurrentPosition(async p => { try { escolher(await api<Achado>(`/geocode/ponto?lat=${p.coords.latitude}&lng=${p.coords.longitude}`)); } catch (e) { setErro((e as Error).message); } finally { setGps(false); } }, () => { setGps(false); setErro('Permita o acesso à localização ou digite o endereço.'); }, { enableHighAccuracy: true, timeout: 15_000 });
  };
  const semNumero = !!escolha && aqui && !/\d/.test(escolha.label);
  const salvar = async () => {
    if (!escolha) return; setSalvando(true); setErro('');
    const rua = semNumero && numero.trim() ? `${escolha.label}, ${numero.trim()}` : escolha.label;
    try { await onPick({ lat: escolha.lat, lng: escolha.lng, label: [rua, escolha.sub].filter(Boolean).join(', ').slice(0, 120) }); tocar('sucesso'); } catch (e) { setErro((e as Error).message); setSalvando(false); }
  };
  return createPortal(<div className="end" role="dialog" aria-modal="true" aria-label={titulo} data-testid="busca-endereco">
    <div className="end-in pb-3 pt-[calc(env(safe-area-inset-top)+12px)]">
      <div className="mb-3 flex items-center gap-3"><button className="topo-bt" onClick={() => (escolha ? setEscolha(null) : onClose())} aria-label="Voltar" data-testid="end-voltar"><ArrowLeft size={22} /></button><h2 className="truncate text-[20px] font-bold tracking-[-.025em]">{escolha ? 'Confira no mapa' : titulo}</h2></div>
      {!escolha && <label className="end-q"><Search size={20} className="shrink-0" /><input ref={input} autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder={dica} autoComplete="off" autoCorrect="off" enterKeyHint="search" aria-label={dica} data-testid="input-place-search" />{q && <button type="button" className="grid h-10 w-10 place-items-center" onClick={() => { setQ(''); input.current?.focus(); }} aria-label="Limpar"><X size={19} /></button>}</label>}
    </div>
    {!escolha ? <div className="end-l"><div className="end-in">
      {aqui && <button className="end-h" onClick={localizar} disabled={gps} data-testid="end-aqui"><i><LocateFixed size={19} /></i><span><b>{gps ? 'Localizando…' : 'Usar minha localização'}</b></span></button>}
      {erro && <p className="py-4 text-[15px] font-semibold text-destructive" role="alert">{erro}</p>}
      {(lista ?? []).map(a => <button key={`${a.lat},${a.lng},${a.label}`} className="end-h" onClick={() => escolher(a)} data-testid="button-place-hit"><i><MapPin size={19} /></i><span className="min-w-0 flex-1"><b>{a.label}</b><small>{a.sub}</small></span></button>)}
      {busca && !lista && [0, 1, 2].map(i => <div key={i} className="end-h"><i className="skeleton" /><span className="flex-1"><span className="skeleton block h-4 w-2/3 rounded-md" /><span className="skeleton mt-2 block h-3 w-1/2 rounded-md" /></span></div>)}
      {lista && !lista.length && !busca && <p className="py-5 text-[15.5px] leading-relaxed text-muted-foreground" data-testid="end-nada">Não achei esse endereço. Tente só o nome da rua e o bairro, ou o CEP.</p>}
    </div></div>
      : <><div className="end-m"><MapaPino at={escolha} onMove={p => setEscolha(e => e && { ...e, ...p })} /><span className="pino"><svg width="44" height="54" viewBox="0 0 44 54" aria-hidden="true"><path d="M22 2C11.500 2 3 10.300 3 20.600 3 34 22 52 22 52s19-18 19-31.400C41 10.300 32.500 2 22 2Z" fill="#0b1f1e" stroke="#fff" strokeWidth="2.500" /><circle cx="22" cy="20.500" r="7" fill="#fff" /></svg></span></div>
        <div className="end-in space-y-3 pb-[calc(env(safe-area-inset-bottom)+18px)] pt-4">
          <div><p className="text-[19px] font-bold leading-tight tracking-[-.02em]" data-testid="end-escolha">{escolha.label}</p><p className="mt-0.5 text-[15px] text-muted-foreground">{escolha.sub || 'Arraste o mapa até o portão'}</p></div>
          {semNumero && <input value={numero} onChange={e => setNumero(e.target.value)} placeholder="Número" inputMode="numeric" aria-label="Número da casa" maxLength={12} className="w-full rounded-[16px] bg-foreground/[.06] px-4 py-3.5 text-[17px] outline-none focus:ring-2 focus:ring-[#0f9a88]" data-testid="end-numero" />}
          {erro && <p className="text-[15px] font-semibold text-destructive" role="alert">{erro}</p>}
          <p className="text-[14px] text-muted-foreground">Arraste o mapa se o ponto não estiver no portão.</p>
          <Button className="w-full !rounded-[16px] !py-4 !text-[17px]" onClick={() => void salvar()} disabled={salvando} data-testid="end-confirmar">{salvando ? 'Salvando…' : 'Confirmar'}</Button>
        </div></>}
  </div>, document.body);
}
