import { useEffect, useState } from 'react';
import { Check, ChevronRight, Link2, QrCode } from 'lucide-react';
import { Link } from 'wouter';
import { Folha } from '@/folha';
import { api } from '@/trajeto';
import { fala, type Veiculo } from '@/veiculo';
import '@/convite.css';

const enderecoDe = (code: string) => `${window.location.origin}/convite/${code.toUpperCase()}`;
const mensagem = (code: string) => `Olá! Agora você acompanha o transporte do seu filho pelo ELO: recebe um aviso quando ele embarca e quando desce, e vê o trajeto no mapa. Toque para entrar, já conectado comigo: ${enderecoDe(code)}`;

/** Um link só, que conecta a criança e conta para os ganhos do motorista. Vai pelo WhatsApp, copiado ou pelo QR Code na tela. */
export function EnviarConvite({ code, compacto }: { code: string; compacto?: boolean }) {
  const [ok, setOk] = useState(false), [qr, setQr] = useState(''), url = enderecoDe(code);
  const copia = async () => { try { await navigator.clipboard.writeText(url); setOk(true); setTimeout(() => setOk(false), 1600); } catch { window.prompt('Seu convite:', url); } };
  const mostra = async () => { const { default: QRCode } = await import('qrcode'); setQr(await QRCode.toDataURL(url, { margin: 1, width: 640, color: { dark: '#0b1f1e', light: '#ffffff' } })); };
  return <div className="ce" data-testid="enviar-convite" data-url={url}>
    <a className="ce-zap" href={`https://wa.me/?text=${encodeURIComponent(compacto ? mensagem(code).replace('já conectado comigo', 'já conectado ao transporte') : mensagem(code))}`} target="_blank" rel="noreferrer" data-testid="convite-whatsapp">{compacto ? 'Mandar convite aos pais' : 'Mandar no WhatsApp'}</a>
    <div className="ce-dois"><button type="button" className="pil" onClick={() => void copia()} data-testid="copiar-codigo">{ok ? <Check size={17} /> : <Link2 size={17} />}{ok ? 'Copiado' : 'Copiar link'}</button><button type="button" className="pil" onClick={() => void mostra()} data-testid="convite-qr"><QrCode size={17} />QR Code</button></div>
    {qr && <Folha titulo="Convite na tela" onClose={() => setQr('')} test="folha-qr">{() => <div className="ce-qr"><img src={qr} alt="QR Code do convite" /><p>O pai aponta a câmera do celular e já entra conectado.</p></div>}</Folha>}
  </div>;
}

/** Tela do convite no app do motorista: abre no presente, no alto. */
export function ConvidarTela({ code, tipo, nome }: { code: string; tipo?: Veiculo | null; nome: string }) {
  // Sem os ganhos ligados, a família entra mas não rende para ele: avisa antes de mandar.
  const [pct, setPct] = useState(0);
  useEffect(() => { Promise.all([api<{ partner: unknown; sharePct?: number }>(`/driver/${code}/parceiro`), api<{ company: string | null }>(`/driver/${code}/recebimento`)]).then(([p, r]) => setPct(!p.partner && !r.company ? p.sharePct ?? 0 : 0)).catch(() => undefined); }, [code]);
  return <div className="dv-col dv-convida" data-testid="convidar"><h1>Convide as famílias</h1><p>O pai toca no link e já entra conectado.</p>
    {pct > 0 && <Link href={`/motorista/${code}/carteira`} className="ce-ganhos" data-testid="convite-ganhos"><span className="min-w-0 flex-1"><b>Ligue seus ganhos antes de mandar</b><small>Você recebe {pct}% da mensalidade de cada criança que entrar pelo convite.</small></span><ChevronRight size={20} /></Link>}
    <div className="ce-cartao"><img src={`/convite/${tipo ?? 'van'}.jpg`} alt={`Cartão do convite com ${fala(tipo).o}`} /><div><b>{nome.trim().split(/\s+/)[0]} convidou você para o ELO</b><small>É assim que chega no WhatsApp da família.</small></div></div>
    <EnviarConvite code={code} /><p className="ce-cod">Quem já usa o app também pode digitar o código <b data-testid="convite-codigo">{code.toUpperCase()}</b></p></div>;
}
