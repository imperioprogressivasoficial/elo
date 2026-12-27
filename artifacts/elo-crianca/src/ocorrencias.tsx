import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'wouter';
import { Backpack, BookOpenText, Camera, Check, Clock3, HeartPulse, MapPin, MessageSquareWarning, PenLine, Users, Wrench, X } from 'lucide-react';
import { Card, PageHeader } from '@/components/elo-ui';
import { api, driverKey, Face } from '@/trajeto';
import { gmapsOpen } from '@/mapa';

/**
 * Livro de ocorrências da van. O motorista registra em poucos toques; a família da criança recebe na hora e marca
 * "ciente". Nada é apagado, então vira o histórico do transporte para as duas partes.
 */
export type LogItem = {
  id: number; kind: string; label: string; alert: boolean; note: string; driverName: string;
  childId: number | null; childName: string | null; childPhotoUrl: string | null;
  lat: number | null; lng: number | null; hasPhoto: boolean; ackAt: string | null; ackBy: string | null; wish: string | null; returnedAt: string | null; createdAt: string; date: string; time: string;
};
type Kind = { id: string; label: string; van: boolean; alert: boolean; todos?: boolean };

const ICON: Record<string, typeof Clock3> = { atraso: Clock3, objeto: Backpack, comportamento: MessageSquareWarning, saude: HeartPulse, veiculo: Wrench, outro: PenLine };
const TONE: Record<string, string> = { atraso: 'log-amber', objeto: 'log-teal', comportamento: 'log-blue', saude: 'log-red', veiculo: 'log-amber', outro: 'log-gray' };
/** Frases prontas: o motorista está trabalhando, um toque já escreve. */
const QUICK: Record<string, string[]> = {
  atraso: ['Trânsito intenso, uns 15 min de atraso', 'Acidente no caminho, vamos atrasar', 'Esperando um aluno que não desceu'],
  comportamento: ['Não quis usar o cinto', 'Discutiu com um colega', 'Ficou de pé com o veículo andando', 'Muito bem hoje'],
  saude: ['Vomitou no transporte', 'Caiu e machucou o joelho', 'Reclamou de dor de cabeça', 'Parece estar com febre'],
  veiculo: ['Pneu furou, já estou trocando. Uns 10 minutos de atraso', 'Outro veículo vai buscar', 'Veículo na oficina, outro vai buscar', 'Ar-condicionado parou'],
  outro: [],
};

const dayLabel = (date: string) => {
  const fmt = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bahia' }).format(d);
  const today = fmt(new Date()), yesterday = fmt(new Date(Date.now() - 86_400_000));
  if (date === today) return 'Hoje';
  if (date === yesterday) return 'Ontem';
  const [y, m, d] = date.split('-');
  return `${d}/${m}${y === today.slice(0, 4) ? '' : `/${y}`}`;
};
function byDay(items: LogItem[]) {
  const out: { day: string; items: LogItem[] }[] = [];
  for (const it of items) { const last = out.at(-1); if (last?.day === it.date) last.items.push(it); else out.push({ day: it.date, items: [it] }); }
  return out;
}

/** Reduz a foto no próprio celular (lado maior 1280 px, JPEG): sobe rápido mesmo no 4G fraco. */
export function shrink(file: File, max = 1280): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file); const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      c.getContext('2d')?.drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      c.toBlob(b => (b ? resolve(b) : reject(new Error('Não deu para ler a foto'))), 'image/jpeg', 0.82);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Não deu para ler a foto')); };
    img.src = url;
  });
}

/** Foto da ocorrência: miniatura que abre em tela cheia. */
function Photo({ src, id }: { src: string; id: number }) {
  const [big, setBig] = useState(false);
  return <>
    <button onClick={() => setBig(true)} className="log-photo" data-testid={`log-photo-${id}`}><img src={src} alt="Foto da ocorrência" loading="lazy" /></button>
    {big && createPortal(<div className="log-zoom" role="dialog" aria-modal="true" onClick={() => setBig(false)} data-testid="log-zoom"><img src={src} alt="Foto da ocorrência" /><button className="log-zoom-x" aria-label="Fechar"><X size={22} /></button></div>, document.body)}
  </>;
}

function KindTag({ item }: { item: Pick<LogItem, 'kind' | 'label'> }) {
  const Icon = ICON[item.kind] ?? PenLine;
  return <span className={`log-tag ${TONE[item.kind] ?? 'log-gray'}`}><Icon size={14} />{item.label}</span>;
}

/** Uma ocorrência no livro (usada pelos dois lados). */
function Entry({ item, side, onAck, focus, photo }: { item: LogItem; side: 'driver' | 'family'; onAck?: (id: number) => void; focus?: boolean; photo: (id: number) => string }) {
  return <div className={`log-entry${focus ? ' log-focus' : ''}`} id={`o-${item.id}`} data-testid={`log-${item.id}`}>
    <div className="log-time"><b>{item.time}</b></div>
    <div className="min-w-0 flex-1">
      <div className="flex flex-wrap items-center gap-2"><KindTag item={item} />
        {item.childName ? <span className="flex items-center gap-1.5 text-[14px] font-semibold"><Face kid={{ id: item.childId ?? 0, name: item.childName, photoUrl: item.childPhotoUrl }} size={22} />{item.childName}</span>
          : <span className="flex items-center gap-1.5 text-[14px] font-semibold text-muted-foreground"><Users size={15} />Todos</span>}
      </div>
      {item.note && <p className="mt-2 text-[15px] leading-snug">“{item.note}”</p>}
      {item.hasPhoto && <Photo src={photo(item.id)} id={item.id} />}
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px] text-muted-foreground">
        {side === 'family' && <span>{item.driverName}, motorista</span>}
        {item.lat !== null && item.lng !== null && <a href={gmapsOpen(item.lat, item.lng)} target="_blank" rel="noreferrer" className="flex items-center gap-1 font-semibold text-[#0f8f80] dark:text-[#4fe0c9]"><MapPin size={13} />Onde foi</a>}
        {item.returnedAt ? <span className="flex items-center gap-1 font-semibold text-[#0f8f80] dark:text-[#4fe0c9]"><Check size={14} strokeWidth={3} />Devolvido</span> : item.childId && (item.ackAt
          ? <span className="flex items-center gap-1 font-semibold text-[#0f8f80] dark:text-[#4fe0c9]" data-testid={`log-ack-${item.id}`}><Check size={14} strokeWidth={3} />Ciente · {item.ackBy} {new Date(item.ackAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Bahia' })}</span>
          : side === 'driver' ? <span>Aguardando a família</span> : null)}
      </div>
      {side === 'family' && item.kind === 'objeto' && !item.returnedAt && <Link href={`/esquecido/${item.id}`} className="log-ack" data-testid={`log-objeto-${item.id}`}><Backpack size={16} />{item.wish ? 'Ver a entrega' : 'Combinar a entrega'}</Link>}
      {side === 'family' && item.kind !== 'objeto' && item.childId && !item.ackAt && onAck && <button onClick={() => onAck(item.id)} className="log-ack" data-testid={`log-ack-btn-${item.id}`}><Check size={16} strokeWidth={3} />Ciente</button>}
    </div>
  </div>;
}

function Book({ items, side, onAck, focus, photo }: { items: LogItem[]; side: 'driver' | 'family'; onAck?: (id: number) => void; focus?: number; photo: (id: number) => string }) {
  return <div className="space-y-4">{byDay(items).map(group => <div key={group.day}>
    <p className="log-day">{dayLabel(group.day)}</p>
    <div className="log-book">{group.items.map(item => <Entry key={item.id} item={item} side={side} onAck={onAck} focus={focus === item.id} photo={photo} />)}</div>
  </div>)}</div>;
}

/* ---------------------------------------------------------------- Motorista */

type DriverKidLite = { id: number; name: string; photoUrl: string | null };

type Pedido = { id: number; note: string; childName: string; byName: string; date: string; time: string };
/** Objetos que as famílias procuram. Some quando não há pedido aberto. */
export function PedidosObjetos({ code, onAchou }: { code: string; onAchou: () => unknown }) {
  const [items, setItems] = useState<Pedido[]>([]), [erro, setErro] = useState('');
  const load = useCallback(() => api<{ items: Pedido[] }>(`/driver/${code}/pedidos`).then(d => setItems(d.items)).catch(() => {}), [code]);
  useEffect(() => { load(); const t = setInterval(load, 30_000); return () => clearInterval(t); }, [load]);
  const responder = async (id: number, achou: boolean) => { setErro(''); try { await api(`/driver/${code}/pedidos/${id}`, { method: 'POST', body: JSON.stringify({ achou }) }); setItems(l => l.filter(i => i.id !== id)); if (achou) void onAchou(); } catch (e) { setErro((e as Error).message); load(); } };
  if (!items.length) return null;
  return <section data-testid="driver-pedidos"><h2 className="dv-h !mt-0">Os pais estão procurando</h2>{erro && <p className="mb-2 text-[14px] font-semibold text-destructive" role="alert">{erro}</p>}
    <div className="group-ios">{items.map(i => <div key={i.id} className="px-4 py-3.5" data-testid={`pedido-${i.id}`}><p className="text-[16.5px] font-semibold">{i.note}</p><p className="mt-0.5 text-[14px] text-muted-foreground">{i.childName}, a pedido de {i.byName} • {dayLabel(i.date)} às {i.time}</p>
      <div className="mt-3 flex gap-2.5"><button className="flex-1 rounded-full bg-foreground py-3 text-[15px] font-semibold text-background" onClick={() => void responder(i.id, true)} data-testid="pedido-achei">Achei</button><button className="flex-1 rounded-full bg-foreground/[.07] py-3 text-[15px] font-semibold" onClick={() => void responder(i.id, false)} data-testid="pedido-nao">Não está no transporte</button></div></div>)}</div></section>;
}

export function DriverLog({ code, kids, onObjeto }: { code: string; kids: DriverKidLite[]; onObjeto: () => void }) {
  const [kinds, setKinds] = useState<Kind[]>([]);
  const [items, setItems] = useState<LogItem[]>([]);
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<Kind | null>(null);
  const [picked, setPicked] = useState<number[]>([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState<string | null>(null);
  const sentTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [shot, setShot] = useState<{ preview: string; path?: string; busy: boolean; error?: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const takePhoto = async (file: File | undefined) => {
    if (!file) return;
    if (shot?.preview) URL.revokeObjectURL(shot.preview);
    let blob: Blob;
    try { blob = await shrink(file); } catch (e) { setShot(null); setError((e as Error).message); return; }
    const preview = URL.createObjectURL(blob);
    setShot({ preview, busy: true });
    try {
      const { uploadURL, objectPath } = await api<{ uploadURL: string; objectPath: string }>(`/driver/${code}/ocorrencias/foto-url`, { method: 'POST', body: '{}' });
      const put = await fetch(uploadURL, { method: 'PUT', headers: { 'Content-Type': 'image/jpeg' }, body: blob });
      if (!put.ok) throw new Error('A foto não subiu. Tente de novo.');
      setShot(s => s?.preview === preview ? { preview, path: objectPath, busy: false } : s);
    } catch (e) { setShot(s => s?.preview === preview ? { preview, busy: false, error: (e as Error).message || 'A foto não subiu. Tente de novo.' } : s); }
  };
  const dropPhoto = () => { if (shot?.preview) URL.revokeObjectURL(shot.preview); setShot(null); if (fileRef.current) fileRef.current.value = ''; };

  const load = useCallback(() => api<{ kinds: Kind[]; items: LogItem[] }>(`/driver/${code}/ocorrencias`).then(d => { setKinds(d.kinds); setItems(d.items); }).catch(() => {}), [code]);
  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t); }, [load]);

  const reset = () => { setKind(null); setPicked([]); setNote(''); setError(''); setBusy(false); dropPhoto(); };
  const close = () => { setOpen(false); reset(); };
  const needKid = kind && !kind.van && picked.length === 0;
  const send = async () => {
    if (!kind || needKid) return;
    setBusy(true); setError('');
    try {
      await api(`/driver/${code}/ocorrencias`, { method: 'POST', body: JSON.stringify({ kind: kind.id, childIds: picked, note, photo: shot?.path }) });
      const who = picked.length ? kids.filter(k => picked.includes(k.id)).map(k => k.name).join(', ') : 'todas as famílias do transporte';
      setSent(`Enviado para ${picked.length ? `a família de ${who}` : who}.`); close(); load();
      clearTimeout(sentTimer.current); sentTimer.current = setTimeout(() => setSent(null), 6000);
    } catch (e) { setError((e as Error).message); setBusy(false); }
  };

  const today = items.filter(i => dayLabel(i.date) === 'Hoje');
  return <section data-testid="driver-log">
    <div className="mb-2 flex items-baseline justify-between"><h2 className="font-display text-[20px] font-bold">Livro de ocorrências</h2><span className="text-[13.5px] text-muted-foreground">{today.length ? `${today.length} hoje` : 'Nada hoje'}</span></div>
    <button onClick={() => { setSent(null); setOpen(true); }} className="log-new" data-testid="log-new"><span className="log-new-icon"><BookOpenText size={22} /></span>
      <span className="min-w-0 flex-1 text-left"><strong>Registrar ocorrência</strong><small>Atraso, comportamento, criança que passou mal… os pais recebem na hora</small></span></button>
    {sent && <p className="mt-2.5 flex items-center gap-2 rounded-2xl bg-[#e9f8f6] px-4 py-3 text-[14px] font-semibold text-[#0b6f63] dark:bg-[#12302d] dark:text-[#4fe0c9]" data-testid="log-sent"><Check size={16} strokeWidth={3} />{sent}</p>}
    {items.length > 0 && <div className="mt-3"><Book items={items.slice(0, 12)} side="driver" photo={id => `/api/driver/${code}/ocorrencias/${id}/foto?k=${encodeURIComponent(driverKey(code) ?? '')}`} /></div>}

    {open && <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-3 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="log-title" data-testid="log-sheet">
      <div className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-[28px] bg-background p-5 shadow-2xl">
        <div className="flex items-center justify-between"><h2 id="log-title" className="font-display text-[22px] font-bold">{kind ? kind.label : 'O que aconteceu?'}</h2>
          <button onClick={close} className="grid h-9 w-9 place-items-center rounded-full bg-foreground/[.06]" aria-label="Fechar"><X size={18} /></button></div>
        {!kind ? <div className="mt-4 grid grid-cols-2 gap-2.5">{kinds.map(k => { const Icon = ICON[k.id] ?? PenLine; return <button key={k.id} onClick={() => { if (k.id === 'objeto') { close(); onObjeto(); } else setKind(k); }} className={`log-kind ${TONE[k.id] ?? ''}`} data-testid={`log-kind-${k.id}`}><Icon size={24} /><span>{k.label}</span></button>; })}</div> : <>
          <p className="mt-3 text-[14px] font-semibold">{kind.todos ? 'Todas as famílias e as escolas ficam sabendo.' : kind.van ? 'Com qual criança? (ou todas)' : 'Com qual criança?'}</p>
          {!kind.todos && <div className="mt-2 flex flex-wrap gap-2">
            {kind.van && <button onClick={() => setPicked([])} className={`log-kid ${picked.length === 0 ? 'is-on' : ''}`} data-testid="log-kid-all"><Users size={18} />Todos</button>}
            {kids.map(k => <button key={k.id} onClick={() => setPicked(p => p.includes(k.id) ? p.filter(x => x !== k.id) : [...p, k.id])} className={`log-kid ${picked.includes(k.id) ? 'is-on' : ''}`} data-testid={`log-kid-${k.id}`}><Face kid={k} size={26} />{k.name}</button>)}
          </div>}
          {QUICK[kind.id]?.length > 0 && <><p className="mt-4 text-[14px] font-semibold">Toque para escrever</p>
            <div className="mt-2 flex flex-wrap gap-2">{QUICK[kind.id].map(q => <button key={q} onClick={() => setNote(q)} className={`log-quick ${note === q ? 'is-on' : ''}`}>{q}</button>)}</div></>}
          <input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={e => takePhoto(e.target.files?.[0])} data-testid="log-file" />
          {shot ? <div className="log-shot" data-testid="log-shot">
            <img src={shot.preview} alt="Foto tirada" />
            <div className="min-w-0 flex-1"><p className="text-[14.5px] font-semibold">{shot.busy ? 'Enviando a foto…' : shot.error ? shot.error : 'Foto pronta'}</p>
              <div className="mt-1.5 flex gap-3 text-[13.5px] font-semibold"><button onClick={() => fileRef.current?.click()} className="text-[#0f8f80] dark:text-[#4fe0c9]">Tirar outra</button><button onClick={dropPhoto} className="text-muted-foreground" data-testid="log-shot-remove">Remover</button></div></div>
          </div> : <button onClick={() => fileRef.current?.click()} className="log-photo-btn" data-testid="log-photo-btn"><Camera size={20} />Tirar foto <small>opcional</small></button>}
          <textarea value={note} onChange={e => setNote(e.target.value.slice(0, 400))} rows={3} placeholder={kind.id === 'outro' ? 'Escreva o que aconteceu' : 'Detalhes (opcional)'} className="mt-3 w-full rounded-2xl border border-input bg-card px-4 py-3 text-[15px] outline-none focus:border-primary" data-testid="log-note" />
          {kind.alert && <p className="mt-2 flex items-start gap-2 rounded-2xl bg-[#ffe5e2] px-3.5 py-2.5 text-[13.5px] font-semibold text-[#8a1c12] dark:bg-[#3a1512] dark:text-[#ffb4aa]"><HeartPulse size={16} className="mt-0.5 shrink-0" />Este aviso chega mesmo para quem desligou as notificações.</p>}
          {error && <p className="mt-2 text-[14px] font-semibold text-destructive" data-testid="log-error">{error}</p>}
          <button onClick={send} disabled={busy || !!shot?.busy || !!needKid || (kind.id === 'outro' && note.trim().length < 3)} className="mt-4 w-full rounded-2xl bg-foreground py-3.5 text-[16px] font-semibold text-background disabled:opacity-50" data-testid="log-send">{busy ? 'Enviando…' : shot?.busy ? 'Enviando a foto…' : needKid ? 'Escolha a criança' : 'Enviar aos pais'}</button>
          <button onClick={reset} className="mt-2 w-full rounded-2xl py-3 text-[15px] font-semibold text-muted-foreground">Trocar o tipo</button>
          <p className="mt-1 text-center text-[12.5px] text-muted-foreground">Fica no livro com hora e local. Não dá para apagar.</p>
        </>}
      </div>
    </div>}
  </section>;
}

/* ---------------------------------------------------------------- Família */

/** Registros do motorista, dentro do Histórico. */
export function LogBook() {
  const [items, setItems] = useState<LogItem[] | null>(null);
  const [vans, setVans] = useState<{ id: number; driverName: string }[]>([]);
  const [err, setErr] = useState('');
  const focus = useMemo(() => Number(new URLSearchParams(window.location.search).get('id')) || undefined, []);
  const load = useCallback(() => api<{ items: LogItem[]; vans: { id: number; driverName: string }[] }>('/ocorrencias').then(d => { setItems(d.items); setVans(d.vans); }).catch(e => setErr((e as Error).message)), []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (focus && items) document.getElementById(`o-${focus}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, [focus, items]);
  const ack = async (id: number) => {
    try { const r = await api<{ ackAt: string; ackBy: string }>(`/ocorrencias/${id}/ciente`, { method: 'POST', body: '{}' }); setItems(list => list?.map(i => i.id === id ? { ...i, ...r } : i) ?? null); }
    catch (e) { setErr((e as Error).message); }
  };
  const pending = items?.filter(i => i.childId && !i.ackAt).length ?? 0;
  return <div className="max-w-2xl">
    <div className="max-w-2xl space-y-4">
      {err && <Card><p className="font-semibold">{err}</p></Card>}
      {pending > 0 && <p className="rounded-2xl bg-[#fff4dc] px-4 py-3 text-[14px] font-semibold text-[#7a4b00] dark:bg-[#3a2a08] dark:text-[#ffd58a]" data-testid="log-pending">{pending === 1 ? '1 recado esperando sua resposta' : `${pending} recados esperando sua resposta`}</p>}
      {items && items.length === 0 && <Card data-testid="log-empty"><span className="grid h-12 w-12 place-items-center rounded-2xl bg-[#e9f8f6] text-[#0f8f80] dark:bg-[#12302d] dark:text-[#4fe0c9]"><BookOpenText size={24} /></span>
        <p className="mt-3 text-[17px] font-bold">Nenhuma ocorrência</p><p className="mt-1 text-[14.5px] text-muted-foreground">{vans.length ? 'Quando o motorista registrar algo no trajeto (um atraso, um objeto esquecido), aparece aqui e você recebe um aviso na hora.' : 'Conecte a criança ao transporte em Crianças para receber as ocorrências do transporte.'}</p></Card>}
      {items && items.length > 0 && <Card className="p-3 md:p-4"><Book items={items} side="family" onAck={ack} focus={focus} photo={id => `/api/ocorrencias/${id}/foto`} /></Card>}
    </div></div>;
}
