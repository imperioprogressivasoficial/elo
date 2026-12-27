import { GaragemTela } from '@/garagem';
import { ReceberTela } from '@/motorista-receber';
import { BotoesMapa } from '@/giro';
import { TabBar } from '@/components/tab-bar';
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'wouter';
import { ArrowLeft, Check, ChevronRight, CircleAlert, GraduationCap, House, Navigation, Nfc, Route, TriangleAlert, UserRound, UsersRound, Wallet, X, Gift } from 'lucide-react';
import { useQrCamera } from '@/camera-qr';
import { Card, Logo } from '@/components/elo-ui';
import { api, bahiaToday, Face, photoSrc, semResposta, type Van } from '@/trajeto';
import type { SharedDoc } from '@/documentos';
import { KidSheet, type Busca, type Ficha } from '@/ficha';
import { nfcSupported, useNfc } from '@/nfc';
import { registerExit, SCHOOL_KEY } from '@/escola';
import { PublicBand } from '@/achados';
import { esquece, guarda, lembra } from '@/cofre';
import { comPrazo, criaFila } from '@/fila';
import { cadastraAparelho, esqueceAparelho, gpsDoApp, ouveApp } from '@/app-loja';
import { avisosDoMotorista, semAvisosDoMotorista } from '@/avisos';
import { AbsentBanner, absentNow, useAbsenceChanges, type Absent } from '@/faltas';
import { AcheiAlgo, AcheiBotao, Guardados, useGuardados } from '@/esquecido';
import { DriverLog, PedidosObjetos } from '@/ocorrencias';
import { saida } from '@/abertura';
import { Quadro } from '@/entrar';
import { useEquipe } from '@/equipe';
import { rostos3d } from '@/mapa3d';
import { CriaAcesso, esqueceAcesso } from '@/motorista-entrar';
import { Leitor } from '@/motorista-leitor';
import { AlunosTela, Anel, ContaTela, Peca, SegurancaTela, Titulo } from '@/motorista-telas';
import { Recado } from '@/recado';
import { ConvidarTela } from '@/convite-envio';
import { Folha } from '@/folha';
import { Obj } from '@/objetos';
import { ContaVerificada } from '@/conta-verificada';
import { MinhaNota } from '@/minha-nota';
import { Painel } from '@/motorista-painel';
import { PrimeiroDia, usePassos } from '@/primeiro-dia';
import { acaoDe, RotaLista } from '@/motorista-rota';
import { ChamaTrajetos, diaDaSemana, EscolheTrajeto, GerenciaTrajetos, nomeDoDia, type Trajeto } from '@/trajetos';
import { BotaoCamadas } from '@/camadas';
import { km, loadPlan, mins, prazoDaRota, type Plan } from '@/rota-dados';
import { ThemeSwitch } from '@/tema';
import { ContaAprovada, useEspera } from '@/selo';
import { tocar } from '@/som';
import type { Fix } from '@/rota';
import './motorista.css';

const RotaPage = lazy(() => import('@/rota'));
const DriverSummary = lazy(() => import('@/motorista-abas').then(m => ({ default: m.DriverSummary })));
const DriverWallet = lazy(() => import('@/motorista-abas').then(m => ({ default: m.DriverWallet })));
const MapaMotorista = lazy(() => import('@/motorista-mapa'));
const TABS = [['', 'Início', House], ['alunos', 'Alunos', UsersRound], ['carteira', 'Carteira', Wallet], ['conta', 'Conta', UserRound]] as const;
/** Telas que abrem por cima de uma aba, com o botão de voltar. */
const DENTRO: Record<string, '' | 'conta' | 'carteira'> = { convidar: '', ocorrencias: '', seguranca: '', numeros: 'conta', identidade: 'conta', nota: 'conta', garagem: 'conta', receber: 'carteira' };

const readLocal = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
export type BandEvent = { type: 'board' | 'alight'; time: string } | null;
export type DriverKid = { busca?: Busca[]; id: number; name: string; photoUrl: string | null; last: BandEvent; documents?: SharedDoc[]; ficha?: Ficha | null; absent?: Absent | null; absentTomorrow?: Absent['period'] | null; verified?: boolean; escola?: { key: string; label: string }; /** Não vai no trajeto de agora. */ fora?: boolean };
export type ScanResult = { ok: boolean; repeated: boolean; type: 'board' | 'alight'; time: string; childId: number; name: string; photoUrl: string | null };
export type Flash = { kind: 'ok'; result: ScanResult } | { kind: 'error'; message: string } | { kind: 'saved'; time: string };

/** Som da leitura: um para certo, outro bem diferente para não reconhecida. */
const beep = (ok: boolean) => { tocar(ok ? 'leitura_ok' : 'leitura_erro'); };



export type DriverInfo = { loginEmail?: string | null; fone?: string | null; plate?: string | null; model?: string | null; company?: boolean; /** Conta nova que ainda não foi aprovada: prepara tudo, mas não inicia. */ preso?: boolean; conta?: { rosto: boolean; veiculo: boolean; analise?: boolean }; van: Van; /** Onde o veículo dorme. Só o motorista vê. */ garagem?: { lat: number; lng: number; label: string } | null; sentido?: 'ida' | 'volta'; trajetos?: Trajeto[]; trajeto?: number | null; trajetoDia?: string | null; trusted?: boolean; role?: 'driver' | 'helper' | null; name?: string; badge?: string; isDemo?: boolean; children: DriverKid[] };

/** A fila de leituras deste veículo: a mesma para o leitor do app e para a página da pulseira (/p/CÓDIGO). */
type Lida = { code?: string; chip?: string; childId?: number; type?: 'board' | 'alight' };
const filas = new Map<string, ReturnType<typeof novaFila>>();
const semAcesso = (e: unknown) => { const { status, motivo } = e as { status?: number; motivo?: string }; return status === 401 || (status === 403 && motivo !== 'outra-van'); };
const novaFila = (code: string) => criaFila<Lida, ScanResult | { time: string }>(`elo.fila.${code}`, () => ({
  // `agora`: o servidor calcula há quanto tempo foi a leitura, mesmo com o relógio do celular errado.
  manda: (item, signal) => api(`/driver/${code}/${item.childId ? 'events' : 'scan'}`, { method: 'POST', body: JSON.stringify({ ...item, agora: new Date().toISOString() }), signal }),
  fica: e => semResposta(e) || semAcesso(e), acesso: semAcesso,
}));
const filaDaVan = (code: string) => { const c = code.toUpperCase(); let f = filas.get(c); if (!f) filas.set(c, f = novaFila(c)); return f; };
const toqueRecente = (chave: string) => { try { const t = JSON.parse(lembra(chave) ?? 'null') as { em: number; result: ScanResult } | null; return t && Date.now() - t.em < 90_000 ? t.result : null; } catch { return null; } };

export function DriverPage() {
  const { code = '', aba = '' } = useParams<{ code: string; aba?: string }>();
  // O QR Code do painel traz a chave deste celular: guarda e tira do endereço.
  useState(() => {
    const k = new URLSearchParams(window.location.search).get('k');
    if (k) { try { localStorage.setItem(`elo.chave.${code.toUpperCase()}`, k); } catch { /* modo privado */ } window.history.replaceState(null, '', window.location.pathname); }
  });
  const [, go] = useLocation();
  const [info, setInfo] = useState<DriverInfo | null>(null);
  useEspera(info?.van.code ?? '', !!info?.conta?.analise);
  const [error, setError] = useState('');
  const [sharing, setSharing] = useState(false);
  const [status, setStatus] = useState('Localização desligada');
  const [flash, setFlash] = useState<Flash | null>(null);
  const [lendo, setLendo] = useState(false), [ultimas, setUltimas] = useState<ScanResult[]>([]);
  const [docsOf, setDocsOf] = useState<DriverKid | null>(null);
  // Rota dentro do app: usa a mesma leitura de GPS que os pais acompanham.
  const [nav, setNav] = useState(false);
  const back = useRef(false), faltam = useRef(new Set<number>());
  const [fix, setFix] = useState<Fix | null>(null);
  const last = useRef(0);
  const watch = useRef<number | null>(null), pulso = useRef<number | undefined>(undefined);
  const wake = useRef<{ release: () => Promise<void> } | null>(null);
  const flashTimer = useRef<number | null>(null);

  useEffect(() => { const prev = document.title; document.title = 'ELO Motorista'; return () => { document.title = prev; }; }, []);
  const load = useCallback(() => api<DriverInfo>(`/driver/${code}`).then(d => { setInfo(d); setError(''); setSemRede(false); setOffline(false); }).catch(e => { if (semResposta(e)) setSemRede(true); else setError((e as Error).message); }), [code]);
  const [semRede, setSemRede] = useState(false);
  useEffect(() => { load(); const t = window.setInterval(load, semRede ? 4000 : 15_000); return () => window.clearInterval(t); }, [load, semRede]);

  const show = (next: Flash) => {
    setFlash(next);
    if (flashTimer.current !== null) window.clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => setFlash(null), next.kind === 'ok' ? 2600 : 3200);
  };

  const applyEvent = (childId: number, event: BandEvent) => setInfo(prev => prev && { ...prev, children: prev.children.map(kid => (kid.id === childId ? { ...kid, last: event } : kid)) });

  // Toda leitura fica guardada no celular, com o horário, e sobe na ordem. Sem internet, sobe quando a conexão volta.
  const fila = filaDaVan(code);
  const [pending, setPending] = useState(fila.quantas), [recusas, setRecusas] = useState(fila.recusas);
  const [offline, setOffline] = useState(() => !navigator.onLine);
  useEffect(() => fila.ouve(() => { setPending(fila.quantas()); setRecusas(fila.recusas()); }), [fila]);
  // Encerrou sem internet: o aviso de encerrar fica guardado e vai depois das leituras.
  const encerrar = `elo.encerrar.${code}`;
  const flush = useCallback(async () => {
    const tinha = fila.quantas(), tudo = await fila.envia();
    if (tudo && watch.current === null && lembra(encerrar)) {
      try { await api(`/driver/${code}/finish`, { method: 'POST', body: '{}' }); esquece(encerrar); }
      catch (e) { if (!semResposta(e)) { esquece(encerrar); if ((e as { status?: number }).status === 409) { await load(); setCheck({ busy: false }); } } }
    }
    if (tinha && tudo) void load();
    return tudo;
  }, [code, fila, load]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const on = () => { setOffline(false); void flush(); };
    const off = () => setOffline(true);
    window.addEventListener('online', on); window.addEventListener('offline', off);
    const t = window.setInterval(() => { if (navigator.onLine && (fila.quantas() || lembra(encerrar))) void flush(); }, 10_000);
    void flush();
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); window.clearInterval(t); };
  }, [flush]); // eslint-disable-line react-hooks/exhaustive-deps

  const guardada = (time: string) => { setOffline(true); beep(true); show({ kind: 'saved', time }); };
  const scan = useCallback(async (text: string, chip?: string) => {
    const f = await fila.entra({ code: text, chip });
    if (f.tipo === 'guardada') { guardada(f.hora); return; }
    if (f.tipo === 'recusada') { beep(false); show({ kind: 'error', message: f.erro.message || 'Não deu para ler esta pulseira' }); return; }
    const result = f.r as ScanResult;
    beep(true);
    applyEvent(result.childId, { type: result.type, time: result.time });
    show({ kind: 'ok', result }); setUltimas(l => [result, ...l.filter(x => x.childId !== result.childId || x.type !== result.type)].slice(0, 3));
    // Aberto pela rota: o leitor fica até ler todos os alunos daquela parada, e só então volta para o mapa.
    if (!result.repeated) faltam.current.delete(result.childId);
    if (back.current && !faltam.current.size) window.setTimeout(() => { if (back.current) { back.current = false; fechaLeitor(); setNav(true); } }, 1500);
  }, [code]);
  const camera = useQrCamera(scan);
  const nfc = useNfc(scan);
  const [hasNfc] = useState(nfcSupported);
  // QR Code ou NFC: o motorista troca aqui e o celular lembra. No iPhone quem lê o NFC é o próprio aparelho, que abre a página da pulseira.
  const [leitura, setLeitura] = useState<'qr' | 'nfc'>(() => { const v = readLocal('elo.leitura'); return v === 'qr' || v === 'nfc' ? v : nfcSupported() ? 'nfc' : 'qr'; });
  const ler = (modo: 'qr' | 'nfc') => {
    setLeitura(modo); try { localStorage.setItem('elo.leitura', modo); } catch { /* modo privado */ }
    // Durante o trajeto a aproximação continua ouvindo, mesmo com a câmera aberta.
    if (modo === 'qr') { if (watch.current === null) nfc.stop(); else if (hasNfc && !nfc.on) void nfc.start(); if (!camera.on) void camera.start(); } else { camera.stop(); if (hasNfc && !nfc.on) void nfc.start(); }
  };
  // Com o trajeto aberto o leitor de aproximação continua ligado: encostar o celular na pulseira registra sem sair da rota.
  const fechaLeitor = () => { camera.stop(); if (watch.current === null) nfc.stop(); else if (hasNfc && !nfc.on) void nfc.start(); setLendo(false); };
  // Guarda o veículo neste celular: encostar o celular na pulseira (link /p/CÓDIGO) registra direto nesta van.
  useEffect(() => { if (info && info.trusted !== false) try { localStorage.setItem('elo.motorista', code); } catch { /* modo privado */ } }, [info, code]);

  // Aberto pelo app da loja: o cartão do trajeto chega neste celular.
  const dono = !!info && info.trusted !== false && info.role !== 'helper';
  useEffect(() => { if (!dono) return; const f = () => void cadastraAparelho(`/api/driver/${code}/aparelho`, readLocal(`elo.chave.${code}`)); f(); return ouveApp(f); }, [dono, code]);

  const stopGps = () => {
    if (watch.current !== null) navigator.geolocation.clearWatch(watch.current);
    window.clearInterval(pulso.current); watch.current = null; setSharing(false); setStatus('Localização desligada');
    wake.current?.release().catch(() => undefined); wake.current = null;
  };
  useEffect(() => stopGps, []);
  // Encerrou em outra aba deste celular: esta também para de enviar.
  useEffect(() => { if (!sharing) return; const f = (e: StorageEvent) => { if (e.key === VIAGEM(code) && !e.newValue) { setNav(false); fechou(); } }; window.addEventListener('storage', f); return () => window.removeEventListener('storage', f); }, [sharing, code]); // eslint-disable-line react-hooks/exhaustive-deps

  // Encerrar: antes de fechar a van, o app mostra quem ainda está a bordo. Ninguém fica esquecido.
  const [check, setCheck] = useState<null | { busy: boolean; warned?: string[] }>(null);
  // Trajeto encerrado: um lembrete para olhar os bancos e avisar quem esqueceu algo.
  const [bancos, setBancos] = useState(false), [achei, setAchei] = useState(false);
  const fechando = useRef(false);
  const fechou = () => { esquece(VIAGEM(code)); nfc.stop(); stopGps(); setEscolheu(false); setPlan(null); void load().finally(() => setRefaz(n => n + 1)); };
  const finishTrip = async () => {
    if (fechando.current) return; fechando.current = true;
    try {
      // Leitura que ainda não subiu pode ser de alguém que embarcou: sobe antes de conferir quem está a bordo.
      if (!(await flush())) { setCheck({ busy: false }); return; }
      let list = info?.children ?? [];
      try { const fresh = await api<DriverInfo>(`/driver/${code}`, { signal: comPrazo(7000) }); setInfo(fresh); list = fresh.children; } catch { /* usa a lista da tela */ }
      if (list.some(kid => kid.last?.type === 'board')) { setCheck({ busy: false }); return; }
      try { await api(`/driver/${code}/finish`, { method: 'POST', body: '{}', signal: comPrazo(7000) }); }
      catch (e) {
        if (semResposta(e)) guarda(encerrar, '1');
        // Alguém embarcou por outro celular: o servidor não encerra e o app mostra quem é.
        else if ((e as { status?: number }).status === 409) { await load(); setCheck({ busy: false }); return; }
        else { show({ kind: 'error', message: (e as Error).message }); return; }
      }
      fechou(); setBancos(true);
    } finally { fechando.current = false; }
  };
  const confirmFinish = async () => {
    setCheck(prev => prev && { ...prev, busy: true });
    try {
      await flush();
      const result = await api<{ onboard: { name: string }[] }>(`/driver/${code}/finish`, { method: 'POST', body: JSON.stringify({ confirm: true }) });
      fechou();
      if (result.onboard.length) setCheck({ busy: false, warned: result.onboard.map(kid => kid.name) }); else { setCheck(null); setBancos(true); }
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
  // Com mais de um turno ou escola, o motorista escolhe o trajeto. A rota, os avisos e o mapa dos pais seguem só quem vai nele.
  const trajetos = info?.trajetos ?? [], atual = trajetos.find(t => t.id === info?.trajeto) ?? null, hoje = bahiaToday(), diaTrajeto = info?.trajetoDia ?? hoje;
  const doDia = trajetos.filter(t => t.dias.includes(diaDaSemana(diaTrajeto)) || t.id === atual?.id);
  const [montando, setMontando] = useState<null | 'lista' | 'novo' | number>(null);
  // O app abre sem trajeto: o motorista escolhe qual vai fazer e só depois inicia. Quem já está no meio de um volta direto para ele.
  const [escolheu, setEscolheu] = useState(false), [trocando, setTrocando] = useState(false);
  const comTrajeto = escolheu || sharing || info?.role === 'helper' || !!info?.children.some(kid => kid.last?.type === 'board');
  const escolheTrajeto = async (t: Trajeto) => {
    try { await api(`/driver/${code}/trajeto`, { method: 'POST', body: JSON.stringify({ id: t.id }) }); tocar('toque'); setPlan(null); await load(); setEscolheu(true); setTrocando(false); setRefaz(n => n + 1); return true; } catch (e) { show({ kind: 'error', message: (e as Error).message }); return false; }
  };
  const abrindo = useRef(false);
  const startTrip = async (retoma = false) => {
    if (!navigator.geolocation) { setStatus('Este aparelho não tem GPS disponível'); return; }
    if (watch.current !== null || abrindo.current) return;
    if (info?.preso) { tocar('toque'); if (info.conta?.analise) show({ kind: 'error', message: 'Você inicia o trajeto assim que o ELO aprovar sua conta. A resposta sai em até 2 dias.' }); else go(`/motorista/${code}/identidade`); return; }
    abrindo.current = true; esquece(encerrar);
    if (atual) void escolheTrajeto(atual); else void trocaSentido(sentido);
    await acende();
    setSharing(true); setStatus('Procurando sinal de GPS…'); lembraViagem(code); if (hasNfc && !nfc.on) void nfc.start();
    void avisosDoMotorista(code, readLocal(`elo.chave.${code}`)).catch(() => undefined).then(() => cadastraAparelho(`/api/driver/${code}/aparelho`, readLocal(`elo.chave.${code}`)));
    gpsDoApp(code, readLocal(`elo.chave.${code}`));
    // Só a primeira posição de quem tocou em iniciar abre o trajeto. As outras seguem o que já está aberto.
    let abre = !retoma, visto = 0, enviando = false, ultimo = { lat: 0, lng: 0 }, ponto: { lat: number; lng: number; heading: number | null; speed: number | null } | null = null, bom = 0;
    // Sem internet, o caminho fica guardado aqui e vai junto na próxima vez que der certo: os pais veem o trajeto sem buraco.
    let guardou: [number, number][] = [];
    const guarda = (lat: number, lng: number) => { const u = guardou.at(-1); if (u && Math.hypot(lat - u[0], lng - u[1]) * 111_320 < 25) return; guardou.push([+lat.toFixed(6), +lng.toFixed(6)]); if (guardou.length > 400) guardou = guardou.filter((_, i) => i % 2 === 0); };
    const manda = async (p: NonNullable<typeof ponto>) => {
      const { lat, lng, heading, speed } = p;
      // Andando, manda a cada segundo. Parado, a cada 5 s basta para os pais seguirem vendo ao vivo.
      const andou = Math.hypot(lat - ultimo.lat, lng - ultimo.lng) * 111_320 > 3;
      if (watch.current === null || enviando || Date.now() - last.current < (andou ? 900 : 5000)) return;
      last.current = Date.now(); enviando = true; ultimo = { lat, lng }; lembraViagem(code);
      try {
        const r = await api<{ fim?: boolean }>(`/driver/${code}/location`, { method: 'POST', body: JSON.stringify({ lat, lng, heading, speed, abre, ...(guardou.length && { guardados: guardou }) }), signal: AbortSignal.timeout?.(7000) }); guardou = []; setSemRede(false);
        if (r.fim && !abre) { esquece(VIAGEM(code)); setNav(false); fechou(); return; } if (!r.fim) abre = false;
        setStatus(`Pais acompanhando · ${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`);
      } catch (e) { if ((e as { motivo?: string }).motivo === 'verificacao') { esquece(VIAGEM(code)); stopGps(); show({ kind: 'error', message: (e as Error).message }); return; } guarda(lat, lng); setSemRede(true); setStatus('Sem internet. O caminho está sendo guardado'); } finally { enviando = false; }
    };
    const envia = ({ coords: c }: GeolocationPosition) => {
      // Leitura ruim (torre de celular, prédio alto) logo depois de uma boa joga a van para outra rua: fica a boa.
      const ruim = c.accuracy > 80; if (ruim && ponto && Date.now() - bom < 15_000) return; if (!ruim) bom = Date.now();
      visto = Date.now(); ponto = { lat: c.latitude, lng: c.longitude, heading: c.heading, speed: c.speed }; setFix(ponto); void manda(ponto); };
    // Só para quando o motorista nega a localização. Demora ou falta de sinal (garagem, túnel, van parada) não encerra o trajeto.
    const falha = (e: GeolocationPositionError) => { if (e.code === e.PERMISSION_DENIED) { esquece(VIAGEM(code)); stopGps(); setStatus('Permita o acesso à localização para iniciar'); } else if (ponto && Date.now() - visto < 120_000) void manda({ ...ponto, speed: 0 }); else setStatus('Procurando sinal de GPS…'); };
    const gps = { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 };
    watch.current = navigator.geolocation.watchPosition(envia, falha, gps); abrindo.current = false;
    // Parado, o celular pode ficar sem mandar posição nova: pede uma leitura a cada 10 s para os pais seguirem vendo ao vivo.
    pulso.current = window.setInterval(() => { if (Date.now() - last.current > 9_000) navigator.geolocation.getCurrentPosition(envia, falha, { ...gps, timeout: 8000 }); }, 10_000);
  };

  // Na rota, o botão diz o que registrar. Um segundo toque em "Embarcou" continua sendo embarque.
  const manual = async (kid: DriverKid, type: 'board' | 'alight' = kid.last?.type === 'board' ? 'alight' : 'board') => {
    const f = await fila.entra({ childId: kid.id, type });
    if (f.tipo === 'recusada') { show({ kind: 'error', message: f.erro.message }); return false; }
    if (f.tipo === 'guardada') { applyEvent(kid.id, { type, time: f.hora }); guardada(f.hora); return false; }
    applyEvent(kid.id, { type, time: f.r.time });
    show({ kind: 'ok', result: { ok: true, repeated: false, type, time: f.r.time, childId: kid.id, name: kid.name, photoUrl: kid.photoUrl } });
    return true;
  };
  const desfaz = async (childId: number) => { try { await api(`/driver/${code}/desfaz`, { method: 'POST', body: JSON.stringify({ childId }) }); await load(); setRefaz(n => n + 1); tocar('toque'); } catch (e) { show({ kind: 'error', message: (e as Error).message }); } };
  const avisaAtraso = (min: number) => api(`/driver/${code}/ocorrencias`, { method: 'POST', body: JSON.stringify({ kind: 'atraso', note: `Cerca de ${min} min de atraso` }) }).then(() => true, () => false);

  const helper = info?.role === 'helper';
  // A página recarregou no meio do trajeto (pulseira lida em outra tela, celular que fechou o app): ele continua sozinho, sem tocar em iniciar.
  const voltou = useRef(false);
  useEffect(() => {
    if (voltou.current || !dono || !info || info.isDemo) return; voltou.current = true;
    if (emViagem(code)) { setNav(lembra(`${VIAGEM(code)}.rota`) === '1'); void startTrip(true); }
  }, [dono, !!info]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (sharing) guarda(`${VIAGEM(code)}.rota`, nav ? '1' : ''); }, [sharing, nav, code]);
  const openRoute = () => { if (info?.preso && !sharing && !helper) { void startTrip(); return; } if (!sharing && !helper && !info?.isDemo) void startTrip(); setNav(true); };
  // O auxiliar está no mesmo veículo: a rota dele usa o GPS do próprio celular, sem enviar nada.
  useEffect(() => {
    if (!nav || !helper || info?.isDemo || !navigator.geolocation) return;
    const id = navigator.geolocation.watchPosition(p => setFix({ lat: p.coords.latitude, lng: p.coords.longitude, heading: p.coords.heading, speed: p.coords.speed }), () => undefined, { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 });
    return () => navigator.geolocation.clearWatch(id);
  }, [nav, helper, info?.isDemo]);
  const kids = info?.children ?? [];
  const onboard = kids.filter(kid => kid.last?.type === 'board').length, turma = kids.filter(kid => !kid.fora);
  // "Hoje não vai": quem os pais avisaram que falta neste trajeto sai da conta e vai para o fim da lista.
  const out = kids.filter(kid => absentNow(kid.absent, info?.sentido) && kid.last?.type !== 'board');
  const going = turma.length - turma.filter(kid => out.includes(kid)).length;
  const ordered = [...kids.filter(kid => !out.includes(kid)), ...out].sort((a, b) => Number(!!a.fora) - Number(!!b.fora));
  const changes = useAbsenceChanges(info ? kids : null, () => beep(true));
  const driverPhoto = photoSrc(info?.van.driverPhotoUrl);

  // Carteira e conta são do motorista. O auxiliar lê as pulseiras e vê os alunos. Trocar de aba não para o GPS nem o trajeto.
  const dentro = !!info && info.trusted !== false, full = dentro && !helper;
  const abas = full ? TABS : TABS.slice(0, 2), pode = full ? [...TABS.map(([id]) => id as string), ...Object.keys(DENTRO)] : ['', 'alunos', 'ocorrencias', 'convidar'];
  const tab = dentro && pode.includes(aba) ? aba : '', ativa = tab in DENTRO ? DENTRO[tab] : tab, base = `/motorista/${code}`;
  useEffect(() => { if (tab) fechaLeitor(); window.scrollTo({ top: 0 }); }, [tab]); // eslint-disable-line react-hooks/exhaustive-deps
  const equipe = useEquipe(code, full);

  // Ganhos do mês no topo. O olho esconde os valores e o celular lembra.
  const [oculto, setOculto] = useState(() => readLocal('elo.saldo') === '0');
  const trocaOculto = () => setOculto(o => { try { localStorage.setItem('elo.saldo', o ? '1' : '0'); } catch { /* modo privado */ } return !o; });

  // Paradas do trajeto escolhido, para o mapa e o cartão do Início. Refaz quando alguém embarca, desce ou falta.
  const [foco, setFoco] = useState<{ key: string; n: number } | null>(null);
  const [plan, setPlan] = useState<Plan | null>(null), [refaz, setRefaz] = useState(0), [fixado, setFixado] = useState(false), sig = kids.map(k => `${k.id}${k.last?.type ?? '-'}${k.absent?.period ?? ''}${k.fora ? 'f' : ''}`).join(), posicao = useRef(fix); posicao.current = fix;
  useEffect(() => {
    if (!dentro || tab || nav || !kids.length || !comTrajeto) return; let vale = true;
    const busca = () => { if (!document.hidden) loadPlan(code, { lat: posicao.current?.lat, lng: posicao.current?.lng, sentido }).then(p => { if (vale) setPlan(p); }).catch(() => undefined); };
    busca(); const t = window.setInterval(busca, sharing ? 45_000 : 90_000); return () => { vale = false; window.clearInterval(t); };
  }, [dentro, tab, nav, sig, sentido, info?.trajeto, sharing, code, !!fix, refaz, comTrajeto]); // eslint-disable-line react-hooks/exhaustive-deps

  // Se o motorista já liberou a localização, o mapa parte de onde ele está. Sem liberar, não pergunta nada antes de iniciar.
  useEffect(() => {
    if (!dentro || tab || sharing || nav || !navigator.geolocation) return; let id = 0, fim = false;
    const segue = () => { if (fim || id) return; id = navigator.geolocation.watchPosition(({ coords: c }) => setFix(f => (f && Math.abs(f.lat - c.latitude) + Math.abs(f.lng - c.longitude) < 0.0003 ? f : { lat: c.latitude, lng: c.longitude, heading: c.heading, speed: c.speed })), () => undefined, { maximumAge: 30_000, timeout: 20_000 }); };
    navigator.permissions?.query({ name: 'geolocation' }).then(p => { if (p.state === 'granted' || fixado) segue(); }).catch(() => { if (fixado) segue(); });
    return () => { fim = true; if (id) navigator.geolocation.clearWatch(id); };
  }, [dentro, tab, sharing, nav, fixado]);
  // Antes de iniciar, só pergunta a localização se o motorista pedir a rota de onde ele está.
  const usaLocal = () => navigator.geolocation?.getCurrentPosition(({ coords: c }) => { setFix({ lat: c.latitude, lng: c.longitude, heading: c.heading, speed: c.speed }); setFixado(true); }, () => show({ kind: 'error', message: 'Libere a localização do ELO nos ajustes do celular.' }), { enableHighAccuracy: true, timeout: 12_000 });
  const guardados = useGuardados(code, dentro);
  const passos = usePassos(code, full && !info?.isDemo, `${tab}|${kids.length}|${trajetos.length}|${onboard}`);
  // Pedidos de objeto esquecido aparecem como número em Ocorrências.
  const [achados, setAchados] = useState(0);
  useEffect(() => { if (!dentro || tab) return; const v = () => { api<{ items: unknown[] }>(`/driver/${code}/pedidos`).then(r => setAchados(r.items.length)).catch(() => undefined); }; v(); const t = window.setInterval(v, 60_000); return () => window.clearInterval(t); }, [dentro, tab, code]);

  const [depois, setDepois] = useState(() => { try { return sessionStorage.getItem('elo.acesso.depois') === '1'; } catch { return false; } });
  // Com criança a bordo ninguém sai da conta: antes o app mostra quem falta descer.
  const sair = async () => { if (!(await flush()) || onboard > 0) { setCheck({ busy: false }); return; } await saida(async () => { stopGps(); await esqueceAparelho(); await semAvisosDoMotorista(code, readLocal(`elo.chave.${code}`)).catch(() => undefined); if (sharing) await api(`/driver/${code}/finish`, { method: 'POST', body: JSON.stringify({}) }).catch(() => undefined); esqueceAcesso(code.toUpperCase()); go('/motorista'); }); };
  const abreLeitor = () => { setLendo(true); };
  const confere = () => { setCheck({ busy: false }); };

  if (error && !info) return <Quadro selo="Motorista" foto="/inicio/foto-na-van.webp" frase="Sua van, organizada." titulo="Não achamos esse transporte" texto={`${error}. Entre com seu e-mail e senha.`}><Link href="/motorista" onClick={() => esqueceAcesso(code.toUpperCase())} className="fol-b mt-7">Entrar</Link></Quadro>;
  if (info?.trusted === false) return <Quadro selo="Motorista" foto="/inicio/foto-na-van.webp" frase="Sua van, organizada." titulo="Entre no seu transporte" texto="Este celular ainda não está liberado para este transporte."><div className="mt-7" data-testid="driver-untrusted"><Link href="/motorista" onClick={() => esqueceAcesso(code.toUpperCase())} className="fol-b" data-testid="ir-login">Entrar com e-mail e senha</Link><p className="mt-5 text-[15px] leading-relaxed text-foreground/75">Ainda não criou a senha? Abra pelo QR Code ou pelo link que você recebeu.</p></div></Quadro>;
  if (full && !info!.loginEmail && !info!.isDemo && !depois && !sharing && onboard === 0) return <CriaAcesso code={code.toUpperCase()} nome={info!.van.driverName} onFeito={() => void load()} onDepois={() => { try { sessionStorage.setItem('elo.acesso.depois', '1'); } catch { /* modo privado */ } setDepois(true); }} />;
  if (!info) return <div className="dv-carrega"><Logo label="Motorista" alfa semLink />{semRede && <p role="status">Sem internet. Tentando de novo…</p>}</div>;

  const largaTrajeto = () => { setEscolheu(false); setPlan(null); };
  const prox = plan?.stops[0], hora = new Date().getHours(), oi = hora < 12 ? 'Bom dia' : hora < 18 ? 'Boa tarde' : 'Boa noite', nome = (info.name ?? info.van.driverName).split(' ')[0];
  const van = fix ?? (sharing && info.van.lat != null && info.van.lng != null ? { lat: info.van.lat, lng: info.van.lng, heading: info.van.heading } : plan?.start ?? (info.van.lat != null && info.van.lng != null ? { lat: info.van.lat, lng: info.van.lng, heading: info.van.heading } : null));
  const acao = prox ? acaoDe(prox) : '';
  const prazo = prazoDaRota(plan, sharing);
  // Enquanto falta preparar algo, a lista do primeiro dia vem na frente; quando só falta rodar, a escolha do trajeto é que manda.
  const preparando = !!passos && passos.passos.some(p => p.id !== 'viagem' && (p.estado === 'falta' || p.estado === 'refazer'));
  const guia = passos && !sharing ? <PrimeiroDia p={passos} base={base} onTrajeto={() => setMontando('novo')} /> : null;
  const alertas = <>
    {(offline || pending > 0) && <div className="flex items-center gap-3 rounded-[20px] bg-[#fff4dc] px-4 py-3.5 text-[#7a4b00] dark:bg-[#3a2a08] dark:text-[#ffd58a]" data-testid="offline-banner"><span className={`h-2.5 w-2.5 shrink-0 rounded-full ${offline ? 'bg-[#e0a100]' : 'bg-[#1fbfa9] animate-pulse'}`} /><p className="text-[14.5px] font-semibold">{offline ? 'Sem internet. Pode continuar aproximando: as leituras ficam guardadas.' : 'Internet de volta. Enviando leituras guardadas…'}{pending > 0 && <span className="font-medium"> {pending} na fila.</span>}</p></div>}
    {recusas.length > 0 && <div className="flex items-start gap-3 rounded-[20px] bg-[#ffe5e2] px-4 py-3.5 text-[#8a1c12] dark:bg-[#3a1512] dark:text-[#ffb4aa]" role="status" data-testid="leituras-recusadas"><TriangleAlert size={20} className="mt-0.5 shrink-0" /><div className="min-w-0 flex-1 text-[14.5px] font-semibold">{recusas.slice(-3).map((r, i) => <p key={i}>Leitura das {r.hora} não foi aceita: {r.motivo}</p>)}{recusas.length > 3 && <p>E mais {recusas.length - 3}.</p>}</div><button onClick={fila.esqueceRecusas} aria-label="Fechar" className="shrink-0"><X size={19} /></button></div>}
    {!sharing && !helper && !info.isDemo && <Recado url={`/driver/${info.van.code}/recados`} />}
    <AbsentBanner out={out.filter(k => !k.fora)} changes={changes.list} onDismiss={changes.clear} />
    {!sharing && !helper && onboard > 0 && !check && <button onClick={confere} className="flex w-full items-center gap-3 rounded-[20px] bg-[#ffe5e2] px-4 py-3.5 text-left text-[#8a1c12] dark:bg-[#3a1512] dark:text-[#ffb4aa]" data-testid="onboard-banner"><TriangleAlert size={20} className="shrink-0" /><span className="text-[14.5px] font-semibold">{onboard === 1 ? `${kids.find(kid => kid.last?.type === 'board')?.name} ainda consta a bordo.` : `${onboard} crianças ainda constam a bordo.`} Confira o transporte.</span></button>}
    {!sharing && !helper && !info.isDemo && info.van.verified && <ContaAprovada code={info.van.code} />}
    {!sharing && !helper && !info.isDemo && info.conta && !info.van.verified && !passos && <Link href={`${base}/identidade`} className="dv-nv" data-testid="aviso-nao-verificada"><CircleAlert size={20} /><span><b>{info.conta.analise ? 'Conta em análise' : 'Conta não verificada'}</b><small>{info.conta.analise ? 'O ELO responde em até 2 dias' : info.conta.rosto ? 'Falta cadastrar o veículo' : info.conta.veiculo ? 'Falta verificar o seu rosto' : 'Verifique seu rosto e seu veículo'}</small></span><ChevronRight size={19} /></Link>}</>;

  return <div className={`dr dv text-foreground ${tab ? 'dv-pag' : 'dv-casa'}`}>
    <aside className="app-side"><div className="mb-6 px-2.5"><Logo label="Motorista" href={base} alfa /></div>
      <nav aria-label="Motorista">{abas.map(([id, label, Icon]) => <Link key={id} href={`${base}${id ? `/${id}` : ''}`} className={`app-link ${ativa === id ? 'on' : ''}`} aria-current={ativa === id ? 'page' : undefined} data-testid={`top-${id || 'inicio'}`}><Icon size={20} />{label}</Link>)}</nav><div className="mt-auto pt-6"><ThemeSwitch texto /></div></aside>
    <TabBar className="dr-tabs" label="Motorista" active={abas.findIndex(([id]) => id === ativa)} items={abas.map(([id, label, Icon]) => ({ href: `${base}${id ? `/${id}` : ''}`, label, test: `drv-${id || 'inicio'}`, icon: () => <Icon size={24} /> }))} />

    {tab && <header className="dv-topo">{tab in DENTRO ? <Link href={`${base}${DENTRO[tab] ? `/${DENTRO[tab]}` : ''}`} className="topo-bt" aria-label="Voltar" data-testid="dv-voltar"><ArrowLeft size={21} /></Link> : <span className="dv-marca"><Logo label="Motorista" href={base} alfa /></span>}<span className="flex-1" />{sharing && <Link href={base} className="dv-aovivo"><i />Em trajeto</Link>}{tab !== 'convidar' && <Link href={`${base}/convidar`} className="topo-bt dv-pres" aria-label="Convidar famílias" data-testid="abrir-convite"><Gift size={20} /></Link>}<span className="dv-tema"><ThemeSwitch /></span></header>}
    {tab === 'convidar' && <ConvidarTela code={info.van.code} tipo={info.van.tipo} nome={info.van.driverName} />}
    {tab === 'alunos' && <AlunosTela code={info.van.code} trajetos={trajetos} atual={atual} kids={ordered} out={out} onFicha={setDocsOf} onManual={manual} />}
    {tab === 'carteira' && <Suspense fallback={<div className="dv-col larga"><div className="skeleton h-[50dvh] rounded-[28px]" /></div>}><DriverWallet code={code} driverName={info.van.driverName} fone={info.fone} oculto={oculto} onOculto={trocaOculto} equipe={equipe} /></Suspense>}
    {tab === 'identidade' && <div className="dv-col"><ContaVerificada code={code} foto={photoSrc(info.van.driverPhotoUrl)} onMudou={() => void load()} /></div>}
    {tab === 'nota' && <MinhaNota code={code} />}
    {tab === 'garagem' && <GaragemTela code={code} tipo={info.van.tipo} garagem={info.garagem ?? null} empresa={!!info.company} trajetos={trajetos} kids={kids} onMudou={() => { setPlan(null); void load(); }} onEditar={() => setMontando(trajetos.length ? 'lista' : 'novo')} />}
    {tab === 'receber' && <ReceberTela code={code} />}
    {tab === 'numeros' && <div className="pn dr-wide !min-h-0"><Suspense fallback={<div className="skeleton h-[50dvh] rounded-[22px]" />}><DriverSummary code={code} /></Suspense></div>}
    {tab === 'conta' && <ContaTela code={code} info={info} equipe={equipe} onChanged={() => void load()} onSair={() => void sair()} />}
    {tab === 'seguranca' && <SegurancaTela base={base} tipo={info.van.tipo} kids={kids} sharing={sharing} equipe={equipe} badge={info.badge} onConferir={confere} onFicha={setDocsOf} />}
    {tab === 'ocorrencias' && <div className="dv-col"><Titulo t="Ocorrências" s="O que aconteceu no caminho, com hora e local." />{kids.length > 0 && <AcheiBotao onClick={() => setAchei(true)} test="achei-ocorrencias" />}<Guardados code={code} {...guardados} /><PedidosObjetos code={code} onAchou={guardados.recarrega} /><DriverLog code={code} kids={kids} onObjeto={() => setAchei(true)} /></div>}

    {!tab && <>
      <Painel botao={<><BotoesMapa mapa="motorista" className="dv-giro" /><BotaoCamadas className="dv-mira dv-cam" transito={!!plan?.trafego} /></>} verMapa={foco?.n ?? 0} mapa={o => <Suspense fallback={null}><MapaMotorista {...o} foco={foco} plan={plan} van={van} tipo={info?.van.tipo} cor={info?.van.cor} rostos={rostos3d(kids.filter(k => k.last?.type === 'board').map(k => ({ name: k.name, src: photoSrc(k.photoUrl) })))} /></Suspense>}
        topo={<div className="dv-cima"><Link href={full ? `${base}/conta` : `${base}/alunos`} className="dv-eu" data-testid="dv-eu">{driverPhoto ? <img src={driverPhoto} alt="" /> : <span>{nome.slice(0, 1)}</span>}<div><b><small>{oi}</small>{nome}</b></div></Link><Link href={`${base}/convidar`} className="dv-pres mapa" aria-label="Convidar famílias" data-testid="abrir-convite"><Gift size={20} /></Link></div>}
        resumo={<><div className="min-w-0 flex-1"><b>{prox ? prox.label : !kids.length ? 'Conecte a primeira criança' : comTrajeto ? 'Sem paradas agora' : 'Escolha o trajeto'}</b><small>{prox ? [prox.seconds && mins(prox.seconds), plan?.trafego && plan.trafego.atraso >= 60 ? `trânsito +${mins(plan.trafego.atraso)}` : acao].filter(Boolean).join(' · ') : sharing ? status : 'Puxe para cima e veja o painel'}</small></div>
          {!!prox && (sharing || helper ? <button onClick={openRoute} data-testid="mini-rota"><Route size={19} />Rota</button> : <button onClick={openRoute} data-testid="mini-iniciar"><Navigation size={19} />Iniciar</button>)}</>}>
        {kids.length > 0 ? <>
          {preparando && guia}
          {!comTrajeto ? <EscolheTrajeto lista={doDia} dia={diaTrajeto > hoje ? nomeDoDia(diaTrajeto, hoje) : ''} kids={kids} montados={trajetos.length > 0} onEscolhe={t => void escolheTrajeto(t)} onSentido={s => { tocar('toque'); setPlan(null); void trocaSentido(s); setEscolheu(true); }} onEditar={full ? () => setMontando('lista') : undefined} /> :
          <section className={`dv-viagem ${sharing ? 'on' : ''}`} data-testid="dv-viagem">
            <p className="dv-st" role="status">{sharing ? <><i /><span>{status}</span></> : helper ? `Auxiliar de ${info.van.driverName}` : status === 'Localização desligada' ? (atual ? `${diaTrajeto > hoje ? `${nomeDoDia(diaTrajeto, hoje)} · ` : ''}${sentido === 'ida' ? 'Ida' : 'Volta'} das ${atual.hora}` : sentido === 'ida' ? 'Ida à escola' : 'Volta para casa') : status}{prazo && <span className={`dv-prazo ${prazo.mau ? 'mau' : ''}`} data-testid="dv-prazo">{prazo.t}</span>}</p>
            <h2>{prox ? prox.label : plan ? (plan.missing.length ? 'Falta endereço para montar a rota' : 'Sem paradas agora') : 'Montando a rota…'}</h2>
            <p>{prox ? acao : plan?.missing.length ? `Peça aos pais de ${plan.missing.map(m => m.name).slice(0, 3).join(', ')} para cadastrar no app.` : plan ? 'Todos já foram entregues neste sentido.' : 'Um instante.'}</p>
            <div className="dv-acoes">{!helper && <button onClick={sharing ? finishTrip : openRoute} className={sharing ? 'dv-fim' : 'dv-ir'} data-testid="button-toggle-share">{sharing ? 'Encerrar' : <><Navigation size={20} />Iniciar trajeto</>}</button>}
              {sharing || helper ? <button onClick={openRoute} className="dv-ir" data-testid="button-open-route"><Route size={18} /><span>Abrir a rota</span></button>
                : onboard === 0 && <button onClick={largaTrajeto} className="dv-fim" data-testid="trocar-trajeto">Trocar</button>}</div>
            {sharing && !helper && trajetos.length > 1 && <button type="button" className="dv-outro" onClick={() => setTrocando(true)} data-testid="outro-trajeto">Emendar outro trajeto<ChevronRight size={16} /></button>}
            {plan?.route && plan.stops.length > 0 && <dl><div><dt>{plan.stops.length === 1 ? 'parada' : 'paradas'}</dt><dd>{plan.stops.length}</dd></div><div><dt>de percurso</dt><dd>{km(plan.route.distance)}</dd></div><div><dt>até a última</dt><dd>{mins(plan.stops.at(-1)!.seconds ?? plan.route.duration)}</dd></div></dl>}
          </section>}
          {alertas}
          {!preparando && guia}
          {full && !passos && !info.isDemo && !trajetos.length && kids.length > 1 && !sharing && <ChamaTrajetos onClick={() => setMontando('novo')} />}
          {plan && plan.stops.length > 0 && !info.isDemo && <RotaLista code={code} plan={plan} aqui={!!fix || sharing} andando={sharing} auxiliar={helper} onLocal={usaLocal} onMudou={() => setRefaz(n => n + 1)} onTrajeto={atual ? () => setMontando(atual.id) : undefined} onParada={key => setFoco(f => ({ key, n: (f?.n ?? 0) + 1 }))} />}
          {comTrajeto && <Link href={`${base}/alunos`} className="dv-turma toca" data-testid="dv-turma"><Anel parte={onboard} de={going} size={52} /><div className="min-w-0 flex-1"><b>{onboard === 0 ? 'Ninguém a bordo' : onboard === going ? 'Todos a bordo' : `${onboard} de ${going} a bordo`}</b><span className="dv-caras">{ordered.filter(k => !k.fora).slice(0, 6).map(k => <i key={k.id} className={k.last?.type === 'board' ? 'on' : ''}><Face kid={k} size={28} /></i>)}{turma.length > 6 && <em>+{turma.length - 6}</em>}</span></div><ChevronRight size={19} className="shrink-0 opacity-45" /></Link>}
        </> : <>{alertas}{guia ?? <div className="dv-vazio"><img src="/home/mochila.webp" alt="" /><h2>Conecte a primeira criança</h2><p>A rota aparece aqui quando a família cadastrar casa e escola.</p><Link href={`${base}/convidar`} className="fol-b"><Gift size={18} />Convidar famílias</Link></div>}</>}
        <div className="dv-pecas quatro"><Peca nome="pulseira" label="Ler pulseira" onClick={abreLeitor} test="abrir-leitor" /><Peca nome="criancas" label="Alunos" href={`${base}/alunos`} test="ir-alunos" /><Peca nome="documentos" label="Ocorrências" href={`${base}/ocorrencias`} test="ir-ocorrencias" conta={achados + guardados.itens.filter(i => i.wish).length} />{full && <Peca nome="seguranca" label="Segurança" href={`${base}/seguranca`} test="ir-seguranca" />}</div>
        {kids.length > 0 && <AcheiBotao onClick={() => setAchei(true)} test="achei-inicio" />}
      </Painel></>}

    {trocando && <Folha titulo="Outro trajeto" onClose={() => setTrocando(false)} test="folha-outro"><EscolheTrajeto solto lista={doDia.filter(t => t.id !== atual?.id)} kids={kids} montados onEscolhe={t => void escolheTrajeto(t)} /></Folha>}
    {montando !== null && <GerenciaTrajetos base={`/driver/${code}`} envia={api} lista={trajetos} kids={kids} inicial={montando === 'lista' ? undefined : montando} onClose={() => setMontando(null)} onMudou={async () => { setPlan(null); await load(); setRefaz(n => n + 1); }} />}
    {achei && <AcheiAlgo code={code} kids={ordered} onClose={() => setAchei(false)} onEnviado={() => void guardados.recarrega()} />}
    {bancos && <Folha titulo="Olhe os bancos" onClose={() => setBancos(false)} test="folha-bancos">{fechar => <><p className="mb-5 text-[16.5px] leading-relaxed text-foreground/75">Trajeto encerrado. Alguém esqueceu algo no transporte?</p><button className="fol-b" onClick={() => fechar(() => setAchei(true))} data-testid="bancos-achei">Achei algo</button><button className="fol-b claro mt-3" onClick={() => fechar()} data-testid="bancos-nada">Não ficou nada</button></>}</Folha>}
    {lendo && <Leitor camera={camera} nfc={nfc} hasNfc={hasNfc} modo={leitura} ler={ler} flash={flash} ultimas={ultimas} onCodigo={c => void scan(c)} onClose={() => { if (back.current) setNav(true); back.current = false; fechaLeitor(); }} />}
    {flash && !lendo && (!nav || flash.kind !== 'ok') && <p className={`dv-aviso ${flash.kind}`} role="status" data-testid="dv-aviso">{flash.kind === 'ok' ? <><Check size={19} strokeWidth={3} /><span><b>{flash.result.name} {flash.result.type === 'board' ? 'embarcou' : 'desceu'}</b> Os pais já foram avisados.</span></> : flash.kind === 'error' ? <><X size={19} strokeWidth={3} /><span>{flash.message}</span></> : <span>Leitura guardada às {flash.time}</span>}</p>}
        {check && <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-3 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="check-title" data-testid="onboard-check">
          <div className="flex max-h-[calc(100dvh-24px)] w-full max-w-md flex-col rounded-[28px] bg-background p-5 shadow-2xl">
            {check.warned ? <>
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-[#ffe5e2] text-[#c0261a]"><TriangleAlert size={24} /></span>
              <h2 id="check-title" className="mt-3 font-display text-[22px] font-bold leading-tight">Trajeto encerrado</h2>
              <p className="mt-1.5 text-[15px] text-muted-foreground">Os pais de <b className="text-foreground">{check.warned.join(', ')}</b> foram avisados de que não houve desembarque registrado.</p>
              <button onClick={() => setCheck(null)} className="mt-5 w-full rounded-2xl bg-foreground py-3.5 text-[16px] font-semibold text-background" data-testid="button-check-close">Entendi</button>
            </> : <>
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-[#ffe5e2] text-[#c0261a]"><TriangleAlert size={24} /></span>
              <h2 id="check-title" className="mt-3 font-display text-[22px] font-bold leading-tight">{onboard || pending ? 'Confira o transporte antes de encerrar' : 'Todos desceram'}</h2>
              <p className="mt-1.5 text-[15px] text-muted-foreground">{onboard ? 'Olhe os bancos, o fundo e o assoalho. Estas crianças embarcaram e ainda não desceram:' : pending ? 'Olhe os bancos, o fundo e o assoalho.' : 'Nenhuma criança a bordo. Pode encerrar o trajeto.'}</p>
              {pending > 0 && <p className="mt-3 rounded-2xl bg-[#fff4dc] px-4 py-3 text-[14.5px] font-semibold text-[#7a4b00] dark:bg-[#3a2a08] dark:text-[#ffd58a]" data-testid="check-pendentes">{pending === 1 ? '1 leitura ainda não foi enviada.' : `${pending} leituras ainda não foram enviadas.`} Quando a internet voltar, elas sobem sozinhas.</p>}
              {onboard > 0 && <div className="group-ios mt-3 min-h-0 flex-1 !overflow-y-auto overscroll-contain" tabIndex={0} aria-label="Crianças a bordo">{kids.filter(kid => kid.last?.type === 'board').map(kid => <div key={kid.id} className="flex items-center gap-3 px-4 py-3" data-testid={`check-kid-${kid.id}`}>
                <Face kid={kid} size={40} />
                <div className="min-w-0 flex-1"><p className="truncate text-[16px] font-semibold">{kid.name}</p><p className="text-[13px] font-semibold text-[#c0261a]">A bordo desde {kid.last?.time}</p></div>
                <button onClick={() => manual(kid)} className="shrink-0 rounded-full bg-foreground px-3.5 py-2 text-[13px] font-semibold text-background" data-testid={`button-check-alight-${kid.id}`}>Desceu</button>
              </div>)}</div>}
              <button onClick={confirmFinish} disabled={check.busy} className={`mt-5 w-full shrink-0 rounded-2xl px-3 py-3.5 text-[15.5px] font-semibold leading-tight disabled:opacity-60 ${onboard ? 'bg-[#c0261a] text-white' : 'bg-foreground text-background'}`} data-testid="button-check-finish">{check.busy ? 'Encerrando…' : onboard ? 'Conferi o transporte. Encerrar e avisar os pais' : 'Encerrar trajeto'}</button>
              <button onClick={() => setCheck(null)} className="mt-2 w-full shrink-0 rounded-2xl py-3 text-[15px] font-semibold text-muted-foreground" data-testid="button-check-cancel">Voltar</button>
            </>}
          </div>
        </div>}
        {nav && <Suspense fallback={null}><RotaPage key={atual?.id ?? 'todos'} trajeto={atual ? { id: atual.id, texto: `${sentido === 'ida' ? 'Ida' : 'Volta'} das ${atual.hora}` } : null} badge={info.badge} code={code} tipo={info.van.tipo} cor={info.van.cor} way={sentido} onWay={trocaSentido} fix={fix} kids={turma} scanning={flash?.kind === 'ok' ? `${flash.result.name} ${flash.result.type === 'board' ? 'embarcou' : 'desembarcou'}` : null} onManual={async (id, type) => { const kid = kids.find(k => k.id === id); return kid ? manual(kid, type) : false; }} onDesfaz={desfaz} onAtraso={helper || info.isDemo ? undefined : avisaAtraso} onClose={() => { back.current = false; setNav(false); }} semNet={offline || semRede} onEncerrar={sharing ? () => { setNav(false); void finishTrip(); } : undefined} onScan={ids => { faltam.current = new Set(ids); back.current = true; setNav(false); abreLeitor(); }} /></Suspense>}
        {docsOf && <KidSheet kid={docsOf} onClose={() => setDocsOf(null)} />}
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

const VIAGEM = (code: string) => `elo.viagem.${code}`;
const lembraViagem = (code: string) => guarda(VIAGEM(code), String(Date.now()));
/** Trajeto aberto neste celular nos últimos 20 minutos, sem ninguém ter encerrado. */
const emViagem = (code: string) => Date.now() - Number(lembra(VIAGEM(code)) ?? 0) < 20 * 60_000;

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
      // O celular recarregou a página agora há pouco: é a mesma leitura, não uma nova.
      const chave = `elo.toque.${van}.${code}`, nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined, antes = nav && nav.type !== 'navigate' ? toqueRecente(chave) : null;
      if (antes) { setState({ kind: 'ok', result: antes }); return; }
      esquece(chave);
      void filaDaVan(van).entra({ code }).then(f => {
        if (f.tipo === 'ok') { const result = f.r as ScanResult; guarda(chave, JSON.stringify({ em: Date.now(), result })); beep(true); setState({ kind: 'ok', result }); }
        else if (f.tipo === 'guardada') { beep(true); setState({ kind: 'saved', time: f.hora }); }
        else { beep(false); setState({ kind: 'error', message: f.erro.message || 'Não deu para ler esta pulseira' }); }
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
  // No meio do trajeto, a rota volta sozinha depois do aviso de embarque.
  const volta = !!van && (state.kind === 'ok' || state.kind === 'saved') && emViagem(van);
  useEffect(() => { if (!volta) return; const t = window.setTimeout(() => window.location.replace(`/motorista/${van}`), 1800); return () => window.clearTimeout(t); }, [volta, van]);
  useEffect(() => { const prev = document.title; document.title = van ? 'ELO Motorista' : 'Pulseira ELO'; return () => { document.title = prev; }; }, [van]);

  const linkTo = async (id: number, name: string) => {
    try { await api(`/children/${id}/band/link`, { method: 'POST', body: JSON.stringify({ code }) }); setState(s => s.kind === 'parent' ? { ...s, linked: name, kids: s.kids.map(k => ({ ...k, has: k.id === id })) } : s); }
    catch (e) { setState({ kind: 'error', message: (e as Error).message }); }
  };

  return <div className="min-h-[100dvh] bg-background px-5 pb-10 pt-[calc(env(safe-area-inset-top)+16px)] text-foreground">
    <div className="mx-auto max-w-md space-y-5">
      <Logo label={van ? 'Motorista' : undefined} href={van ? `/motorista/${van}` : '/'} />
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
      {state.kind === 'saved' && <div className="tap-card scan-flash-saved" data-testid="tap-saved"><strong>Leitura guardada · {state.time}</strong><small>Sem internet. Envia sozinha quando você abrir o ELO Motorista com conexão.</small></div>}
      {state.kind === 'error' && <div className="tap-card scan-flash-error" data-testid="tap-error"><strong>{state.message}</strong><small>Confira a pulseira e encoste de novo</small></div>}
      {state.kind === 'error' && state.retry && <a href={state.retry} className="flex w-full items-center justify-center rounded-[18px] bg-foreground px-5 py-4 text-[16px] font-semibold text-background">Abrir o acesso da escola</a>}
      {van && state.kind !== 'loading' && <a href={`/motorista/${van}`} className="flex w-full items-center justify-center gap-2 rounded-[18px] bg-foreground px-5 py-4 text-[16px] font-semibold text-background" data-testid="link-back-driver">{volta ? 'Voltando para a rota…' : 'Abrir ELO Motorista'}</a>}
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
