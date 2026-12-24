import { TabBar } from '@/components/tab-bar';
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'wouter';
import { BarChart3, Bus, Camera, Check, UserRound, Wallet, ChevronRight, FileText, GraduationCap, House, Keyboard, Nfc, QrCode, Route, TriangleAlert, X, Phone } from 'lucide-react';
import jsQR from 'jsqr';
import { Card, Logo } from '@/components/elo-ui';
import { api, Face, photoSrc, type Van } from '@/trajeto';
import type { SharedDoc } from '@/documentos';
import { KidSheet, telHref, type Ficha } from '@/ficha';
import { nfcSupported, useNfc } from '@/nfc';
import { registerExit, SCHOOL_KEY } from '@/escola';
import { PublicBand } from '@/achados';
import { AbsentBanner, absentNow, absentText, useAbsenceChanges, type Absent } from '@/faltas';
import { DriverLog, PedidosObjetos } from '@/ocorrencias';
import { DriverTeam } from '@/equipe';
import { ThemeSwitch } from '@/tema';
import { tocar } from '@/som';
import type { Fix } from '@/rota';
import './motorista.css';

const RotaPage = lazy(() => import('@/rota'));
const DriverSummary = lazy(() => import('@/motorista-abas').then(m => ({ default: m.DriverSummary })));
const DriverWallet = lazy(() => import('@/motorista-abas').then(m => ({ default: m.DriverWallet })));
const TABS = [['', 'Início', Bus], ['resumo', 'Resumo', BarChart3], ['carteira', 'Carteira', Wallet], ['conta', 'Conta', UserRound]] as const;

const readLocal = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
type BandEvent = { type: 'board' | 'alight'; time: string } | null;
type DriverKid = { id: number; name: string; photoUrl: string | null; last: BandEvent; documents?: SharedDoc[]; ficha?: Ficha | null; absent?: Absent | null; absentTomorrow?: Absent['period'] | null };
type ScanResult = { ok: boolean; repeated: boolean; type: 'board' | 'alight'; time: string; childId: number; name: string; photoUrl: string | null };
type Flash = { kind: 'ok'; result: ScanResult } | { kind: 'error'; message: string } | { kind: 'saved'; time: string };

type Detector = { detect: (source: CanvasImageSource) => Promise<{ rawValue: string }[]> };
type DetectorCtor = { new (options: { formats: string[] }): Detector; getSupportedFormats?: () => Promise<string[]> };

/** Som da leitura: um para certo, outro bem diferente para não reconhecida. */
const beep = (ok: boolean) => { tocar(ok ? 'leitura_ok' : 'leitura_erro'); };

/** Câmera traseira lendo QR Code: usa o leitor nativo do aparelho quando existe e o jsQR nos demais (iPhone). */
export function useQrCamera(onCode: (text: string) => void) {
  const video = useRef<HTMLVideoElement | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const timer = useRef<number | null>(null);
  const lastHit = useRef({ text: '', at: 0 });
  const [on, setOn] = useState(false);
  const [error, setError] = useState('');

  const stop = useCallback(() => {
    if (timer.current !== null) window.clearInterval(timer.current);
    timer.current = null;
    stream.current?.getTracks().forEach(track => track.stop());
    stream.current = null;
    setOn(false);
  }, []);

  const start = useCallback(async () => {
    setError('');
    if (!navigator.mediaDevices?.getUserMedia) { setError('Este aparelho não libera a câmera pelo navegador'); return; }
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } }, audio: false });
    } catch {
      setError('Permita o uso da câmera para ler as pulseiras');
      return;
    }
    setOn(true);
    const el = video.current;
    if (!el) return;
    el.srcObject = stream.current;
    await el.play().catch(() => undefined);
    const Native = (window as unknown as { BarcodeDetector?: DetectorCtor }).BarcodeDetector;
    let detector: Detector | null = null;
    if (Native) {
      const formats = (await Native.getSupportedFormats?.().catch(() => [])) ?? [];
      if (formats.includes('qr_code')) detector = new Native({ formats: ['qr_code'] });
    }
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    let busy = false;
    timer.current = window.setInterval(async () => {
      if (busy || !el.videoWidth) return;
      busy = true;
      try {
        let text = '';
        if (detector) {
          text = (await detector.detect(el))[0]?.rawValue ?? '';
        } else if (ctx) {
          const w = 480;
          const h = Math.round((el.videoHeight / el.videoWidth) * w);
          canvas.width = w;
          canvas.height = h;
          ctx.drawImage(el, 0, 0, w, h);
          text = jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' })?.data ?? '';
        }
        // A mesma pulseira na frente da câmera não conta duas vezes seguidas.
        if (text && (text !== lastHit.current.text || Date.now() - lastHit.current.at > 4000)) {
          lastHit.current = { text, at: Date.now() };
          onCode(text);
        }
      } catch { /* quadro ilegível */ }
      busy = false;
    }, 220);
  }, [onCode]);

  useEffect(() => stop, [stop]);
  return { video, on, error, start, stop };
}


type DriverInfo = { van: Van; sentido?: 'ida' | 'volta'; trusted?: boolean; role?: 'driver' | 'helper' | null; name?: string; badge?: string; isDemo?: boolean; children: DriverKid[] };

export function DriverPage() {
  const { code = '', aba = '' } = useParams<{ code: string; aba?: string }>();
  // O QR Code do painel traz a chave deste celular: guarda e tira do endereço.
  useState(() => {
    const k = new URLSearchParams(window.location.search).get('k');
    if (k) { try { localStorage.setItem(`elo.chave.${code.toUpperCase()}`, k); } catch { /* modo privado */ } window.history.replaceState(null, '', window.location.pathname); }
  });
  const [info, setInfo] = useState<DriverInfo | null>(null);
  const [error, setError] = useState('');
  const [sharing, setSharing] = useState(false);
  const [status, setStatus] = useState('Localização desligada');
  const [flash, setFlash] = useState<Flash | null>(null);
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState('');
  const [docsOf, setDocsOf] = useState<DriverKid | null>(null);
  // Rota dentro do app: usa a mesma leitura de GPS que os pais acompanham.
  const [nav, setNav] = useState(false);
  const back = useRef(false);
  const [fix, setFix] = useState<Fix | null>(null);
  const last = useRef(0);
  const watch = useRef<number | null>(null), pulso = useRef<number | undefined>(undefined);
  const wake = useRef<{ release: () => Promise<void> } | null>(null);
  const flashTimer = useRef<number | null>(null);

  useEffect(() => { const prev = document.title; document.title = 'ELO Transporte'; return () => { document.title = prev; }; }, []);
  const load = useCallback(() => api<DriverInfo>(`/driver/${code}`).then(setInfo).catch(e => setError((e as Error).message)), [code]);
  useEffect(() => { load(); const t = window.setInterval(load, 15_000); return () => window.clearInterval(t); }, [load]);

  const show = (next: Flash) => {
    setFlash(next);
    if (flashTimer.current !== null) window.clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => setFlash(null), next.kind === 'ok' ? 2600 : 3200);
  };

  const applyEvent = (childId: number, event: BandEvent) => setInfo(prev => prev && { ...prev, children: prev.children.map(kid => (kid.id === childId ? { ...kid, last: event } : kid)) });

  // Sem internet: a leitura fica guardada no celular, com o horário, e sobe quando a conexão volta.
  const queueKey = `elo.fila.${code}`;
  const readQueue = (): { code: string; at: string }[] => { try { return JSON.parse(localStorage.getItem(queueKey) || '[]'); } catch { return []; } };
  const [pending, setPending] = useState(() => readQueue().length);
  const [offline, setOffline] = useState(() => !navigator.onLine);
  const flushing = useRef(false);
  const flush = useCallback(async () => {
    if (flushing.current) return;
    flushing.current = true;
    try {
      let queue = readQueue();
      while (queue.length) {
        const item = queue[0];
        try { await api(`/driver/${code}/scan`, { method: 'POST', body: JSON.stringify(item) }); }
        catch (e) { if (e instanceof TypeError) break; /* erro da pulseira: descarta */ }
        queue = queue.slice(1);
        localStorage.setItem(queueKey, JSON.stringify(queue));
        setPending(queue.length);
      }
      if (!queue.length) load();
    } finally { flushing.current = false; }
  }, [code]);
  useEffect(() => {
    const on = () => { setOffline(false); flush(); };
    const off = () => setOffline(true);
    window.addEventListener('online', on); window.addEventListener('offline', off);
    const t = window.setInterval(() => { if (navigator.onLine && readQueue().length) flush(); }, 20_000);
    flush();
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); window.clearInterval(t); };
  }, [flush]);

  const scan = useCallback(async (text: string) => {
    try {
      const result = await api<ScanResult>(`/driver/${code}/scan`, { method: 'POST', body: JSON.stringify({ code: text }) });
      beep(true);
      applyEvent(result.childId, { type: result.type, time: result.time });
      show({ kind: 'ok', result });
      if (back.current) window.setTimeout(() => { if (back.current) { back.current = false; camera.stop(); setNav(true); } }, 1500);
    } catch (e) {
      if (e instanceof TypeError || !navigator.onLine) {
        const at = new Date();
        const queue = [...readQueue(), { code: text, at: at.toISOString() }];
        localStorage.setItem(queueKey, JSON.stringify(queue));
        setPending(queue.length); setOffline(true);
        beep(true);
        show({ kind: 'saved', time: at.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) });
        return;
      }
      beep(false);
      show({ kind: 'error', message: (e as Error).message || 'Não deu para ler esta pulseira' });
    }
  }, [code]);
  const camera = useQrCamera(scan);
  const nfc = useNfc(scan);
  const [hasNfc] = useState(nfcSupported);
  // QR Code ou NFC: o motorista troca aqui e o celular lembra. No iPhone quem lê o NFC é o próprio aparelho, que abre a página da pulseira.
  const [leitura, setLeitura] = useState<'qr' | 'nfc'>(() => { const v = readLocal('elo.leitura'); return v === 'qr' || v === 'nfc' ? v : nfcSupported() ? 'nfc' : 'qr'; });
  const ler = (modo: 'qr' | 'nfc') => {
    setLeitura(modo); try { localStorage.setItem('elo.leitura', modo); } catch { /* modo privado */ }
    if (modo === 'qr') { nfc.stop(); if (!camera.on) void camera.start(); } else { camera.stop(); if (hasNfc && !nfc.on) void nfc.start(); }
  };
  // Guarda o veículo neste celular: encostar o celular na pulseira (link /p/CÓDIGO) registra direto nesta van.
  useEffect(() => { if (info) try { localStorage.setItem('elo.motorista', code); } catch { /* modo privado */ } }, [info, code]);

  const stopGps = () => {
    if (watch.current !== null) navigator.geolocation.clearWatch(watch.current);
    window.clearInterval(pulso.current); watch.current = null; setSharing(false); setStatus('Localização desligada');
    wake.current?.release().catch(() => undefined); wake.current = null;
  };
  useEffect(() => stopGps, []);

  // Encerrar: antes de fechar a van, o app mostra quem ainda está a bordo. Ninguém fica esquecido.
  const [check, setCheck] = useState<null | { busy: boolean; warned?: string[] }>(null);
  const finishTrip = async () => {
    let list = info?.children ?? [];
    try { const fresh = await api<DriverInfo>(`/driver/${code}`); setInfo(fresh); list = fresh.children; } catch { /* usa a lista da tela */ }
    if (list.some(kid => kid.last?.type === 'board')) { setCheck({ busy: false }); return; }
    try { await api(`/driver/${code}/finish`, { method: 'POST', body: JSON.stringify({}) }); } catch { /* sem internet: encerra assim mesmo */ }
    stopGps();
  };
  const confirmFinish = async () => {
    setCheck(prev => prev && { ...prev, busy: true });
    try {
      const result = await api<{ onboard: { name: string }[] }>(`/driver/${code}/finish`, { method: 'POST', body: JSON.stringify({ confirm: true }) });
      stopGps();
      if (result.onboard.length) setCheck({ busy: false, warned: result.onboard.map(kid => kid.name) }); else setCheck(null);
    } catch (e) { setCheck({ busy: false }); show({ kind: 'error', message: (e as Error).message }); }
  };

  const acende = async () => { try { wake.current = await (navigator as unknown as { wakeLock?: { request: (t: string) => Promise<{ release: () => Promise<void> }> } }).wakeLock?.request('screen') ?? null; } catch { /* opcional */ } };
  // O celular solta a trava da tela quando o motorista sai do app: ao voltar com o trajeto aberto, acende de novo.
  useEffect(() => { if (!sharing) return; const volta = () => { if (!document.hidden) void acende(); }; document.addEventListener('visibilitychange', volta); return () => document.removeEventListener('visibilitychange', volta); }, [sharing]);

  // Ida ou volta fica guardado no servidor: a rota, os avisos e o mapa dos pais seguem o mesmo sentido.
  const sentido = info?.sentido ?? 'ida';
  const trocaSentido = async (novo: 'ida' | 'volta') => {
    setInfo(prev => prev && { ...prev, sentido: novo });
    try { await api(`/driver/${code}/sentido`, { method: 'POST', body: JSON.stringify({ sentido: novo }) }); } catch { /* sem internet: a rota envia de novo */ }
  };
  const startTrip = async () => {
    if (!navigator.geolocation) { setStatus('Este aparelho não tem GPS disponível'); return; }
    void trocaSentido(sentido);
    await acende();
    setSharing(true); setStatus('Procurando sinal de GPS…');
    let visto = 0, enviando = false, ultimo = { lat: 0, lng: 0 }, ponto: { lat: number; lng: number; heading: number | null; speed: number | null } | null = null;
    const manda = async (p: NonNullable<typeof ponto>) => {
      const { lat, lng, heading, speed } = p;
      // Andando, manda a cada segundo. Parado, a cada 5 s basta para os pais seguirem vendo ao vivo.
      const andou = Math.hypot(lat - ultimo.lat, lng - ultimo.lng) * 111_320 > 3;
      if (watch.current === null || enviando || Date.now() - last.current < (andou ? 900 : 5000)) return;
      last.current = Date.now(); enviando = true; ultimo = { lat, lng };
      try {
        await api(`/driver/${code}/location`, { method: 'POST', body: JSON.stringify({ lat, lng, heading, speed }), signal: AbortSignal.timeout?.(7000) });
        setStatus(`Pais acompanhando · ${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`);
      } catch { setStatus('Sem conexão. Tentando de novo…'); } finally { enviando = false; }
    };
    const envia = ({ coords: c }: GeolocationPosition) => { visto = Date.now(); ponto = { lat: c.latitude, lng: c.longitude, heading: c.heading, speed: c.speed }; setFix(ponto); void manda(ponto); };
    // Só para quando o motorista nega a localização. Demora ou falta de sinal (garagem, túnel, van parada) não encerra o trajeto.
    const falha = (e: GeolocationPositionError) => { if (e.code === e.PERMISSION_DENIED) { stopGps(); setStatus('Permita o acesso à localização para iniciar'); } else if (ponto && Date.now() - visto < 120_000) void manda({ ...ponto, speed: 0 }); else setStatus('Procurando sinal de GPS…'); };
    const gps = { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 };
    watch.current = navigator.geolocation.watchPosition(envia, falha, gps);
    // Parado, o celular pode ficar sem mandar posição nova: pede uma leitura a cada 10 s para os pais seguirem vendo ao vivo.
    pulso.current = window.setInterval(() => { if (Date.now() - last.current > 9_000) navigator.geolocation.getCurrentPosition(envia, falha, { ...gps, timeout: 8000 }); }, 10_000);
  };

  const manual = async (kid: DriverKid) => {
    const type = kid.last?.type === 'board' ? 'alight' : 'board';
    try {
      const result = await api<{ time: string }>(`/driver/${code}/events`, { method: 'POST', body: JSON.stringify({ childId: kid.id, type }) });
      applyEvent(kid.id, { type, time: result.time });
      show({ kind: 'ok', result: { ok: true, repeated: false, type, time: result.time, childId: kid.id, name: kid.name, photoUrl: kid.photoUrl } });
    } catch (e) { show({ kind: 'error', message: (e as Error).message }); }
  };

  const helper = info?.role === 'helper';
  const openRoute = () => { if (!sharing && !helper && !info?.isDemo) startTrip(); setNav(true); };
  // O auxiliar está no mesmo veículo: a rota dele usa o GPS do próprio celular, sem enviar nada.
  useEffect(() => {
    if (!nav || !helper || info?.isDemo || !navigator.geolocation) return;
    const id = navigator.geolocation.watchPosition(p => setFix({ lat: p.coords.latitude, lng: p.coords.longitude, heading: p.coords.heading, speed: p.coords.speed }), () => undefined, { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 });
    return () => navigator.geolocation.clearWatch(id);
  }, [nav, helper, info?.isDemo]);
  const kids = info?.children ?? [];
  const onboard = kids.filter(kid => kid.last?.type === 'board').length;
  // "Hoje não vai": quem os pais avisaram que falta neste trajeto sai da conta e vai para o fim da lista.
  const out = kids.filter(kid => absentNow(kid.absent) && kid.last?.type !== 'board');
  const going = kids.length - out.length;
  const ordered = [...kids.filter(kid => !out.includes(kid)), ...out];
  const changes = useAbsenceChanges(info ? kids : null, () => beep(true));
  const driverPhoto = photoSrc(info?.van.driverPhotoUrl);

  // Resumo, carteira e conta são do motorista. O auxiliar só lê as pulseiras. Trocar de aba não para o GPS nem o trajeto.
  const full = !!info && info.trusted !== false && !helper;
  const tab = full && TABS.some(([id]) => id === aba) ? aba : '';
  useEffect(() => { if (tab) { camera.stop(); nfc.stop(); } window.scrollTo({ top: 0 }); }, [tab]);
  const menu = <aside className="app-side"><div className="mb-6 px-2.5"><Logo label="Transporte" href={`/motorista/${code}`} alfa /></div>
    <nav aria-label="Transporte">{TABS.map(([id, label, Icon]) => <Link key={id} href={`/motorista/${code}${id ? `/${id}` : ''}`} className={`app-link ${tab === id ? 'on' : ''}`} aria-current={tab === id ? 'page' : undefined} data-testid={`top-${id || 'inicio'}`}><Icon size={20} />{label}</Link>)}</nav>
    <div className="mt-auto pt-6"><ThemeSwitch texto /></div></aside>;

  return <div className={`dr min-h-[100dvh] bg-background px-5 pt-[calc(env(safe-area-inset-top)+16px)] text-foreground ${full ? 'dr-full' : 'pb-10'}`}>
    <header className={`mx-auto mb-5 flex items-center justify-between gap-3 ${full ? 'dr-wide' : 'max-w-md'}`}><span className="logo-dr flex items-center gap-2"><Logo label="Transporte" href={`/motorista/${code}`} alfa /></span>{info && <span className="rounded-full bg-foreground/[.06] px-3 py-1.5 font-data text-[12px] font-semibold tracking-[.08em]">{info.van.code}</span>}</header>
    {full && menu}
    {full && <TabBar className="dr-tabs" label="Transporte" active={TABS.findIndex(([id]) => id === tab)} items={TABS.map(([id, label, Icon]) => ({ href: `/motorista/${code}${id ? `/${id}` : ''}`, label, test: `drv-${id || 'inicio'}`, icon: () => <Icon size={24} /> }))} />}
    {tab && sharing && <Link href={`/motorista/${code}`} className="dr-wide dr-on"><span className="live-dot h-2.5 w-2.5 rounded-full bg-[#30d158]" />Trajeto em andamento<ChevronRight size={17} className="ml-auto" /></Link>}
    {(tab === 'resumo' || tab === 'carteira') && info && <div className="pn dr-wide !min-h-0"><Suspense fallback={<div className="skeleton h-[50dvh] rounded-[22px]" />}>{tab === 'resumo' ? <DriverSummary code={code} /> : <DriverWallet code={code} driverName={info.van.driverName} />}</Suspense></div>}
    {tab === 'conta' && info && <div className="mx-auto max-w-md space-y-6"><DriverTeam code={code} badge={info.badge} demo={!!info.isDemo} photo={driverPhoto} onChanged={load} />
      <section><h2 className="mb-2 font-display text-[20px] font-bold">Código para os pais</h2><Card><p className="font-data text-[32px] font-bold leading-none tracking-[.14em]">{info.van.code}</p><p className="mt-2.5 text-[14.5px] text-muted-foreground">Os pais digitam no app para conectar a criança ao seu transporte.</p></Card></section>
      <section><h2 className="mb-2 font-display text-[20px] font-bold">Aparência</h2><ThemeSwitch texto /></section></div>}
    <div className={tab ? 'hidden' : 'mx-auto max-w-md space-y-5'}>
      {error && !info && <Card><p className="font-semibold">Link inválido</p><p className="mt-1 text-sm text-muted-foreground">{error}. Peça um novo link à empresa de transporte.</p></Card>}
      {info && <>
        <div className="flex items-center gap-3.5">
          {driverPhoto ? <img src={driverPhoto} alt="" className="driver-ph h-14 w-14 rounded-full object-cover" /> : <span className="grid h-14 w-14 place-items-center rounded-full bg-foreground/[.07] text-xl font-bold">{info.van.driverName.slice(0, 1)}</span>}
          <div className="min-w-0"><h1 className="truncate font-display text-[26px] font-bold leading-tight">Olá, {info.name ?? info.van.driverName}.</h1><p className="text-[14.5px] text-muted-foreground">{helper && <>Auxiliar de {info.van.driverName} · </>}<b className="text-foreground">{onboard} de {going}</b> a bordo agora</p></div>
        </div>

        {(offline || pending > 0) && <div className="flex items-center gap-3 rounded-[18px] bg-[#fff4dc] px-4 py-3 text-[#7a4b00] dark:bg-[#3a2a08] dark:text-[#ffd58a]" data-testid="offline-banner">
          <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${offline ? 'bg-[#e0a100]' : 'bg-[#1fbfa9] animate-pulse'}`} />
          <p className="text-[14px] font-semibold">{offline ? 'Sem internet. Pode continuar aproximando: as leituras ficam guardadas.' : 'Internet de volta. Enviando leituras guardadas…'}{pending > 0 && <span className="font-medium"> {pending} na fila.</span>}</p>
        </div>}
        <AbsentBanner out={out} changes={changes.list} onDismiss={changes.clear} />
        {!sharing && !helper && onboard > 0 && !check && <button onClick={() => setCheck({ busy: false })} className="flex w-full items-center gap-3 rounded-[18px] bg-[#ffe5e2] px-4 py-3 text-left text-[#8a1c12] dark:bg-[#3a1512] dark:text-[#ffb4aa]" data-testid="onboard-banner">
          <TriangleAlert size={20} className="shrink-0" />
          <span className="text-[14px] font-semibold">{onboard === 1 ? `${kids.find(kid => kid.last?.type === 'board')?.name} ainda consta a bordo.` : `${onboard} crianças ainda constam a bordo.`} Confira a van.</span>
        </button>}
        {info.trusted !== false && !helper && <button onClick={sharing ? finishTrip : startTrip} className={`trip-btn flex w-full items-center gap-3 rounded-[22px] px-5 py-4 text-left ${sharing ? 'trip-btn-on' : ''}`} data-testid="button-toggle-share">
          <span className={`h-3 w-3 shrink-0 rounded-full ${sharing ? 'live-dot bg-[#30d158]' : 'bg-white/70'}`} />
          <span className="min-w-0 flex-1"><strong className="block text-[17px] font-semibold">{sharing ? 'Trajeto em andamento' : 'Iniciar trajeto'}</strong><small className="block truncate text-[13px] opacity-80">{sharing ? status : 'Os pais veem você no mapa'}</small></span>
          <span className="shrink-0 rounded-full bg-white/20 px-3 py-1.5 text-[13px] font-semibold">{sharing ? 'Encerrar' : 'Começar'}</span>
        </button>}
        {info.trusted !== false && kids.length > 0 && <div className="leitura mb-5!" data-modo={sentido === 'volta' ? 'nfc' : 'qr'} role="group" aria-label="Sentido do trajeto">{(['ida', 'volta'] as const).map(s => <button key={s} type="button" aria-pressed={sentido === s} onClick={() => void trocaSentido(s)} data-testid={`sentido-${s}`}>{s === 'ida' ? <GraduationCap size={18} /> : <House size={18} />}{s === 'ida' ? 'Ida à escola' : 'Volta para casa'}</button>)}</div>}
        {info.trusted !== false && kids.length > 0 && <button onClick={openRoute} className="route-btn" data-testid="button-open-route"><span className="ic"><Route size={22} /></span><span className="min-w-0 flex-1"><strong>Abrir a rota</strong><small>Paradas em ordem, com voz</small></span><ChevronRight size={20} className="shrink-0 opacity-60" /></button>}

        {info.trusted === false ? <Card><p className="text-[17px] font-semibold" data-testid="driver-untrusted">Entre pelo QR Code</p><p className="mt-1 text-[15px] text-muted-foreground">Este celular ainda não foi liberado. Abra pelo QR Code ou pelo link que a empresa ou o motorista gerou para você.</p></Card> : <>
        <section>
          <div className="leitura" data-modo={leitura} role="group" aria-label="Como ler a pulseira">
            <button type="button" aria-pressed={leitura === 'qr'} onClick={() => ler('qr')} data-testid="leitura-qr"><QrCode size={18} />QR Code</button>
            <button type="button" aria-pressed={leitura === 'nfc'} onClick={() => ler('nfc')} data-testid="leitura-nfc"><Nfc size={18} />NFC</button>
          </div>
          <div className="scan-box" data-testid="scan-box">
            <video ref={camera.video} playsInline muted className={camera.on ? 'block' : 'hidden'} />
            {!camera.on && !nfc.on && !flash && <div className="scan-idle" aria-hidden="true"><span className="nfc-rings"><i /><i /><i />{leitura === 'nfc' ? <Nfc size={44} strokeWidth={1.8} /> : <QrCode size={44} strokeWidth={1.8} />}</span></div>}
            {camera.on && <span className="scan-frame" aria-hidden="true"><i /><i /><i /><i /><b className="scan-line" /></span>}
            {!camera.on && !nfc.on && !flash && (leitura === 'nfc' && !hasNfc
              ? <p className="scan-hint px-5" data-testid="nfc-iphone">Encoste o topo do celular na pulseira e toque no aviso que aparecer</p>
              : <div className="scan-ctas"><button onClick={() => ler(leitura)} className="scan-cta" data-testid={leitura === 'nfc' ? 'button-start-nfc' : 'button-start-scan'}>{leitura === 'nfc' ? <Nfc size={20} /> : <Camera size={20} />}{leitura === 'nfc' ? 'Ler por NFC' : 'Ler QR Code'}</button></div>)}
            {nfc.on && !camera.on && !flash && <div className="nfc-live" data-testid="nfc-live"><span className="nfc-rings" aria-hidden="true"><i /><i /><i /><Nfc size={30} /></span><strong>Encoste o celular na pulseira</strong><small>NFC ligado · aproxime uma atrás da outra</small><button onClick={nfc.stop} className="scan-close" aria-label="Desligar NFC"><X size={18} /></button></div>}
            {camera.on && <button onClick={camera.stop} className="scan-close" aria-label="Fechar câmera"><X size={18} /></button>}
            {camera.on && <p className="scan-hint">Aponte para o QR Code da pulseira</p>}
            {flash?.kind === 'ok' && <div className={`scan-flash ${flash.result.type === 'board' ? 'scan-flash-board' : 'scan-flash-alight'}`} data-testid="scan-flash">
              <span className="relative"><Face kid={{ id: flash.result.childId, name: flash.result.name, photoUrl: flash.result.photoUrl }} size={84} /><span className="scan-check"><Check size={18} strokeWidth={3.2} /></span></span>
              <strong>{flash.result.repeated ? `${flash.result.name} já registrado` : `${flash.result.name} ${flash.result.type === 'board' ? 'embarcou' : 'desembarcou'}`}</strong>
              <small>{flash.result.repeated ? `Leitura das ${flash.result.time}` : `${flash.result.time} · os pais já foram avisados`}</small>
            </div>}
            {flash?.kind === 'saved' && <div className="scan-flash scan-flash-saved" data-testid="scan-saved"><span className="grid h-16 w-16 place-items-center rounded-full bg-white/20"><Check size={30} strokeWidth={3} /></span><strong>Leitura guardada · {flash.time}</strong><small>Sem internet. Envia sozinha quando a conexão voltar.</small></div>}
            {flash?.kind === 'error' && <div className="scan-flash scan-flash-error" data-testid="scan-error"><span className="grid h-16 w-16 place-items-center rounded-full bg-white/20"><X size={30} strokeWidth={3} /></span><strong>{flash.message}</strong><small>Confira a pulseira e aproxime de novo</small></div>}
          </div>
          {(camera.error || nfc.error) && <p className="mt-2 text-[13.5px] font-medium text-destructive">{camera.error || nfc.error}</p>}
          <div className="mt-2.5 flex items-center justify-between gap-3 text-[13.5px] text-muted-foreground">
            <span className="flex items-center gap-1.5">{leitura === 'nfc' ? <Nfc size={15} /> : <QrCode size={15} />}Os pais sabem na hora</span>
            <button onClick={() => setTyping(v => !v)} className="flex shrink-0 items-center gap-1.5 font-semibold text-foreground" data-testid="button-type-code"><Keyboard size={15} />Digitar código</button>
          </div>
          {typing && <form className="mt-2.5 flex gap-2" onSubmit={e => { e.preventDefault(); if (typed.trim()) { scan(typed.trim()); setTyped(''); setTyping(false); } }}>
            <input value={typed} onChange={e => setTyped(e.target.value.toUpperCase())} placeholder="Código da pulseira" maxLength={20} className="min-w-0 flex-1 rounded-2xl border border-input bg-card px-4 py-3 font-data text-[15px] uppercase tracking-[.12em] outline-none focus:border-primary" data-testid="input-band-code" />
            <button className="rounded-2xl bg-foreground px-5 text-[15px] font-semibold text-background" data-testid="button-send-code">Registrar</button>
          </form>}
        </section>

        <section>
          <div className="mb-2 flex items-baseline justify-between"><h2 className="font-display text-[20px] font-bold">Alunos</h2><span className="text-[13.5px] text-muted-foreground">{out.length ? `${going} neste trajeto · ${out.length} ${out.length === 1 ? 'não vai' : 'não vão'}` : `${kids.length} no transporte`}</span></div>
          {kids.length === 0 ? <Card><p className="text-sm text-muted-foreground">Nenhuma criança conectada ainda. Os pais conectam usando o código <b className="font-data">{info.van.code}</b>.</p></Card>
            : <div className="group-ios">{ordered.map(kid => {
              const board = kid.last?.type === 'board';
              const absent = out.includes(kid);
              return <div key={kid.id} className={`flex items-center gap-3.5 px-4 py-3 ${absent ? 'falta-row' : ''}`} data-testid={`row-driver-kid-${kid.id}`}>
                <button type="button" onClick={() => setDocsOf(kid)} className="flex min-w-0 flex-1 items-center gap-3.5 text-left" aria-label={`Ficha de ${kid.name}`} data-testid={`button-ficha-${kid.id}`}><Face kid={kid} size={44} />
                <div className="min-w-0 flex-1"><p className="truncate text-[16px] font-semibold">{kid.name}</p>
                  {kid.ficha?.allergies && <p className="truncate text-[13px] font-semibold text-[#c0261a] dark:text-[#ffb4aa]" data-testid={`allergy-${kid.id}`}>Alergia: {kid.ficha.allergies}</p>}
                  {absent ? <p className="falta-tag" data-testid={`falta-kid-${kid.id}`}>{absentText(kid.absent!)}{kid.absent?.note ? ` · ${kid.absent.note}` : ''}</p> : <p className={`text-[13px] font-semibold ${board ? 'text-[#0f8f80]' : kid.last ? 'text-muted-foreground' : 'text-[#c27c0e]'}`}>{board ? `A bordo · ${kid.last?.time}` : kid.last ? `Desceu · ${kid.last.time}` : 'Aguardando'}</p>}
                  {!absent && kid.absent?.period === 'volta' && !board && <p className="falta-next">Na volta não vai</p>}{kid.absentTomorrow && <p className="falta-next">Amanhã não vai{kid.absentTomorrow === 'ida' ? ' na ida' : kid.absentTomorrow === 'volta' ? ' na volta' : ''}</p>}</div></button>
                {kid.ficha?.phone && <a href={telHref(kid.ficha.phone)} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#0f8f80] text-white" aria-label={`Ligar para o responsável de ${kid.name}`} data-testid={`call-${kid.id}`}><Phone size={17} /></a>}
                {!!kid.documents?.length && !kid.ficha?.phone && <button onClick={() => setDocsOf(kid)} className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#e9f8f6] text-[#0f8f80] dark:bg-[#12302d] dark:text-[#4fe0c9]" aria-label={`Documentos de ${kid.name}`} data-testid={`button-docs-${kid.id}`}><FileText size={16} /></button>}
                <button onClick={() => manual(kid)} className="shrink-0 rounded-full bg-foreground/[.06] px-3.5 py-2 text-[13px] font-semibold" data-testid={`button-manual-${kid.id}`}>{board ? 'Desceu' : 'Embarcou'}</button>
              </div>;
            })}</div>}
          <p className="mt-2.5 text-[12.5px] text-muted-foreground">Sem a pulseira à mão? Use o botão ao lado do nome. Toque no nome para ver a ficha e os documentos que os pais liberaram.</p>
        </section>
        <PedidosObjetos code={code} />
        <DriverLog code={code} kids={kids} />
        </>}
        {check && <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-3 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="check-title" data-testid="onboard-check">
          <div className="flex max-h-[calc(100dvh-24px)] w-full max-w-md flex-col rounded-[28px] bg-background p-5 shadow-2xl">
            {check.warned ? <>
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-[#ffe5e2] text-[#c0261a]"><TriangleAlert size={24} /></span>
              <h2 id="check-title" className="mt-3 font-display text-[22px] font-bold leading-tight">Trajeto encerrado</h2>
              <p className="mt-1.5 text-[15px] text-muted-foreground">Os pais de <b className="text-foreground">{check.warned.join(', ')}</b> foram avisados de que não houve desembarque registrado.</p>
              <button onClick={() => setCheck(null)} className="mt-5 w-full rounded-2xl bg-foreground py-3.5 text-[16px] font-semibold text-background" data-testid="button-check-close">Entendi</button>
            </> : <>
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-[#ffe5e2] text-[#c0261a]"><TriangleAlert size={24} /></span>
              <h2 id="check-title" className="mt-3 font-display text-[22px] font-bold leading-tight">{onboard ? 'Confira a van antes de encerrar' : 'Todos desceram'}</h2>
              <p className="mt-1.5 text-[15px] text-muted-foreground">{onboard ? 'Olhe os bancos, o fundo e o assoalho. Estas crianças embarcaram e ainda não desceram:' : 'Nenhuma criança a bordo. Pode encerrar o trajeto.'}</p>
              {onboard > 0 && <div className="group-ios mt-3 min-h-0 flex-1 !overflow-y-auto overscroll-contain" tabIndex={0} aria-label="Crianças a bordo">{kids.filter(kid => kid.last?.type === 'board').map(kid => <div key={kid.id} className="flex items-center gap-3 px-4 py-3" data-testid={`check-kid-${kid.id}`}>
                <Face kid={kid} size={40} />
                <div className="min-w-0 flex-1"><p className="truncate text-[16px] font-semibold">{kid.name}</p><p className="text-[13px] font-semibold text-[#c0261a]">A bordo desde {kid.last?.time}</p></div>
                <button onClick={() => manual(kid)} className="shrink-0 rounded-full bg-foreground px-3.5 py-2 text-[13px] font-semibold text-background" data-testid={`button-check-alight-${kid.id}`}>Desceu</button>
              </div>)}</div>}
              <button onClick={confirmFinish} disabled={check.busy} className={`mt-5 w-full shrink-0 rounded-2xl px-3 py-3.5 text-[15.5px] font-semibold leading-tight disabled:opacity-60 ${onboard ? 'bg-[#c0261a] text-white' : 'bg-foreground text-background'}`} data-testid="button-check-finish">{check.busy ? 'Encerrando…' : onboard ? 'Conferi a van. Encerrar e avisar os pais' : 'Encerrar trajeto'}</button>
              <button onClick={() => setCheck(null)} className="mt-2 w-full shrink-0 rounded-2xl py-3 text-[15px] font-semibold text-muted-foreground" data-testid="button-check-cancel">Voltar</button>
            </>}
          </div>
        </div>}
        {nav && <Suspense fallback={null}><RotaPage badge={info.badge} code={code} way={sentido} onWay={trocaSentido} fix={fix} kids={kids} scanning={flash?.kind === 'ok' ? `${flash.result.name} ${flash.result.type === 'board' ? 'embarcou' : 'desembarcou'}` : null} onManual={async id => { const kid = kids.find(k => k.id === id); if (kid) await manual(kid); }} onClose={() => { back.current = false; setNav(false); }} onScan={() => { back.current = true; setNav(false); window.scrollTo({ top: 0 }); ler(leitura); }} /></Suspense>}
        {docsOf && <KidSheet kid={docsOf} onClose={() => setDocsOf(null)} />}
      </>}
    </div>
  </div>;
}

/**
 * Link gravado no chip NFC e no QR da pulseira: /p/CÓDIGO. Quem encosta o celular decide o que acontece:
 * motorista (já abriu o link da van) registra embarque/desembarque; escola (abriu o acesso com saída liberada)
 * registra a saída; pais logados vinculam a pulseira à criança. Qualquer outro celular não vê dados da criança.
 */
type Tap = { kind: 'loading' } | { kind: 'ok'; result: ScanResult } | { kind: 'saved'; time: string } | { kind: 'error'; message: string; retry?: string } | { kind: 'public' }
  | { kind: 'school'; name: string; time: string; photoUrl: string | null; pickedUpBy: string | null }
  | { kind: 'parent'; kids: { id: number; name: string; has: boolean }[]; linked?: string };

export function BandTapPage() {
  const { code = '' } = useParams<{ code: string }>();
  const [van] = useState(() => readLocal('elo.motorista'));
  const [school] = useState(() => (van ? null : readLocal(SCHOOL_KEY)));
  const [state, setState] = useState<Tap>({ kind: 'loading' });
  const sent = useRef(false);
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    if (van) {
      api<ScanResult>(`/driver/${van}/scan`, { method: 'POST', body: JSON.stringify({ code }) })
        .then(result => { beep(true); setState({ kind: 'ok', result }); })
        .catch(e => {
          if (e instanceof TypeError || !navigator.onLine) {
            const at = new Date(); const key = `elo.fila.${van}`;
            try { const q = JSON.parse(localStorage.getItem(key) || '[]'); localStorage.setItem(key, JSON.stringify([...q, { code, at: at.toISOString() }])); } catch { /* sem espaço */ }
            beep(true); setState({ kind: 'saved', time: at.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) }); return;
          }
          beep(false); setState({ kind: 'error', message: (e as Error).message || 'Não deu para ler esta pulseira' });
        });
      return;
    }
    if (school) {
      registerExit(school, code, '')
        .then(r => { beep(true); setState({ kind: 'school', name: r.name, time: r.time, photoUrl: r.photoUrl, pickedUpBy: r.pickedUpBy }); })
        .catch(e => { beep(false); setState({ kind: 'error', message: (e as Error).message || 'Não deu para registrar a saída', retry: `/access/${school}` }); });
      return;
    }
    // Pais logados: a pulseira nova é vinculada aqui, sem digitar o código.
    api<{ id: number; name: string; preferredName?: string | null }[]>('/children')
      .then(async kids => {
        const bands = await Promise.all(kids.map(k => api<{ code: string }>(`/children/${k.id}/band`).catch(() => ({ code: '' }))));
        setState({ kind: 'parent', kids: kids.map((k, i) => ({ id: k.id, name: k.preferredName || k.name, has: bands[i].code === code.toUpperCase() })) });
      })
      .catch(() => setState({ kind: 'public' }));
  }, [van, school, code]);
  useEffect(() => { const prev = document.title; document.title = van ? 'ELO Transporte' : 'Pulseira ELO'; return () => { document.title = prev; }; }, [van]);

  const linkTo = async (id: number, name: string) => {
    try { await api(`/children/${id}/band/link`, { method: 'POST', body: JSON.stringify({ code }) }); setState(s => s.kind === 'parent' ? { ...s, linked: name, kids: s.kids.map(k => ({ ...k, has: k.id === id })) } : s); }
    catch (e) { setState({ kind: 'error', message: (e as Error).message }); }
  };

  return <div className="min-h-[100dvh] bg-background px-5 pb-10 pt-[calc(env(safe-area-inset-top)+16px)] text-foreground">
    <div className="mx-auto max-w-md space-y-5">
      <Logo label={van ? 'Transporte' : undefined} href={van ? `/motorista/${van}` : '/'} />
      {state.kind === 'loading' && <Card><p className="font-semibold">Lendo a pulseira…</p></Card>}
      {state.kind === 'ok' && <div className={`tap-card ${state.result.type === 'board' ? 'scan-flash-board' : 'scan-flash-alight'}`} data-testid="tap-ok">
        <span className="relative"><Face kid={{ id: state.result.childId, name: state.result.name, photoUrl: state.result.photoUrl }} size={96} /><span className="scan-check"><Check size={18} strokeWidth={3.2} /></span></span>
        <strong>{state.result.repeated ? `${state.result.name} já registrado` : `${state.result.name} ${state.result.type === 'board' ? 'embarcou' : 'desembarcou'}`}</strong>
        <small>{state.result.repeated ? `Leitura das ${state.result.time}` : `${state.result.time} · os pais já foram avisados`}</small>
      </div>}
      {state.kind === 'school' && <div className="tap-card scan-flash-board" data-testid="tap-school">
        <span className="relative"><Face kid={{ id: 0, name: state.name, photoUrl: state.photoUrl }} size={96} /><span className="scan-check"><Check size={18} strokeWidth={3.2} /></span></span>
        <strong>{state.name} saiu da escola</strong>
        <small>{state.time} · os pais já foram avisados</small>
      </div>}
      {state.kind === 'saved' && <div className="tap-card scan-flash-saved" data-testid="tap-saved"><strong>Leitura guardada · {state.time}</strong><small>Sem internet. Envia sozinha quando você abrir o ELO Transporte com conexão.</small></div>}
      {state.kind === 'error' && <div className="tap-card scan-flash-error" data-testid="tap-error"><strong>{state.message}</strong><small>Confira a pulseira e encoste de novo</small></div>}
      {state.kind === 'error' && state.retry && <a href={state.retry} className="flex w-full items-center justify-center rounded-[18px] bg-foreground px-5 py-4 text-[16px] font-semibold text-background">Abrir o acesso da escola</a>}
      {van && state.kind !== 'loading' && <a href={`/motorista/${van}`} className="flex w-full items-center justify-center gap-2 rounded-[18px] bg-foreground px-5 py-4 text-[16px] font-semibold text-background" data-testid="link-back-driver">Abrir ELO Transporte</a>}
      {state.kind === 'parent' && <Card data-testid="tap-parent">
        <span className="grid h-14 w-14 place-items-center rounded-full bg-[#e9f8f6] text-[#0f8f80] dark:bg-[#12302d] dark:text-[#4fe0c9]"><Nfc size={26} /></span>
        <h1 className="mt-4 font-display text-[24px] font-bold leading-tight">{state.linked ? `Pulseira de ${state.linked}` : state.kids.some(k => k.has) ? `Pulseira de ${state.kids.find(k => k.has)!.name}` : 'Pulseira nova'}</h1>
        <p className="mt-1 font-data text-[15px] tracking-[.16em] text-muted-foreground">{code.toUpperCase()}</p>
        {state.linked ? <p className="mt-3 text-[15px] font-semibold text-[#0f8f80]">Vinculada. A pulseira anterior deixou de valer.</p>
          : !state.kids.some(k => k.has) && <><p className="mt-3 text-[15px] text-muted-foreground">De quem é esta pulseira?</p>
            <div className="mt-3 space-y-2">{state.kids.map(k => <button key={k.id} onClick={() => linkTo(k.id, k.name)} className="flex w-full items-center justify-between rounded-2xl border border-border bg-card px-4 py-3.5 text-left text-[16px] font-semibold" data-testid={`tap-link-${k.id}`}>{k.name}<span className="text-[13px] font-semibold text-[#0f8f80]">Vincular</span></button>)}</div></>}
        <a href="/" className="mt-5 inline-flex font-semibold text-[#0f8f80] dark:text-[#4fe0c9]">Abrir o ELO</a>
      </Card>}
      {state.kind === 'public' && <PublicBand code={code} />}
    </div>
  </div>;
}
