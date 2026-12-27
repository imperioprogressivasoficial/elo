import { useEffect, useState } from 'react';
import { BadgeCheck, CircleAlert, Clock3, X } from 'lucide-react';
import { esquece, guarda, lembra } from '@/cofre';
import '@/selo.css';

/** Selo pequeno ao lado do nome de quem foi conferido por uma pessoa do ELO. */
export const Selo = ({ claro, texto = 'Identidade verificada' }: { claro?: boolean; texto?: string }) => <span className={`id-selo ${claro ? 'claro' : ''}`} data-testid="selo-identidade"><BadgeCheck size={16} />{texto}</span>;
/** Conta do motorista: rosto e veículo conferidos, ou o aviso de que ainda não foram. */
export const SeloConta = ({ ok, analise, claro }: { ok?: boolean; /** Tudo enviado, esperando o ELO. */ analise?: boolean; claro?: boolean }) => (ok ? <Selo claro={claro} texto="Conta verificada" /> : analise ? <span className={`id-selo analise ${claro ? 'claro' : ''}`} data-testid="selo-analise"><Clock3 size={15} />Em conferência pelo ELO</span> : <span className={`id-selo nao ${claro ? 'claro' : ''}`} data-testid="selo-nao"><CircleAlert size={15} />Conta não verificada</span>);

const ESPERAVA = (code: string) => `elo.esperava.${code}`;
/** Enquanto a conta está em análise, o aparelho guarda que ele espera a resposta. */
export function useEspera(code: string, analise: boolean) { useEffect(() => { if (code && analise) guarda(ESPERAVA(code), '1'); }, [code, analise]); }
/** A resposta chegou: aparece uma vez no Início, mesmo para quem não ligou as notificações. */
export function ContaAprovada({ code }: { code: string }) {
  const [on, setOn] = useState(() => !!lembra(ESPERAVA(code)));
  if (!on) return null;
  return <div className="dv-nv sim" role="status" data-testid="conta-aprovada"><BadgeCheck size={22} /><span><b>Conta aprovada</b><small>Você já pode iniciar o trajeto. O selo aparece para os pais.</small></span><button type="button" aria-label="Dispensar" onClick={() => { esquece(ESPERAVA(code)); setOn(false); }}><X size={19} /></button></div>;
}
