import { BadgeCheck } from 'lucide-react';
import '@/selo.css';

/** Selo pequeno ao lado do nome de quem teve a identidade conferida por uma pessoa do ELO. */
export const Selo = ({ claro, texto = 'Identidade verificada' }: { claro?: boolean; texto?: string }) => <span className={`id-selo ${claro ? 'claro' : ''}`} data-testid="selo-identidade"><BadgeCheck size={16} />{texto}</span>;
