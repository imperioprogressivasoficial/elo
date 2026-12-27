import { Link } from 'wouter';
import { ChevronRight } from 'lucide-react';

/** Banners das telas. Para trocar a foto, basta trocar o arquivo em public/inicio. */
const BANNERS = {
  mapa: { href: '/trajeto', titulo: 'Veja o caminho ao vivo', texto: 'As paradas e quanto falta', acao: 'Abrir mapa', img: '/inicio/na-van-2.webp', tipo: 'foto', pos: '50% 36%' },
  pessoas: { href: '/pessoas', titulo: 'Quem mais acompanha?', texto: 'Cada um no próprio celular', acao: 'Criar acesso', img: '/inicio/pai.webp', tipo: 'foto', pos: '50% 22%' },
  indique: { href: '/indique', titulo: 'Indique e ganhe', texto: 'Cada família rende crédito todo mês', acao: 'Indicar', img: '/inicio/foto-mae.webp', tipo: 'foto', pos: '50% 37%' },
} as const;
export type Banner = keyof typeof BANNERS;

export function Banners({ quais, className = '' }: { quais: Banner[]; className?: string }) {
  return <div className={`bans ${quais.length > 1 ? 'fila' : ''} ${className}`} data-testid="banners">{quais.map(q => { const b = BANNERS[q]; return <Link key={q} href={b.href} className={`ban ${b.tipo}`} data-testid={`banner-${q}`}>
    <img src={b.img} alt="" loading="lazy" decoding="async" style={{ objectPosition: b.pos }} />
    <span className="ban-t"><i aria-hidden="true" /><b>{b.titulo}</b><small>{b.texto}</small><em>{b.acao}<ChevronRight size={16} strokeWidth={2.6} /></em></span></Link>; })}</div>;
}
