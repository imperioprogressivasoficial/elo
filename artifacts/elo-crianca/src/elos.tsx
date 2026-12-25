import { House, School } from 'lucide-react';
import { Face, type Kid } from '@/trajeto';
import '@/elos.css';

/** Os dois anéis da logo do ELO: casa de um lado, escola do outro e o rosto da criança onde ela está. */
export type Lado = 'casa' | 'van' | 'escola';
export function Elos({ kid, onde, feito = '', falta = '', casa, escola, tamanho = 54, parado = false }: { kid?: Kid; onde: Lado | null; /** Lado já percorrido. */ feito?: '' | 'casa' | 'escola' | 'tudo'; /** Lado sem leitura. */ falta?: '' | 'casa' | 'escola'; casa?: React.ReactNode; escola?: React.ReactNode; tamanho?: number; /** Só mostra a ligação, sem dizer que a criança está no transporte agora. */ parado?: boolean }) {
  const cor = (l: 'casa' | 'escola') => (falta === l ? 'falta' : feito === 'tudo' || feito === l ? 'on' : '');
  return <div className="elos" data-onde={onde ?? ''}>
    <div className="elos-d"><svg viewBox="0 0 320 96" fill="none" aria-hidden="true">
      <path className={cor('casa')} d="M160 48C133 15 98 10 52 10a38 38 0 1 0 0 76c46 0 81-5 108-38" /><path className={cor('escola')} d="M160 48c27-33 62-38 108-38a38 38 0 1 1 0 76c-46 0-81-5-108-38" /></svg>
      {onde !== 'casa' && <House className="ic casa" />}{onde !== 'escola' && <School className="ic escola" />}
      {kid && onde && <span className={`rosto ${onde} ${onde === 'van' && !parado ? 'viva' : ''}`}><Face kid={kid} size={tamanho} /></span>}</div>
    {(casa || escola) && <div className="elos-l"><div>{casa}</div><div>{escola}</div></div>}
  </div>;
}
