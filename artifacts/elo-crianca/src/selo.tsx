import { BadgeCheck, CircleAlert } from 'lucide-react';
import '@/selo.css';

/** Selo pequeno ao lado do nome de quem foi conferido por uma pessoa do ELO. */
export const Selo = ({ claro, texto = 'Identidade verificada' }: { claro?: boolean; texto?: string }) => <span className={`id-selo ${claro ? 'claro' : ''}`} data-testid="selo-identidade"><BadgeCheck size={16} />{texto}</span>;
/** Conta do motorista: rosto e veículo conferidos, ou o aviso de que ainda não foram. */
export const SeloConta = ({ ok, claro }: { ok?: boolean; claro?: boolean }) => (ok ? <Selo claro={claro} texto="Conta verificada" /> : <span className={`id-selo nao ${claro ? 'claro' : ''}`} data-testid="selo-nao"><CircleAlert size={15} />Conta não verificada</span>);
