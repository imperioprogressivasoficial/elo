import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'wouter';
import QRCode from 'qrcode';
import { BadgeCheck, Camera, ChevronRight, Gift, Printer, Share2, Trash2, UserPlus, X } from 'lucide-react';
import { Card, Logo } from '@/components/elo-ui';
import { shrink } from '@/ocorrencias';
import { ago, api } from '@/trajeto';
import './equipe.css';

type Helper = { id: number; name: string; lastSeenAt: string | null; url: string };
type Kit = { families: number; items: string[]; levels: { level: 'adesivo' | 'kit'; goal: number; count: number; reached: boolean; request: { status: string; trackingCode: string | null } | null }[] };

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => { const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', esc); return () => window.removeEventListener('keydown', esc); }, [onClose]);
  return <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center" role="dialog" aria-modal="true" aria-label={title} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
    <div className="max-h-[88dvh] w-full max-w-md overflow-y-auto rounded-t-[30px] bg-background p-5 pb-[calc(env(safe-area-inset-bottom)+22px)] sm:rounded-[30px]">
      <div className="mb-3 flex items-center justify-between gap-3"><h2 className="font-display text-[23px] font-bold leading-tight">{title}</h2><button onClick={onClose} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-foreground/[.07]" aria-label="Fechar"><X size={18} /></button></div>
      {children}
    </div></div>;
}
const field = 'w-full rounded-2xl border border-input bg-card px-4 py-3 text-[16px] outline-none focus:border-primary';
const main = 'flex w-full items-center justify-center gap-2 rounded-2xl bg-foreground py-3.5 text-[16px] font-semibold text-background disabled:opacity-50';

/** Bloco do motorista: crachá, auxiliares e brindes. */
export function DriverTeam({ code, badge, demo, photo, onChanged }: { code: string; badge?: string; demo: boolean; photo: string; onChanged: () => void }) {
  const [open, setOpen] = useState<'aux' | 'kit' | null>(null);
  const [helpers, setHelpers] = useState<Helper[]>([]);
  const [kit, setKit] = useState<Kit | null>(null);
  const [msg, setMsg] = useState('');
  const load = useCallback(() => { api<{ items: Helper[] }>(`/driver/${code}/auxiliares`).then(r => setHelpers(r.items)).catch(() => undefined); api<Kit>(`/driver/${code}/kit`).then(setKit).catch(() => undefined); }, [code]);
  useEffect(() => { load(); }, [load]);
  const send = async (file?: File) => {
    if (!file) return; setMsg('Enviando a foto…');
    try {
      const blob = await shrink(file, 900);
      const { uploadURL, objectPath } = await api<{ uploadURL: string; objectPath: string }>(`/driver/${code}/foto-url`, { method: 'POST', body: '{}' });
      const put = await fetch(uploadURL, { method: 'PUT', body: blob, headers: { 'Content-Type': 'image/jpeg' } }); if (!put.ok) throw new Error('A foto não chegou. Tente de novo.');
      await api(`/driver/${code}/dados`, { method: 'PUT', body: JSON.stringify({ photo: objectPath }) }); setMsg(''); onChanged();
    } catch (e) { setMsg((e as Error).message); }
  };
  const goal = kit?.levels.find(l => !l.request) ?? kit?.levels[kit.levels.length - 1];
  const kitText = !kit || !goal ? '' : goal.request ? (goal.request.status === 'enviado' ? `${goal.level === 'kit' ? 'Kit' : 'Adesivo'} enviado` : 'Pedido recebido') : goal.reached ? `${goal.level === 'kit' ? 'Kit' : 'Adesivo'} liberado. Diga onde entregar` : `${goal.count} de ${goal.goal} ${goal.goal === 1 ? 'família' : 'famílias'} para ganhar o ${goal.level === 'kit' ? 'kit' : 'adesivo'}`;
  return <section>
    <h2 className="mb-2 font-display text-[20px] font-bold">Meu transporte</h2>
    <div className="group-ios">
      {badge && <div className="flex items-center gap-3.5 px-4 py-3.5"><label className="relative grid h-11 w-11 shrink-0 cursor-pointer place-items-center rounded-full bg-[#e2f6f3] text-[#0f8f80] dark:bg-[#12302d] dark:text-[#4fe0c9]" aria-label="Trocar minha foto">{photo ? <img src={photo} alt="" className="h-11 w-11 rounded-full object-cover" /> : <Camera size={19} />}{!demo && <input type="file" accept="image/*" className="sr-only" onChange={e => { send(e.target.files?.[0]); e.target.value = ''; }} data-testid="input-driver-photo" />}</label><a href={`/cracha/${badge}`} className="flex min-w-0 flex-1 items-center gap-3" data-testid="link-badge"><span className="min-w-0 flex-1"><b className="block text-[16px] font-semibold">Meu crachá</b><small className="block truncate text-[13.5px] text-muted-foreground">{photo ? 'Mostre na escola e aos pais' : 'Toque na câmera para pôr sua foto'}</small></span><ChevronRight size={18} className="opacity-50" /></a></div>}
      <button className="flex w-full items-center gap-3.5 px-4 py-3.5 text-left" onClick={() => setOpen('aux')} data-testid="button-helpers"><span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#e2f6f3] text-[#0f8f80] dark:bg-[#12302d] dark:text-[#4fe0c9]"><UserPlus size={19} /></span><span className="min-w-0 flex-1"><b className="block text-[16px] font-semibold">Auxiliares</b><small className="block truncate text-[13.5px] text-muted-foreground">{helpers.length ? helpers.map(h => h.name).join(', ') : 'Outra pessoa aproxima as pulseiras por você'}</small></span><ChevronRight size={18} className="opacity-50" /></button>
      {kit && goal && <button className="flex w-full items-center gap-3.5 px-4 py-3.5 text-left" onClick={() => setOpen('kit')} data-testid="button-kit"><span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#fff1d6] text-[#a86500] dark:bg-[#3a2a08] dark:text-[#ffd58a]"><Gift size={19} /></span><span className="min-w-0 flex-1"><b className="block text-[16px] font-semibold">Meus brindes</b><small className="block truncate text-[13.5px] text-muted-foreground">{kitText}</small></span><ChevronRight size={18} className="opacity-50" /></button>}
    </div>
    {msg && <p className="mt-2 text-[14px] font-medium" role="status">{msg}</p>}
    {open === 'aux' && <Helpers code={code} items={helpers} onChange={load} onClose={() => setOpen(null)} />}
    {open === 'kit' && kit && <KitSheet code={code} kit={kit} demo={demo} onChange={load} onClose={() => setOpen(null)} />}
  </section>;
}

function Helpers({ code, items, onChange, onClose }: { code: string; items: Helper[]; onChange: () => void; onClose: () => void }) {
  const [name, setName] = useState(''); const [shown, setShown] = useState<Helper | null>(null); const [img, setImg] = useState(''); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => { setImg(''); if (shown) QRCode.toDataURL(shown.url, { margin: 1, width: 560, color: { dark: '#0b1f1e', light: '#ffffff' } }).then(setImg); }, [shown]);
  const add = async (e: React.FormEvent) => { e.preventDefault(); setError(''); setBusy(true); try { const h = await api<Helper>(`/driver/${code}/auxiliares`, { method: 'POST', body: JSON.stringify({ name }) }); setName(''); setShown(h); onChange(); } catch (err) { setError((err as Error).message); } setBusy(false); };
  const drop = async (h: Helper) => { if (!confirm(`Tirar o acesso de ${h.name}? Vale na hora.`)) return; try { await api(`/driver/${code}/auxiliares/${h.id}`, { method: 'DELETE' }); setShown(null); onChange(); } catch (err) { setError((err as Error).message); } };
  if (shown) return <Sheet title={`Acesso de ${shown.name}`} onClose={() => setShown(null)}><p className="text-[15px] text-muted-foreground">{shown.name} aponta a câmera do celular e entra direto, sem senha. Cada leitura fica no nome de quem fez.</p>{img ? <img src={img} alt={`QR Code de ${shown.name}`} className="mx-auto my-4 w-full max-w-[250px] rounded-2xl bg-white p-3" data-testid="helper-qr" data-url={shown.url} /> : <div className="skeleton mx-auto my-4 aspect-square w-full max-w-[250px] rounded-2xl" />}<a className={main} href={`https://wa.me/?text=${encodeURIComponent(`${shown.name}, este é o seu acesso de auxiliar no ELO Transporte. Não repasse: ${shown.url}`)}`} target="_blank" rel="noreferrer">Enviar no WhatsApp</a><button onClick={() => drop(shown)} className="mt-2 w-full rounded-2xl py-3 text-[15px] font-semibold text-destructive">Tirar o acesso</button></Sheet>;
  return <Sheet title="Auxiliares" onClose={onClose}><p className="text-[15px] text-muted-foreground">O auxiliar aproxima as pulseiras enquanto você dirige. Vê a rota e a ficha das crianças. Não vê seus ganhos.</p>
    {items.length > 0 && <div className="group-ios mt-4">{items.map(h => <div key={h.id} className="flex items-center gap-3 px-4 py-3"><button className="min-w-0 flex-1 text-left" onClick={() => setShown(h)}><b className="block truncate text-[16px] font-semibold">{h.name}</b><small className="text-[13px] text-muted-foreground">{h.lastSeenAt ? `Usou há ${ago(h.lastSeenAt, Date.now())}` : 'Ainda não entrou'}</small></button><button onClick={() => setShown(h)} className="rounded-full bg-foreground/[.07] px-3.5 py-2 text-[13.5px] font-semibold">QR Code</button><button onClick={() => drop(h)} className="grid h-9 w-9 place-items-center rounded-full text-destructive" aria-label={`Tirar o acesso de ${h.name}`}><Trash2 size={17} /></button></div>)}</div>}
    <form onSubmit={add} className="mt-4 space-y-2.5"><input value={name} onChange={e => setName(e.target.value)} placeholder="Nome do auxiliar" aria-label="Nome do auxiliar" maxLength={60} className={field} data-testid="input-helper" />{error && <p className="text-[14px] font-semibold text-destructive" role="alert">{error}</p>}<button className={main} disabled={busy || name.trim().length < 2} data-testid="button-helper-add">Criar acesso</button></form></Sheet>;
}

const ITEM = { adesivo: 'Adesivo do veículo', kit: 'Kit ELO' } as const;
function KitSheet({ code, kit, demo, onChange, onClose }: { code: string; kit: Kit; demo: boolean; onChange: () => void; onClose: () => void }) {
  const [ask, setAsk] = useState<'adesivo' | 'kit' | null>(null); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const [f, setF] = useState({ name: '', phone: '', cep: '', street: '', number: '', complement: '', neighborhood: '', city: '', state: '', size: '' });
  const cep = async (v: string) => { const d = v.replace(/\D/g, '').slice(0, 8); setF(x => ({ ...x, cep: d })); if (d.length === 8) try { const r = await (await fetch(`https://viacep.com.br/ws/${d}/json/`)).json() as Record<string, string>; if (!('erro' in r)) setF(x => ({ ...x, street: r.logradouro || x.street, neighborhood: r.bairro || x.neighborhood, city: r.localidade || x.city, state: r.uf || x.state })); } catch { /* preenche à mão */ } };
  const send = async (e: React.FormEvent) => { e.preventDefault(); setError(''); setBusy(true); try { await api(`/driver/${code}/kit`, { method: 'POST', body: JSON.stringify({ ...f, level: ask }) }); setAsk(null); onChange(); } catch (err) { setError((err as Error).message); } setBusy(false); };
  const inp = (k: keyof typeof f, label: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => <label className="block"><span className="mb-1 block text-[13px] font-semibold">{label}</span><input value={f[k]} onChange={e => setF({ ...f, [k]: e.target.value })} className={field} {...extra} /></label>;
  if (ask) return <Sheet title="Onde entregar" onClose={() => setAsk(null)}><form onSubmit={send} className="space-y-3">{inp('name', 'Nome completo', { autoComplete: 'name' })}{inp('phone', 'Celular', { autoComplete: 'tel', inputMode: 'tel' })}{inp('cep', 'CEP', { inputMode: 'numeric', autoComplete: 'postal-code', onChange: e => cep(e.target.value) })}{inp('street', 'Rua')}<div className="grid grid-cols-2 gap-3">{inp('number', 'Número')}{inp('complement', 'Complemento')}</div>{inp('neighborhood', 'Bairro')}<div className="grid grid-cols-[1fr_84px] gap-3">{inp('city', 'Cidade')}{inp('state', 'UF', { maxLength: 2 })}</div>{ask === 'kit' && <label className="block"><span className="mb-1 block text-[13px] font-semibold">Tamanho da blusa</span><select value={f.size} onChange={e => setF({ ...f, size: e.target.value })} className={field}><option value="">Escolha</option>{['P', 'M', 'G', 'GG', 'XG'].map(s => <option key={s}>{s}</option>)}</select></label>}{error && <p className="text-[14px] font-semibold text-destructive" role="alert">{error}</p>}<button className={main} disabled={busy}>Pedir entrega</button></form></Sheet>;
  return <Sheet title="Meus brindes" onClose={onClose}><p className="text-[15px] text-muted-foreground">Conta cada família que assina pelo seu código. Hoje são <b className="text-foreground">{kit.families}</b>.</p><div className="mt-4 grid gap-3">{kit.levels.map(l => <div key={l.level} className="rounded-[22px] bg-card p-4"><div className="flex items-baseline justify-between gap-3"><b className="text-[17px]">{ITEM[l.level]}</b><span className="text-[14px] text-muted-foreground">{l.goal} {l.goal === 1 ? 'família' : 'famílias'}</span></div>{l.level === 'kit' && <p className="mt-1 text-[14px] text-muted-foreground">{kit.items.join(', ')}. Conta a família depois de 30 dias de plano{l.count < kit.families ? `: ${l.count} até agora` : ''}.</p>}<div className="my-3 h-2 overflow-hidden rounded-full bg-foreground/[.08]"><i className="block h-full rounded-full bg-gradient-to-r from-[#12b5a2] to-[#7fe3d6]" style={{ width: `${Math.min(100, l.count / l.goal * 100)}%` }} /></div>{l.request ? <p className="text-[14.5px] font-semibold text-[#0f8f80]">{l.request.status === 'enviado' ? `Enviado${l.request.trackingCode ? ` · ${l.request.trackingCode}` : ''}` : 'Pedido recebido. Avisamos quando sair.'}</p> : l.reached ? <button className={main} disabled={demo} onClick={() => setAsk(l.level)}>{demo ? 'Liberado' : 'Dizer onde entregar'}</button> : <p className="text-[14px] text-muted-foreground">Faltam {l.goal - kit.families}.</p>}</div>)}</div></Sheet>;
}

/** Página pública do crachá. É o que abre quando alguém aponta a câmera para o crachá do motorista. */
export function CrachaPage() {
  const { badge = '' } = useParams<{ badge: string }>();
  type B = { badge: string; driverName: string; photoUrl: string | null; plate: string | null; model: string | null; company: string | null; active: boolean; demo: boolean; url: string };
  const [b, setB] = useState<B | null>(null); const [error, setError] = useState(''); const [qr, setQr] = useState('');
  const card = useRef<HTMLDivElement>(null);
  useEffect(() => { document.title = 'Crachá ELO'; api<B>(`/cracha/${badge}`).then(r => { setB(r); QRCode.toDataURL(r.url, { margin: 0, width: 480, color: { dark: '#0b1f1e', light: '#ffffff' } }).then(setQr); }).catch(e => setError((e as Error).message)); }, [badge]);
  return <div className="cr-page"><div className="cr-bar"><Logo label="Transporte" href="/" /></div>
    {error && <Card className="mx-auto max-w-sm"><p className="text-[18px] font-bold">Crachá não encontrado</p><p className="mt-1 text-[15px] text-muted-foreground">Confira o código com o motorista.</p></Card>}
    {b && <><div ref={card} className="cr" data-testid="badge-card">
      <div className="cr-hole" aria-hidden="true" />
      <div className="cr-brand"><Logo light label="Transporte" href="/" /></div>
      <div className="cr-ph">{b.photoUrl ? <img src={b.photoUrl} alt={`Foto de ${b.driverName}`} /> : <span>{b.driverName.slice(0, 1)}</span>}</div>
      <h1>{b.driverName}</h1><p className="cr-role">Motorista{b.company ? ` · ${b.company}` : ''}</p>
      <dl>{b.plate && <div><dt>Placa</dt><dd>{b.plate}</dd></div>}{b.model && <div><dt>Veículo</dt><dd>{b.model}</dd></div>}</dl>
      <div className="cr-qr">{qr && <img src={qr} alt="QR Code do crachá" />}<p>Aponte a câmera para conferir</p></div>
    </div>
    <p className={`cr-ok ${b.active ? '' : 'off'}`}>{b.active ? <><BadgeCheck size={19} />{b.demo ? 'Crachá de demonstração' : 'Motorista cadastrado no ELO'}</> : 'Cadastro pausado'}</p>
    <div className="cr-act"><button onClick={() => window.print()}><Printer size={18} />Imprimir</button>{'share' in navigator && <button onClick={() => navigator.share({ title: 'Crachá ELO', url: b.url }).catch(() => undefined)}><Share2 size={18} />Enviar</button>}</div></>}
  </div>;
}
