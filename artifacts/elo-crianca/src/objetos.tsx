import { Link } from 'wouter';
import { Baby, BellRing, Bus, CalendarCheck2, FolderOpen, Gift, Headset, House, LockKeyhole, Map as MapIcon, PackageOpen, UsersRound, Wallet, Watch, type LucideIcon } from 'lucide-react';

/** Objetos grandes das telas. Quem ainda não tem foto usa o traço; para trocar, basta pôr o arquivo em public/objetos e o nome em FOTOS. */
export type Objeto = 'mapa' | 'historico' | 'documentos' | 'pulseira' | 'criancas' | 'pessoas' | 'enderecos' | 'embarque' | 'plano' | 'indique' | 'ajuda' | 'seguranca' | 'avisos' | 'chegou';
const TRACO: Record<Objeto, LucideIcon> = { mapa: MapIcon, historico: CalendarCheck2, documentos: FolderOpen, pulseira: Watch, criancas: Baby, pessoas: UsersRound, enderecos: House, embarque: Bus, plano: Wallet, indique: Gift, ajuda: Headset, seguranca: LockKeyhole, avisos: BellRing, chegou: PackageOpen };
const FOTOS: Partial<Record<Objeto, string>> = { criancas: '/home/mochila.webp', pulseira: '/objetos/pulseira.webp', mapa: '/objetos/mapa.webp', historico: '/objetos/historico.webp', documentos: '/objetos/documentos.webp', pessoas: '/objetos/pessoas.webp', enderecos: '/objetos/enderecos.webp', embarque: '/objetos/van.webp', plano: '/objetos/plano.webp', indique: '/objetos/indique.webp', ajuda: '/objetos/ajuda.webp', seguranca: '/objetos/seguranca.webp', avisos: '/objetos/avisos.webp', chegou: '/objetos/chegou.webp' };

export function Obj({ nome }: { nome: Objeto }) { const foto = FOTOS[nome], Traco = TRACO[nome]; return foto ? <img src={foto} alt="" decoding="async" /> : <Traco aria-hidden="true" />; }
export function ObjLink({ nome, href, label, redondo, test }: { nome: Objeto; href: string; label: string; redondo?: boolean; test?: string }) {
  return <Link href={href} className="obj" data-testid={test ?? `obj-${nome}`}><span className={`obj-c ${redondo ? 'redondo' : ''}`}><Obj nome={nome} /></span><span>{label}</span></Link>;
}
