import { useEffect, useRef, useState } from 'react';
import { useParams } from 'wouter';
import { Check, MapPin, MessageCircle, Phone, Search, ShieldAlert, Video } from 'lucide-react';
import { Button, Card, PageHeader, SectionTitle } from '@/components/elo-ui';
import { api, Face, photoSrc } from '@/trajeto';
import { FinderCall } from '@/chamada';

/**
 * Achou a criança? Quem não é da família lê a pulseira e avisa os pais na hora, com a localização, sem instalar nada.
 * Com o modo perdido ligado, a página mostra foto, nome, recado e o botão de ligar.
 */
type PublicBand = { known: boolean; lost: boolean; name?: string; photoUrl?: string | null; phone?: string | null; note?: string | null };
type Place = { lat: number; lng: number; accuracy: number };

const tel = (d?: string | null) => (d ? (d.length >= 12 && d.startsWith('55') ? `+${d}` : `+55${d}`) : '');
const wa = (d?: string | null, text = '') => `https://wa.me/${tel(d).replace('+', '')}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
export const prettyPhone = (d?: string | null) => {
  const n = (d ?? '').replace(/^55(?=\d{10,11}$)/, '');
  return n.length === 11 ? `(${n.slice(0, 2)}) ${n.slice(2, 7)}-${n.slice(7)}` : n.length === 10 ? `(${n.slice(0, 2)}) ${n.slice(2, 6)}-${n.slice(6)}` : n;
};

function getPlace(): Promise<Place | null> {
  return new Promise(resolve => {
    if (!navigator.geolocation) { resolve(null); return; }
    navigator.geolocation.getCurrentPosition(
      p => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Math.round(p.coords.accuracy) }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 },
    );
  });
}

/** Página pública da pulseira (celular de fora da família). */
export function PublicBand({ code }: { code: string }) {
  const [info, setInfo] = useState<PublicBand | null>(null);
  const [form, setForm] = useState({ name: '', phone: '', message: '' });
  const [step, setStep] = useState<'idle' | 'form' | 'sending' | 'sent'>('idle');
  const [calling, setCalling] = useState(false);
  const [callEnd, setCallEnd] = useState<{ kind: 'missed' | 'ended' | 'error'; message?: string } | null>(null);
  const [sentPlace, setSentPlace] = useState(false);
  const [error, setError] = useState('');
  const told = useRef(false);
  useEffect(() => {
    api<PublicBand>(`/pulseira/${code}`).then(setInfo).catch(() => setInfo({ known: false, lost: false }));
    if (!told.current) { told.current = true; fetch(`/api/pulseira/${code}/lida`, { method: 'POST' }).catch(() => {}); }
  }, [code]);

  const send = async () => {
    setStep('sending'); setError('');
    const place = await getPlace();
    try {
      await api(`/pulseira/${code}/encontrei`, { method: 'POST', body: JSON.stringify({ ...form, ...(place ?? {}) }) });
      setSentPlace(Boolean(place)); setStep('sent');
    } catch (e) { setError((e as Error).message); setStep('form'); }
  };

  if (!info) return <Card><p className="font-semibold">Lendo a pulseira…</p></Card>;
  const lost = info.lost;
  const who = info.name ?? 'esta criança';

  if (calling) return <FinderCall code={code} childName={info.name ?? ''} onClose={end => { setCalling(false); setCallEnd(end); }} />;
  return <div className="space-y-4" data-testid="tap-public">
    {lost && <div className="found-lost" data-testid="found-lost">
      <span className="found-lost-tag"><ShieldAlert size={15} />Procurada pela família</span>
      <div className="mt-4 flex items-center gap-4">
        {info.photoUrl ? <img src={photoSrc(info.photoUrl)} alt="" className="h-24 w-24 shrink-0 rounded-[26px] object-cover ring-4 ring-white/25" /> : <span className="grid h-24 w-24 shrink-0 place-items-center rounded-[26px] bg-white/15 text-[40px] font-bold">{who.slice(0, 1)}</span>}
        <div className="min-w-0"><p className="text-[14px] font-semibold text-white/80">Você está com</p><h1 className="text-[34px] font-bold leading-none tracking-[-.03em]">{who}</h1></div>
      </div>
      {info.note && <p className="mt-4 rounded-2xl bg-white/12 p-3.5 text-[15px] leading-snug">{info.note}</p>}
      <p className="mt-4 text-[15px] leading-snug text-white/85">Fique com {who} num lugar seguro e movimentado e fale com a família agora.</p>
      {info.phone && <div className="mt-4 grid grid-cols-2 gap-2.5">
        <a href={`tel:${tel(info.phone)}`} className="flex items-center justify-center gap-2 rounded-2xl bg-white py-3.5 text-[16px] font-bold text-[#a3241c]" data-testid="found-call"><Phone size={18} />Ligar</a>
        <a href={wa(info.phone, `Estou com ${who}. Li a pulseira ELO.`)} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-2 rounded-2xl bg-[#1fae5a] py-3.5 text-[16px] font-bold text-white" data-testid="found-whatsapp"><MessageCircle size={18} />WhatsApp</a>
      </div>}
    </div>}

    {step === 'sent' ? <Card data-testid="found-sent">
      <span className="grid h-14 w-14 place-items-center rounded-full bg-[#0f8f80] text-white"><Check size={28} strokeWidth={3} /></span>
      <h1 className="mt-4 text-[26px] font-bold leading-tight tracking-[-.02em]">A família recebeu o aviso.</h1>
      <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">{sentPlace ? 'Chegou com a sua localização.' : 'A localização não foi enviada. Se puder, diga onde vocês estão pelo telefone.'} {form.phone ? 'Eles podem ligar para o número que você deixou.' : ''}</p>
      <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">Fique com a criança num lugar seguro e movimentado. Se precisar, procure um segurança ou ligue 190.</p>
    </Card> : <Card className={lost ? '' : 'found-card'}>
      {!lost && !callEnd && <><span className="grid h-14 w-14 place-items-center rounded-full bg-[#e9f8f6] text-[#0f8f80] dark:bg-[#12302d] dark:text-[#4fe0c9]"><Search size={26} /></span>
        <h1 className="mt-4 text-[26px] font-bold leading-tight tracking-[-.02em]">Encontrou esta criança?</h1>
        <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">Chame a família por vídeo agora. Eles atendem no celular e veem vocês. Você não precisa instalar nada.</p></>}
      {callEnd && <div data-testid="call-end">
        <h2 className="text-[22px] font-bold leading-tight">{callEnd.kind === 'missed' ? 'Ninguém atendeu agora.' : callEnd.kind === 'ended' ? 'Chamada encerrada.' : 'A chamada não completou.'}</h2>
        <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">{callEnd.kind === 'error' ? callEnd.message : callEnd.kind === 'missed' ? 'A família recebeu o aviso no celular. Mande também onde vocês estão e um telefone para eles retornarem.' : 'Fique com a criança num lugar seguro e movimentado. Se precisar, procure um segurança ou ligue 190.'}</p>
      </div>}
      {lost && !callEnd && <h2 className="text-[20px] font-bold">Fale com a família</h2>}
      {step === 'idle' && <>
        {callEnd?.kind !== 'ended' && <button onClick={() => { setCallEnd(null); setCalling(true); }} className={`mt-4 flex w-full items-center justify-center gap-2 rounded-[18px] px-5 py-4 text-[16px] font-semibold ${lost ? 'bg-foreground text-background' : 'bg-[#0f8f80] text-white'}`} data-testid="call-start"><Video size={20} />{callEnd ? 'Chamar de novo' : 'Chamar a família por vídeo'}</button>}
        <button onClick={() => setStep('form')} className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-[18px] border border-border px-5 py-3.5 text-[15px] font-semibold" data-testid="found-start"><MapPin size={18} />{callEnd?.kind === 'missed' ? 'Mandar localização e telefone' : 'Só mandar a localização'}</button>
      </>}
      {(step === 'form' || step === 'sending') && <div className="mt-4 space-y-3" data-testid="found-form">
        <input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Seu nome (opcional)" autoComplete="name" className="found-input" data-testid="found-name" />
        <input value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} placeholder="Seu telefone com DDD (opcional)" inputMode="tel" autoComplete="tel" className="found-input" data-testid="found-phone" />
        <textarea value={form.message} onChange={e => setForm({ ...form, message: e.target.value })} placeholder="Onde vocês estão? Ex.: na portaria do shopping" rows={2} className="found-input resize-none" data-testid="found-message" />
        <p className="flex items-start gap-1.5 text-[13px] leading-snug text-muted-foreground"><MapPin size={14} className="mt-0.5 shrink-0" />O celular vai pedir para usar a localização. Ela vai só para a família desta criança.</p>
        <button onClick={send} disabled={step === 'sending'} className="flex w-full items-center justify-center gap-2 rounded-[18px] bg-[#0f8f80] px-5 py-4 text-[16px] font-semibold text-white disabled:opacity-60" data-testid="found-send">{step === 'sending' ? 'Enviando…' : 'Enviar aviso'}</button>
        {error && <p className="text-[14px] font-semibold text-destructive" data-testid="found-error">{error}</p>}
      </div>}
    </Card>}

    {!lost && step !== 'sent' && <p className="px-1 text-[13px] leading-relaxed text-muted-foreground">Esta pulseira não mostra dados da criança. É motorista ou da escola? Abra uma vez neste celular o link que recebeu e depois é só encostar o celular na pulseira. <a href="/vendas/" className="font-semibold text-[#0f8f80] dark:text-[#4fe0c9]">Conhecer o ELO</a></p>}
  </div>;
}

type Report = { id: number; lat: number | null; lng: number | null; accuracy: number | null; finderName: string | null; finderPhone: string | null; message: string | null; createdAt: string };
type FoundData = { report: Report; child: { id: number; name: string; photoUrl: string | null; lost: boolean }; recent: Report[] };

const clock = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const mapEmbed = (lat: number, lng: number) => { const d = 0.004; return `https://www.openstreetmap.org/export/embed.html?bbox=${lng - d},${lat - d},${lng + d},${lat + d}&layer=mapnik&marker=${lat},${lng}`; };
const mapsLink = (lat: number, lng: number) => `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;

/** Pais: o aviso de quem encontrou, com mapa e contato. */
export function FoundReportPage({ AppShell }: { AppShell: React.ComponentType<{ children: React.ReactNode }> }) {
  const { id = '' } = useParams<{ id: string }>();
  const [data, setData] = useState<FoundData | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => { api<FoundData>(`/achados/${id}`).then(setData).catch(e => setErr((e as Error).message)); }, [id]);
  const r = data?.report;
  return <AppShell><div className="stagger"><PageHeader eyebrow="pulseira" title={data ? `Encontraram ${data.child.name}` : 'Aviso da pulseira'} description="Alguém leu a pulseira e avisou você pelo ELO." />
    <div className="max-w-2xl space-y-4">
      {err && <Card><p className="font-semibold">{err}</p></Card>}
      {data && r && <>
        <Card data-testid="found-report">
          <div className="flex items-center gap-3"><Face kid={{ id: data.child.id, name: data.child.name, photoUrl: data.child.photoUrl }} size={56} />
            <div className="min-w-0"><p className="text-[18px] font-bold">{r.finderName || 'Uma pessoa'} está com {data.child.name}</p><p className="text-[13.5px] text-muted-foreground">Aviso de {clock(r.createdAt)}</p></div></div>
          {r.message && <p className="mt-4 rounded-2xl bg-muted/70 p-3.5 text-[15px] leading-snug">“{r.message}”</p>}
          {r.finderPhone ? <div className="mt-4 grid grid-cols-2 gap-2.5">
            <a href={`tel:${tel(r.finderPhone)}`} className="flex items-center justify-center gap-2 rounded-2xl bg-foreground py-3.5 text-[16px] font-semibold text-background" data-testid="report-call"><Phone size={18} />Ligar</a>
            <a href={wa(r.finderPhone, `Oi, sou da família de ${data.child.name}. Recebi seu aviso pelo ELO.`)} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-2 rounded-2xl bg-[#1fae5a] py-3.5 text-[16px] font-semibold text-white" data-testid="report-whatsapp"><MessageCircle size={18} />WhatsApp</a>
          </div> : <p className="mt-4 text-[14px] text-muted-foreground">A pessoa não deixou telefone.{data.child.lost ? ' Ela vê o seu número na pulseira, pelo modo perdido.' : ' Ligue o modo perdido para ela ver o seu número.'}</p>}
          {r.finderPhone && <p className="mt-2 text-center font-data text-[14px] text-muted-foreground">{prettyPhone(r.finderPhone)}</p>}
        </Card>
        {r.lat !== null && r.lng !== null ? <Card className="overflow-hidden p-0">
          <iframe title="Onde a pulseira foi lida" src={mapEmbed(r.lat, r.lng)} className="h-64 w-full border-0" loading="lazy" />
          <div className="flex items-center justify-between gap-3 p-4"><p className="text-[13.5px] text-muted-foreground">Precisão de cerca de {Math.round(r.accuracy ?? 0)} m</p>
            <a href={mapsLink(r.lat, r.lng)} target="_blank" rel="noreferrer" className="flex shrink-0 items-center gap-1.5 rounded-full bg-[#0f8f80] px-4 py-2.5 text-[14px] font-semibold text-white" data-testid="report-route"><MapPin size={16} />Abrir no mapa</a></div>
        </Card> : <Card><p className="text-[14.5px] text-muted-foreground">A pessoa não liberou a localização do celular.</p></Card>}
        {data.recent.length > 0 && <Card><SectionTitle title="Outros avisos recentes" />
          <div className="space-y-2">{data.recent.map(o => <a key={o.id} href={`/achado/${o.id}`} className="flex items-center justify-between rounded-2xl bg-muted/60 px-4 py-3 text-[14.5px]"><span className="font-semibold">{o.finderName || 'Uma pessoa'}{o.lat !== null ? ' · com localização' : ''}</span><span className="text-muted-foreground">{clock(o.createdAt)}</span></a>)}</div>
        </Card>}
      </>}
    </div></div></AppShell>;
}

type Lost = { lost: boolean; since: string | null; phone: string; note: string };

/** Modo perdido: ligado, quem ler a pulseira vê foto, nome, recado e o botão de ligar. */
export function LostModeCard({ childId, name }: { childId: number; name: string }) {
  const [s, setS] = useState<Lost | null>(null);
  const [phone, setPhone] = useState('');
  const [note, setNote] = useState('');
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  useEffect(() => { api<Lost>(`/children/${childId}/perdido`).then(r => { setS(r); setPhone(prettyPhone(r.phone)); setNote(r.note); }).catch(() => {}); }, [childId]);
  const save = async (on: boolean) => {
    setBusy(true); setMsg('');
    try { const r = await api<Lost>(`/children/${childId}/perdido`, { method: 'PUT', body: JSON.stringify({ on, phone, note }) }); setS(r); setOpen(false); setMsg(on ? 'Modo perdido ligado.' : 'Modo perdido desligado.'); }
    catch (e) { setMsg((e as Error).message); }
    finally { setBusy(false); }
  };
  if (!s) return null;
  return <div className={`mt-5 rounded-2xl p-4 ${s.lost ? 'bg-[#fdecea] dark:bg-[#3a1714]' : 'bg-muted/60'}`} data-testid="lost-mode">
    <div className="flex items-start gap-3">
      <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${s.lost ? 'bg-[#d93a3a] text-white' : 'bg-card text-foreground'}`}><ShieldAlert size={19} /></span>
      <div className="min-w-0 flex-1"><p className="text-[15px] font-bold">Modo perdido {s.lost ? 'ligado' : ''}</p>
        <p className="mt-0.5 text-[13px] leading-snug text-muted-foreground">{s.lost ? `Quem ler a pulseira vê a foto de ${name}, o recado e o botão para ligar para ${prettyPhone(s.phone)}.` : `Ligue se ${name} se perder. Quem ler a pulseira passa a ver a foto, o recado e o botão para ligar para você. Desligado, a pulseira não mostra nada.`}</p></div>
    </div>
    {open || s.lost ? <div className="mt-3 space-y-2.5">
      <label className="block"><span className="mb-1 block text-[12.5px] font-semibold text-muted-foreground">Telefone para quem encontrar</span><input value={phone} onChange={e => setPhone(e.target.value)} inputMode="tel" className="found-input" data-testid="lost-phone" /></label>
      <label className="block"><span className="mb-1 block text-[12.5px] font-semibold text-muted-foreground">Recado (opcional)</span><input value={note} onChange={e => setNote(e.target.value)} maxLength={200} placeholder="Ex.: ele é autista, fale com calma" className="found-input" data-testid="lost-note" /></label>
      <div className="flex flex-wrap gap-2 pt-1">
        <Button variant={s.lost ? 'secondary' : 'danger'} onClick={() => save(true)} disabled={busy} data-testid="lost-on">{s.lost ? 'Salvar' : 'Ligar modo perdido'}</Button>
        {s.lost ? <Button variant="ghost" onClick={() => save(false)} disabled={busy} data-testid="lost-off">Desligar</Button> : <Button variant="ghost" onClick={() => setOpen(false)}>Cancelar</Button>}
      </div>
    </div> : <button onClick={() => setOpen(true)} className="mt-3 text-[14px] font-semibold text-[#d93a3a]" data-testid="lost-open">Ligar modo perdido</button>}
    {msg && <p className="mt-2 text-[13.5px] font-semibold">{msg}</p>}
  </div>;
}
