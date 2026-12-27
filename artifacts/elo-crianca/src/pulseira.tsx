import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useSearch } from 'wouter';
import { ArrowLeft, Check, ChevronRight, Keyboard, Nfc, QrCode, RefreshCw, Wallet } from 'lucide-react';
import { getListChildrenQueryKey, useListChildren } from '@workspace/api-client-react';
import { LostModeCard } from '@/achados';
import { Button, EmptyState, PageHeader, Skeleton } from '@/components/elo-ui';
import { useQrCamera } from '@/camera-qr';
import { bandCodeFrom, nfcSupported, useNfc } from '@/nfc';
import { tocar } from '@/som';
import { api, Face, kidName, type Kid } from '@/trajeto';

export type Pulseira = { code: string | null; color: string | null; size: string | null; active: boolean; linkedAt: string | null };
const CORES = ['amarelo', 'azul', 'preto', 'tiffany', 'verde', 'vermelho'];
const foto = (cor: string | null) => `/pulseira/${cor && CORES.includes(cor) ? cor : 'tiffany'}.webp`;
const dia = (v: string) => new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long' }).format(new Date(v));
const iphone = () => /iPhone|iPad|iPod/.test(navigator.userAgent);

/** "Minha pulseira chegou": lê a pulseira, escolhe a criança e pronto. */
export function AtivarPulseira({ kids, inicial, onClose, onDone }: { kids: Kid[]; inicial?: number; onClose: () => void; onDone: () => void }) {
  const [modo, setModo] = useState<'menu' | 'nfc' | 'camera' | 'digitar'>('menu'), [codigo, setCodigo] = useState(''), [texto, setTexto] = useState('');
  const [quem, setQuem] = useState<number | null>(inicial ?? (kids.length === 1 ? kids[0].id : null)), [erro, setErro] = useState(''), [salvando, setSalvando] = useState(false), [feita, setFeita] = useState<Pulseira | null>(null);
  const achou = useCallback((t: string) => { const c = bandCodeFrom(t); if (!c) { setErro('Esta não parece uma pulseira do ELO.'); return; } tocar('leitura_ok'); setErro(''); setCodigo(c); setModo('menu'); }, []);
  const nfc = useNfc(achou), cam = useQrCamera(achou), temNfc = nfcSupported();
  useEffect(() => { if (modo === 'nfc') void nfc.start(); else nfc.stop(); if (modo === 'camera') void cam.start(); else cam.stop(); }, [modo]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const old = document.body.style.overflow; document.body.style.overflow = 'hidden'; const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', esc); return () => { document.body.style.overflow = old; window.removeEventListener('keydown', esc); }; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const kid = kids.find(k => k.id === quem);
  const ativar = async () => {
    if (!kid) return; setSalvando(true); setErro('');
    try { setFeita(await api<Pulseira>(`/children/${kid.id}/band/link`, { method: 'POST', body: JSON.stringify({ code: codigo }) })); tocar('sucesso'); onDone(); } catch (e) { setErro((e as Error).message); } finally { setSalvando(false); }
  };
  const voltar = () => { setErro(''); if (codigo) setCodigo(''); else if (modo !== 'menu') setModo('menu'); else onClose(); };
  return createPortal(<div className="end" role="dialog" aria-modal="true" aria-label="Ativar pulseira" data-testid="ativar-pulseira"><div className="end-l"><div className="end-in flex min-h-[100dvh] flex-col pb-[calc(env(safe-area-inset-bottom)+22px)] pt-[calc(env(safe-area-inset-top)+12px)]">
    {!feita && <button className="topo-bt" onClick={voltar} aria-label="Voltar" data-testid="ativar-voltar"><ArrowLeft size={22} /></button>}
    {feita && kid ? <div className="flex flex-1 flex-col"><div className="my-auto text-center" data-testid="ativar-pronto"><img src={foto(feita.color)} alt="" className="mx-auto h-[230px] w-auto drop-shadow-xl" /><h2 className="mt-7 text-[30px] font-bold leading-[1.08] tracking-[-.04em]">Pulseira ativada</h2><p className="mx-auto mt-2.5 max-w-[30ch] text-[17px] leading-relaxed text-foreground/75">Pode colocar no pulso de {kidName(kid)}. No próximo embarque você já recebe o aviso.</p></div><Button className="w-full !rounded-[16px] !py-4 !text-[17px]" onClick={onClose} data-testid="ativar-fim">Pronto</Button></div>
      : codigo ? <div className="flex flex-1 flex-col"><h2 className="mt-5 text-[30px] font-bold leading-[1.08] tracking-[-.04em]">De quem é esta pulseira?</h2><p className="mt-2 text-[16px] text-foreground/75">Código <b className="tracking-[.1em]" data-testid="ativar-codigo">{codigo}</b></p>
        <div className="mt-5 space-y-2.5" role="radiogroup" aria-label="Criança">{kids.map(k => <button key={k.id} role="radio" aria-checked={quem === k.id} onClick={() => { tocar('toque'); setQuem(k.id); }} className={`flex w-full items-center gap-4 rounded-[22px] p-3.5 text-left ${quem === k.id ? 'shadow-[inset_0_0_0_2.5px_var(--rosa)]' : 'shadow-[inset_0_0_0_1px_hsl(var(--foreground)/.14)]'}`} data-testid={`ativar-crianca-${k.id}`}><Face kid={k} size={58} /><b className="flex-1 text-[19px] tracking-[-.02em]">{kidName(k)}</b>{quem === k.id && <Check size={24} strokeWidth={2.6} className="mr-1 text-[var(--rosa)]" />}</button>)}</div>
        {erro && <p className="mt-4 text-[15.5px] font-semibold text-destructive" role="alert" data-testid="ativar-erro">{erro}</p>}
        <div className="mt-auto pt-8"><Button className="w-full !rounded-[16px] !py-4 !text-[17px]" disabled={!kid || salvando} onClick={() => void ativar()} data-testid="ativar-confirmar">{salvando ? 'Ativando…' : kid ? `Ativar para ${kidName(kid)}` : 'Escolha a criança'}</Button></div></div>
        : <><h2 className="mt-5 text-[30px] font-bold leading-[1.08] tracking-[-.04em]">{modo === 'digitar' ? 'Digite o código' : modo === 'camera' ? 'Aponte para o QR Code' : modo === 'nfc' ? 'Aproxime o celular' : 'Vamos ler a pulseira'}</h2>
          {modo === 'menu' && <div className="mt-6 space-y-3">
            {temNfc ? <button className="pul-op" onClick={() => setModo('nfc')} data-testid="ativar-nfc"><Nfc /><span className="flex-1"><b>Aproximar o celular</b><small>Encoste a parte de trás na pulseira</small></span><ChevronRight size={20} className="text-foreground/35" /></button>
              : iphone() && <div className="pul-op"><Nfc /><span className="flex-1"><b>Aproximar o celular</b><small>Encoste o topo do iPhone na pulseira e toque no aviso que aparece na tela</small></span></div>}
            <button className="pul-op" onClick={() => setModo('camera')} data-testid="ativar-camera"><QrCode /><span className="flex-1"><b>Ler o QR Code</b><small>Com a câmera do celular</small></span><ChevronRight size={20} className="text-foreground/35" /></button>
            <button className="pul-op" onClick={() => setModo('digitar')} data-testid="ativar-digitar"><Keyboard /><span className="flex-1"><b>Digitar o código</b><small>São 8 letras e números</small></span><ChevronRight size={20} className="text-foreground/35" /></button>
          </div>}
          {modo === 'nfc' && <div className="my-auto text-center"><img src={foto(null)} alt="" className="mx-auto h-[220px] w-auto" /><p className="mt-6 text-[17px] font-semibold">{nfc.on ? 'Encoste e espere um segundo' : 'Ligando a leitura…'}</p>{nfc.error && <p className="mt-2 text-[15.5px] font-semibold text-destructive" role="alert">{nfc.error}</p>}</div>}
          <div className={modo === 'camera' ? 'mt-6' : 'hidden'}><div className="pul-cam"><video ref={cam.video} playsInline muted /></div>{cam.error && <p className="mt-4 text-[15.5px] font-semibold text-destructive" role="alert">{cam.error}</p>}</div>
          {modo === 'digitar' && <form className="mt-6" onSubmit={e => { e.preventDefault(); achou(texto); }}><input autoFocus value={texto} onChange={e => { setErro(''); setTexto(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8)); }} placeholder="ABCD1234" aria-label="Código da pulseira" autoCapitalize="characters" autoComplete="off" className="w-full rounded-[20px] bg-foreground/[.06] px-4 py-4 text-center text-[27px] font-bold tracking-[.2em] outline-none placeholder:text-foreground/25 focus:ring-2 focus:ring-[#0f9a88]" data-testid="ativar-input" /><Button className="mt-4 w-full !rounded-[16px] !py-4 !text-[17px]" disabled={texto.length !== 8} data-testid="ativar-continuar">Continuar</Button></form>}
          {erro && <p className="mt-4 text-[15.5px] font-semibold text-destructive" role="alert">{erro}</p>}</>}
  </div></div></div>, document.body);
}

/** A pulseira de uma criança. A cor é a que a família recebeu: aqui só aparece. */
export function PulseiraDe({ kid, kids, comNome = false }: { kid: Kid; kids: Kid[]; comNome?: boolean }) {
  const [p, setP] = useState<Pulseira | null>(null), [ativar, setAtivar] = useState(false), [perdeu, setPerdeu] = useState(false), [msg, setMsg] = useState(''), [erro, setErro] = useState('');
  const load = useCallback(() => { api<Pulseira>(`/children/${kid.id}/band`).then(setP).catch(e => setErro((e as Error).message)); }, [kid.id]);
  useEffect(load, [load]);
  const trocar = async () => { setErro(''); try { setP(await api<Pulseira>(`/children/${kid.id}/band/replace`, { method: 'POST', body: '{}' })); setPerdeu(false); setMsg('A pulseira antiga parou de funcionar. Enquanto a nova não chega, use o cartão no celular.'); } catch (e) { setErro((e as Error).message); } };
  if (!p) return erro ? <p className="font-semibold text-destructive">{erro}</p> : <Skeleton className="h-64 !rounded-[26px]" />;
  const nome = kidName(kid);
  return <section data-testid={`pulseira-${kid.id}`} data-ativa={p.active}>
    <div className="pul-foto"><img src={foto(p.color)} alt={p.color ? `Pulseira ${p.color}` : 'Pulseira ELO'} className={p.active ? '' : 'opacity-45 grayscale'} /></div>
    <div className="mt-4 flex items-center gap-3">{comNome && <Face kid={kid} size={46} />}<div className="min-w-0 flex-1"><p className="truncate text-[20px] font-bold tracking-[-.025em]">{comNome ? nome : p.active ? 'Pulseira ativa' : 'Ainda não ativada'}</p><p className="text-[15px] text-foreground/70">{comNome && (p.active ? 'Ativa' : 'Ainda não ativada')}{!comNome && (p.active ? p.linkedAt ? `Desde ${dia(p.linkedAt)}` : 'Em uso' : 'Ative quando ela chegar')}{comNome && p.active && p.linkedAt ? ` desde ${dia(p.linkedAt)}` : ''}</p></div></div>
    {msg && <p className="mt-3 text-[15.5px] font-semibold text-[#0a7568] dark:text-[#6fe0d1]" role="status">{msg}</p>}{erro && <p className="mt-3 text-[15px] font-semibold text-destructive" role="alert">{erro}</p>}
    {perdeu && <div ref={e => e?.scrollIntoView({ block: 'center', behavior: 'smooth' })} className="mt-4 rounded-[20px] bg-foreground/[.06] p-4"><p className="text-[17px] font-bold">Bloquear a pulseira de {nome}?</p><p className="mt-1 text-[15px] text-foreground/75">O motorista e a escola não conseguem mais ler a antiga.</p><div className="mt-4 flex gap-2"><Button variant="danger" onClick={() => void trocar()} data-testid="button-band-replace">Bloquear</Button><Button variant="ghost" onClick={() => setPerdeu(false)}>Cancelar</Button></div></div>}
    {!p.active && <Button className="mt-4 w-full !rounded-[16px] !py-4 !text-[17px]" onClick={() => { setMsg(''); setAtivar(true); }} data-testid={`button-chegou-${kid.id}`}>Minha pulseira chegou</Button>}
    <div className="mt-3">
      <Link href={`/criancas/${kid.id}/cartao`} className="lin" data-testid="link-kid-card"><Wallet /><span>Cartão no celular<small>QR Code que vale como a pulseira</small></span><ChevronRight size={20} className="ir" /></Link>
      {!p.active && <Link href={`/ajuda?falar=${encodeURIComponent(`Preciso de outra pulseira para ${nome}.`)}`} className="lin" data-testid="link-pedir-pulseira"><RefreshCw /><span>Pedir outra pulseira<small>A equipe do ELO responde com o preço e o prazo</small></span><ChevronRight size={20} className="ir" /></Link>}
      {p.active && <button className="lin" onClick={() => { setMsg(''); setAtivar(true); }} data-testid="button-band-new"><Nfc /><span>Ativar outra pulseira<small>A atual deixa de valer</small></span><ChevronRight size={20} className="ir" /></button>}
      {p.active && !perdeu && <button className="lin" onClick={() => setPerdeu(true)} data-testid="button-band-lost"><RefreshCw /><span>Perdi a pulseira<small>Bloqueia a antiga na hora</small></span><ChevronRight size={20} className="ir" /></button>}
    </div>
    {p.active && <LostModeCard childId={kid.id} name={nome} />}
    {ativar && <AtivarPulseira kids={kids} inicial={kid.id} onClose={() => setAtivar(false)} onDone={load} />}
  </section>;
}

export function PulseiraPage() {
  const { data } = useListChildren({ query: { queryKey: getListChildrenQueryKey() } }), kids = (data ?? []) as Kid[], busca = useSearch();
  const [ativar, setAtivar] = useState(() => new URLSearchParams(busca).has('chegou')), [vez, setVez] = useState(0);
  return <div className="max-w-4xl"><PageHeader title="Pulseira" />
    {!data ? <Skeleton className="h-72 !rounded-[26px]" /> : !kids.length ? <EmptyState title="Cadastre seu filho" text="Depois é só ativar a pulseira dele." action={<Link href="/criancas?nova=1" className="inline-flex rounded-full bg-foreground px-5 py-3 font-semibold text-background">Adicionar criança</Link>} />
      : <>{kids.length > 1 && <button className="pul-op mb-8" onClick={() => setAtivar(true)} data-testid="button-chegou"><img src="/objetos/chegou.webp" alt="" className="h-[74px] w-[74px] shrink-0 object-contain" /><span className="flex-1"><b>Minha pulseira chegou</b><small>Leia a pulseira e escolha a criança</small></span><ChevronRight size={20} className="text-foreground/35" /></button>}<div className={`grid gap-x-8 gap-y-11 ${kids.length > 1 ? 'md:grid-cols-2' : 'max-w-xl'}`}>{kids.map(k => <PulseiraDe key={`${k.id}-${vez}`} kid={k} kids={kids} comNome />)}</div></>}
    {ativar && kids.length > 0 && <AtivarPulseira kids={kids} onClose={() => setAtivar(false)} onDone={() => setVez(v => v + 1)} />}
  </div>;
}
