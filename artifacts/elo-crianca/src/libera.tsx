import { useCallback, useEffect, useState } from 'react';
import { Check, ChevronRight, Clock3, ScanFace, TriangleAlert, Watch } from 'lucide-react';
import { useLocation } from 'wouter';
import { api } from '@/trajeto';
import { useAtiva } from '@/ativa';
import '@/receber.css';

export type Liberacao = { exige: boolean; identidade: 'nova' | 'analise' | 'recusado' | 'aprovado'; prazo: string | null; motivo: string | null; aCaminho: number; criancas: { id: number; nome: string; falta: 'identidade' | 'pulseira' | null; paga: boolean }[] };
const QUANDO = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'America/Bahia' });
/** "terça-feira, 14:30": até quando a equipe responde. */
export const ate = (iso: string | null | undefined) => (iso ? (Date.parse(iso) > Date.now() ? `Resposta até ${QUANDO.format(new Date(iso)).replace('-feira', '')}` : 'Já estamos terminando de conferir') : 'Resposta em até 2 dias');

export function useLiberacao(on = true) {
  const [l, setL] = useState<Liberacao | null>(null), ativa = useAtiva();
  const load = useCallback(() => api<Liberacao>('/liberacao').then(setL).catch(() => undefined), []);
  useEffect(() => { if (on && ativa) void load(); }, [on, ativa, load]);
  return { l, load };
}

/** O que falta para acompanhar ao vivo: conferir quem é o responsável e ter a pulseira. Some quando os dois estão prontos. */
export function FaltaLiberar({ l }: { l: Liberacao | null }) {
  const [, go] = useLocation(), sem = l?.criancas.filter(c => !c.paga) ?? [];
  if (!l?.exige || !l.criancas.some(c => c.falta)) return null;
  const id = l.identidade, pago = !sem.length || l.aCaminho >= sem.length;
  const passo = (ok: boolean, espera: boolean, Icone: typeof Watch, t: string, s: string, vai?: () => void, test?: string) => <button type="button" className={`lb-p ${ok ? 'ok' : espera ? 'espera' : ''}`} disabled={!vai} onClick={vai} data-testid={test} data-ok={ok}><i>{ok ? <Check size={18} strokeWidth={3} /> : espera ? <Clock3 size={19} /> : id === 'recusado' && Icone === ScanFace ? <TriangleAlert size={19} /> : <Icone size={20} />}</i><span className="min-w-0 flex-1"><b>{t}</b><small>{s}</small></span>{vai && <ChevronRight size={20} className="shrink-0 opacity-50" />}</button>;
  return <section className="lb" data-testid="falta-liberar"><h2>Falta pouco para acompanhar ao vivo</h2>
    {passo(id === 'aprovado', id === 'analise', ScanFace, id === 'aprovado' ? 'Identidade conferida' : id === 'analise' ? 'Identidade em conferência' : id === 'recusado' ? 'Envie a verificação de novo' : 'Confirme quem é você', id === 'aprovado' ? 'Seu rosto e seu documento' : id === 'analise' ? `${ate(l.prazo)}. Avisamos no celular` : id === 'recusado' ? l.motivo ?? '' : 'Documento e rosto na câmera. Só responsável de verdade vê onde a criança está', id === 'nova' || id === 'recusado' ? () => go('/configuracoes/identidade') : undefined, 'libera-identidade')}
    {passo(pago, false, Watch, pago ? (l.aCaminho ? 'Pulseira a caminho' : 'Pulseira ativa') : 'Peça a pulseira', pago ? (l.aCaminho ? 'Quando chegar, ative no perfil da criança' : 'Tudo certo com o plano') : `${new Intl.ListFormat('pt-BR').format(sem.map(c => c.nome))} ainda não ${sem.length === 1 ? 'tem' : 'têm'}. O app é grátis, a pulseira ativa o mapa`, pago ? undefined : () => { window.location.href = '/vendas/carrinho'; }, 'libera-pulseira')}
  </section>;
}
