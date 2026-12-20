import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useParams } from 'wouter';
import { MapPin, Mic, MicOff, Phone, PhoneOff, RefreshCw, Video } from 'lucide-react';
import { api, Face } from '@/trajeto';
import { LiveMap, gmapsRoute, meters } from '@/mapa';

/**
 * Chamada de vídeo de quem encontrou a criança. O celular de quem achou chama; o primeiro responsável que atender fala por
 * vídeo. O vídeo vai direto entre os celulares (WebRTC); o servidor só troca as descrições e entrega a retransmissão.
 */
type Ice = { iceServers: RTCIceServer[] };
type Status = 'chamando' | 'atendida' | 'encerrada' | 'perdida';

/** Espera o celular juntar os caminhos de rede (no máximo `ms`), para mandar a descrição completa de uma vez. */
function gathered(pc: RTCPeerConnection, ms = 3500) {
  return new Promise<void>(resolve => {
    if (pc.iceGatheringState === 'complete') { resolve(); return; }
    const done = () => { pc.removeEventListener('icegatheringstatechange', check); resolve(); };
    const check = () => { if (pc.iceGatheringState === 'complete') done(); };
    pc.addEventListener('icegatheringstatechange', check);
    setTimeout(done, ms);
  });
}

async function camera(facing: 'user' | 'environment') {
  try { return await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 640 }, height: { ideal: 480 } }, audio: { echoCancellation: true, noiseSuppression: true } }); }
  catch { return navigator.mediaDevices.getUserMedia({ audio: true }); }
}

function play(el: HTMLVideoElement | null, stream: MediaStream | null) {
  if (!el || !stream) return;
  if (el.srcObject !== stream) el.srcObject = stream;
  el.play().catch(() => {});
}

/** Tela da chamada (os dois lados usam). */
function CallScreen({ local, remote, title, sub, ringing, onHang, onFlip, muted, onMute, extra }: {
  local: MediaStream | null; remote: MediaStream | null; title: string; sub: string; ringing: boolean;
  onHang: () => void; onFlip?: () => void; muted: boolean; onMute: () => void; extra?: React.ReactNode;
}) {
  const remoteRef = useRef<HTMLVideoElement>(null);
  const localRef = useRef<HTMLVideoElement>(null);
  const [needTap, setNeedTap] = useState(false);
  useEffect(() => { play(localRef.current, local); }, [local]);
  useEffect(() => {
    const el = remoteRef.current; if (!el || !remote) return;
    el.srcObject = remote; el.play().then(() => setNeedTap(false)).catch(() => setNeedTap(true));
  }, [remote]);
  const big = !remote;
  return <div className="call-screen" data-testid="call-screen">
    <video ref={remoteRef} className="call-remote" playsInline autoPlay style={{ opacity: remote ? 1 : 0 }} />
    <video ref={localRef} className={big ? 'call-local-full' : 'call-local'} playsInline autoPlay muted />
    <div className="call-top">
      <strong>{title}</strong><small>{sub}</small>
      {ringing && <span className="call-rings" aria-hidden="true"><i /><i /><i /></span>}
    </div>
    {needTap && <button className="call-tap" onClick={() => { remoteRef.current?.play().then(() => setNeedTap(false)).catch(() => {}); }}>Toque para ouvir</button>}
    <div className="call-bottom">
      {extra}
      <div className="call-actions">
        <button onClick={onMute} className="call-btn" aria-label={muted ? 'Ligar microfone' : 'Desligar microfone'} data-testid="call-mute">{muted ? <MicOff size={24} /> : <Mic size={24} />}</button>
        <button onClick={onHang} className="call-btn call-hang" aria-label="Desligar" data-testid="call-hang"><PhoneOff size={28} /></button>
        {onFlip ? <button onClick={onFlip} className="call-btn" aria-label="Virar câmera" data-testid="call-flip"><RefreshCw size={24} /></button> : <span className="call-btn-spacer" />}
      </div>
    </div>
  </div>;
}

/* ---------------------------------------------------------------- Quem encontrou */

type FinderEnd = { kind: 'missed' | 'ended' | 'error'; message?: string };

export function FinderCall({ code, childName, onClose }: { code: string; childName: string; onClose: (end: FinderEnd) => void }) {
  const [local, setLocal] = useState<MediaStream | null>(null);
  const [remote, setRemote] = useState<MediaStream | null>(null);
  const [status, setStatus] = useState<Status | 'abrindo'>('abrindo');
  const [who, setWho] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [facing, setFacing] = useState<'user' | 'environment'>('user');
  const [left, setLeft] = useState(60);
  const pc = useRef<RTCPeerConnection | null>(null);
  const call = useRef<{ id: string; token: string } | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const closed = useRef(false);
  const watch = useRef<number | null>(null);
  const [sharing, setSharing] = useState(false);
  const onCloseRef = useRef(onClose); onCloseRef.current = onClose;

  const stop = useCallback((end: FinderEnd, tell = true) => {
    if (closed.current) return; closed.current = true;
    if (watch.current !== null) { navigator.geolocation?.clearWatch(watch.current); watch.current = null; }
    if (tell && call.current) fetch(`/api/chamada/${call.current.id}/encerrar`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ t: call.current.token }) }).catch(() => {});
    stream.current?.getTracks().forEach(t => t.stop());
    pc.current?.close();
    onCloseRef.current(end);
  }, []);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    (async () => {
      let media: MediaStream;
      try { media = await camera('user'); }
      catch { stop({ kind: 'error', message: 'O celular não liberou a câmera nem o microfone. Mande a localização pelo botão abaixo.' }, false); return; }
      if (closed.current) { media.getTracks().forEach(t => t.stop()); return; }
      stream.current = media; setLocal(media);
      let created: { id: string; token: string; ringMs: number };
      try { created = await api(`/pulseira/${code}/chamada`, { method: 'POST', body: '{}' }); }
      catch (e) { stop({ kind: 'error', message: (e as Error).message }, false); return; }
      call.current = created; setStatus('chamando');
      const t = encodeURIComponent(created.token);
      // Localização ao vivo: vai para a família durante toda a chamada (a cada 8 s, ou antes se a pessoa andar 15 m).
      let sent: { lat: number; lng: number; at: number } | null = null;
      if (navigator.geolocation && !closed.current) watch.current = navigator.geolocation.watchPosition(p => {
        if (closed.current) return;
        const here = { lat: p.coords.latitude, lng: p.coords.longitude }, now = Date.now();
        if (sent && now - sent.at < 8000 && !(now - sent.at >= 3000 && meters(sent, here) > 15)) return;
        sent = { ...here, at: now }; setSharing(true);
        api(`/chamada/${created.id}/local`, { method: 'PUT', body: JSON.stringify({ t: created.token, ...here, accuracy: Math.round(p.coords.accuracy) }) }).catch(() => {});
      }, () => setSharing(false), { enableHighAccuracy: true, timeout: 20000, maximumAge: 5000 });
      const { iceServers } = await api<Ice>(`/chamada/${created.id}/ice?t=${t}`).catch(() => ({ iceServers: [] as RTCIceServer[] }));
      const peer = new RTCPeerConnection({ iceServers });
      pc.current = peer;
      media.getTracks().forEach(track => peer.addTrack(track, media));
      peer.ontrack = ev => setRemote(ev.streams[0] ?? new MediaStream([ev.track]));
      peer.onconnectionstatechange = () => { if (peer.connectionState === 'failed') stop({ kind: 'error', message: 'A conexão caiu. A família já tem sua localização.' }); };
      await peer.setLocalDescription(await peer.createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: true }));
      await gathered(peer);
      await api(`/chamada/${created.id}/oferta`, { method: 'PUT', body: JSON.stringify({ t: created.token, sdp: peer.localDescription?.sdp }) });
      let answered = false;
      const started = Date.now();
      const poll = async () => {
        if (closed.current) return;
        try {
          const s = await api<{ status: Status; answer: string | null; answeredBy: string | null }>(`/chamada/${created.id}/estado?t=${t}`);
          setStatus(s.status); setWho(s.answeredBy);
          if (s.status === 'atendida' && s.answer && !answered) { answered = true; await peer.setRemoteDescription({ type: 'answer', sdp: s.answer }); }
          if (s.status === 'perdida') { stop({ kind: 'missed' }, false); return; }
          if (s.status === 'encerrada') { stop({ kind: 'ended' }, false); return; }
        } catch { /* rede oscilou: tenta de novo */ }
        setLeft(Math.max(0, Math.ceil((created.ringMs - (Date.now() - started)) / 1000)));
        timer = setTimeout(poll, answered ? 2000 : 1000);
      };
      poll();
    })();
    return () => { if (timer) clearTimeout(timer); };
  }, [code, stop]);

  useEffect(() => () => { if (!closed.current) stop({ kind: 'ended' }); }, [stop]);

  const flip = async () => {
    const next = facing === 'user' ? 'environment' : 'user';
    try {
      const cam = await navigator.mediaDevices.getUserMedia({ video: { facingMode: next } });
      const track = cam.getVideoTracks()[0];
      const sender = pc.current?.getSenders().find(s => s.track?.kind === 'video');
      await sender?.replaceTrack(track);
      const old = stream.current?.getVideoTracks()[0];
      if (old && stream.current) { stream.current.removeTrack(old); old.stop(); stream.current.addTrack(track); }
      setLocal(new MediaStream(stream.current?.getTracks() ?? [track])); setFacing(next);
    } catch { /* aparelho com uma câmera só */ }
  };
  const mute = () => { const on = !muted; stream.current?.getAudioTracks().forEach(t => { t.enabled = !on; }); setMuted(on); };

  const talking = status === 'atendida';
  return <CallScreen local={local} remote={talking ? remote : null} muted={muted} onMute={mute} onFlip={local?.getVideoTracks().length ? flip : undefined}
    onHang={() => stop({ kind: talking ? 'ended' : 'missed' })} ringing={!talking}
    title={talking ? `${who ?? 'A família'} atendeu` : status === 'abrindo' ? 'Abrindo a câmera…' : `Chamando a família${childName ? ` de ${childName}` : ''}`}
    sub={talking ? 'Mostre onde vocês estão' : status === 'abrindo' ? 'Permita a câmera e o microfone' : `Eles recebem no celular agora · ${left}s`}
    extra={sharing ? <span className="call-chip" data-testid="finder-sharing"><MapPin size={15} />Sua localização vai ao vivo para a família</span> : undefined} />;
}

/* ---------------------------------------------------------------- Família */

type FamilyCall = { id: string; status: Status; childId: number; childName: string; childPhotoUrl: string | null; finderName: string | null; finderPhone: string | null; message: string | null; lat: number | null; lng: number | null; accuracy: number | null; locAt: string | null; reportId: number; answeredBy: string | null; offer: string | null };
type CallState = { status: Status; answeredBy: string | null; lat: number | null; lng: number | null; accuracy: number | null; locAt: string | null };

/** Página que o aviso abre: tocando → atender → vídeo. */
export function ParentCallPage() {
  const { id = '' } = useParams<{ id: string }>();
  const [, go] = useLocation();
  const [c, setC] = useState<FamilyCall | null>(null);
  const [err, setErr] = useState('');
  const [phase, setPhase] = useState<'tocando' | 'conectando' | 'falando' | 'fim'>('tocando');
  const [local, setLocal] = useState<MediaStream | null>(null);
  const [remote, setRemote] = useState<MediaStream | null>(null);
  const [muted, setMuted] = useState(false);
  const [endNote, setEndNote] = useState('');
  const [showMap, setShowMap] = useState(false);
  const pc = useRef<RTCPeerConnection | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const phaseRef = useRef(phase); phaseRef.current = phase;

  const end = useCallback((note: string, tell: boolean) => {
    if (phaseRef.current === 'fim') return;
    if (tell) fetch(`/api/chamada/${id}/encerrar`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: '{}' }).catch(() => {});
    stream.current?.getTracks().forEach(t => t.stop()); pc.current?.close();
    setLocal(null); setRemote(null); setEndNote(note); setPhase('fim');
  }, [id]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      try {
        if (phaseRef.current === 'tocando') { const data = await api<FamilyCall>(`/chamada/${id}`); setC(data); if (data.status !== 'chamando') end(data.status === 'atendida' ? `${data.answeredBy ?? 'Outra pessoa da família'} atendeu esta chamada.` : 'Esta chamada já acabou.', false); }
        else if (phaseRef.current === 'falando') {
          const s = await api<CallState>(`/chamada/${id}/estado`);
          if (s.lat !== null && s.lng !== null) setC(cur => cur && { ...cur, lat: s.lat, lng: s.lng, accuracy: s.accuracy, locAt: s.locAt });
          if (s.status === 'encerrada' || s.status === 'perdida') end('A pessoa desligou.', false);
        }
      } catch (e) {
        const msg = (e as Error).message;
        if (msg === 'Sessão necessária') { go(`/login?volta=${encodeURIComponent(`/chamada/${id}`)}`); return; }
        if (phaseRef.current === 'tocando') setErr(msg);
      }
      if (phaseRef.current !== 'fim') timer = setTimeout(load, phaseRef.current === 'tocando' ? 1500 : 2500);
    };
    load();
    return () => clearTimeout(timer);
  }, [id, end, go]);

  useEffect(() => () => { stream.current?.getTracks().forEach(t => t.stop()); pc.current?.close(); }, []);

  const answer = async () => {
    if (!c?.offer) return;
    setPhase('conectando'); setErr('');
    try {
      const media = await camera('user');
      stream.current = media; setLocal(media);
      const { iceServers } = await api<Ice>(`/chamada/${id}/ice`).catch(() => ({ iceServers: [] as RTCIceServer[] }));
      const peer = new RTCPeerConnection({ iceServers });
      pc.current = peer;
      peer.ontrack = ev => setRemote(ev.streams[0] ?? new MediaStream([ev.track]));
      peer.onconnectionstatechange = () => { if (peer.connectionState === 'failed') end('A conexão caiu.', true); };
      await peer.setRemoteDescription({ type: 'offer', sdp: c.offer });
      media.getTracks().forEach(track => peer.addTrack(track, media));
      await peer.setLocalDescription(await peer.createAnswer());
      await gathered(peer);
      await api(`/chamada/${id}/atender`, { method: 'POST', body: JSON.stringify({ sdp: peer.localDescription?.sdp }) });
      setPhase('falando');
    } catch (e) {
      stream.current?.getTracks().forEach(t => t.stop()); pc.current?.close();
      setLocal(null); setPhase('tocando'); setErr((e as Error).message || 'Não deu para atender. Libere a câmera e o microfone.');
    }
  };
  const mute = () => { const on = !muted; stream.current?.getAudioTracks().forEach(t => { t.enabled = !on; }); setMuted(on); };
  const who = c?.finderName ?? 'Uma pessoa';
  const here = c && c.lat !== null && c.lng !== null ? { lat: c.lat, lng: c.lng } : null;

  if (phase === 'conectando' || phase === 'falando') return <CallScreen local={local} remote={remote} muted={muted} onMute={mute} onHang={() => end('Você desligou.', true)} ringing={phase === 'conectando'}
    title={`${who} está com ${c?.childName ?? 'a criança'}`} sub={phase === 'conectando' ? 'Conectando…' : 'Chamada de vídeo'}
    extra={here ? <>
      {showMap && <div className="call-map"><LiveMap lat={here.lat} lng={here.lng} accuracy={c?.accuracy} at={c?.locAt} height={200} dark testId="call-map" /></div>}
      <div className="call-chips">
        <button onClick={() => setShowMap(v => !v)} className={`call-chip${showMap ? ' call-chip-on' : ''}`} data-testid="call-map-toggle"><MapPin size={15} />{showMap ? 'Esconder mapa' : 'Onde estão agora'}</button>
        {!showMap && <a href={gmapsRoute(here.lat, here.lng)} target="_blank" rel="noreferrer" className="call-chip">Como chegar</a>}
      </div>
    </> : <span className="call-chip">Esperando a localização do celular dele…</span>} />;

  return <div className={`call-incoming${here ? ' call-incoming-map' : ''}`} data-testid="call-incoming">
    <div className="call-incoming-in">
      {phase === 'fim' ? <p className="call-kicker">Chamada encerrada</p> : <p className="call-kicker"><Video size={16} />Chamada de vídeo</p>}
      {c && <span className="call-face"><Face kid={{ id: c.childId, name: c.childName, photoUrl: c.childPhotoUrl }} size={here ? 92 : 132} />{phase === 'tocando' && <span className="call-halo" aria-hidden="true" />}</span>}
      <h1>{c ? `${who} está com ${c.childName}` : err ? 'Chamada' : 'Carregando…'}</h1>
      {c?.message && <p className="call-msg">“{c.message}”</p>}
      {phase === 'fim' ? <p className="call-sub">{endNote}</p> : <p className="call-sub">Leu a pulseira e está chamando vocês agora.</p>}
      {err && <p className="call-err" data-testid="call-error">{err}</p>}
      {here && <LiveMap lat={here.lat} lng={here.lng} accuracy={c?.accuracy} at={c?.locAt} height={phase === 'fim' ? 200 : 128} dark compact={phase !== 'fim'} testId="incoming-map" />}
    </div>
    {phase === 'tocando' && c?.status === 'chamando' ? <div className="call-answer">
      <button onClick={() => end('Você recusou. A pessoa vê a opção de mandar a localização.', true)} className="call-round call-decline" aria-label="Recusar" data-testid="call-decline"><PhoneOff size={30} /></button>
      <button onClick={answer} disabled={!c.offer} className="call-round call-accept" aria-label="Atender" data-testid="call-accept"><Video size={30} /></button>
    </div> : <div className="call-after">
      {c?.finderPhone && <a href={`tel:+55${c.finderPhone}`} className="call-wide"><Phone size={18} />Ligar para {who}</a>}
      {c && <a href={`/achado/${c.reportId}`} onClick={e => { e.preventDefault(); go(`/achado/${c.reportId}`); }} className="call-wide call-wide-alt"><MapPin size={18} />Localização e contato</a>}
    </div>}
    {phase === 'tocando' && c?.status === 'chamando' && <p className="call-hint">{c.offer ? 'Atender abre a câmera e o microfone.' : 'Preparando o vídeo…'}</p>}
  </div>;
}

/* ---------------------------------------------------------------- App aberto: toca na hora */

function ring() {
  try {
    const ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    [0, 0.45].forEach(at => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = 880; o.connect(g); g.connect(ctx.destination);
      g.gain.setValueAtTime(0.0001, ctx.currentTime + at); g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + at + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + at + 0.35);
      o.start(ctx.currentTime + at); o.stop(ctx.currentTime + at + 0.4);
    });
    setTimeout(() => ctx.close(), 1200);
  } catch { /* sem som */ }
  navigator.vibrate?.([400, 200, 400]);
}

/** Com o app aberto, a chamada aparece por cima de qualquer tela, tocando. */
export function IncomingCallWatcher() {
  const [calls, setCalls] = useState<{ id: string; childName: string; finderName: string | null }[]>([]);
  const [location, go] = useLocation();
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const check = async () => {
      if (document.visibilityState === 'visible') setCalls(await api<typeof calls>('/chamadas/tocando').catch(() => []));
      timer = setTimeout(check, 4000);
    };
    check();
    return () => clearTimeout(timer);
  }, []);
  const call = calls[0];
  useEffect(() => {
    if (!call || location.startsWith('/chamada/')) return;
    ring(); const t = setInterval(ring, 2500);
    return () => clearInterval(t);
  }, [call, location]);
  if (!call || location.startsWith('/chamada/')) return null;
  return <button onClick={() => go(`/chamada/${call.id}`)} className="call-banner" data-testid="call-banner">
    <span className="call-banner-icon"><Video size={22} /></span>
    <span className="min-w-0 flex-1 text-left"><b>Chamada de vídeo</b><small>{call.finderName ?? 'Alguém'} está com {call.childName}</small></span>
    <span className="call-banner-go">Atender</span>
  </button>;
}
