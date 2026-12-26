import { useEffect, useState } from 'react';
import { BadgeCheck, Clock3, Lock, TriangleAlert } from 'lucide-react';
import { Titulo } from '@/motorista-telas';
import { CadastroReceber, PIX_NOME, useConta } from '@/receber';
import { api } from '@/trajeto';

const FRASE = {
  nova: ['Falta cadastrar', 'Leva 2 minutos. Tenha em mãos o CPF ou o CNPJ e a chave Pix.'], analise: ['Em conferência', 'Uma pessoa do ELO confere em até 2 dias. O resultado chega no seu celular.'],
  aprovado: ['Tudo certo', 'Quando o mês fecha, seus ganhos vão para esta conta.'], recusado: ['Precisa corrigir', ''],
} as const;
/** Onde o motorista recebe: dados, situação e a troca. */
export function ReceberTela({ code }: { code: string }) {
  const { c, setC } = useConta(api, `/driver/${code}`), [faz, setFaz] = useState(false);
  useEffect(() => { window.scrollTo(0, 0); }, []);
  if (!c) return <div className="dv-col"><Titulo t="Conta para receber" /><div className="skeleton h-64 rounded-[28px]" /></div>;
  const Icone = c.status === 'aprovado' ? BadgeCheck : c.status === 'analise' ? Clock3 : TriangleAlert, e = c.endereco;
  return <div className="dv-col" data-testid="receber-tela" data-status={c.status}><Titulo t="Conta para receber" s="Para onde vão os seus ganhos." />
    <section className={`rc-s ${c.status}`}><Icone size={34} strokeWidth={1.9} /><div><b>{FRASE[c.status][0]}</b><p>{c.status === 'recusado' ? c.motivo : FRASE[c.status][1]}</p></div></section>
    {c.status !== 'nova' && <section className="dv-codigo"><dl className="rc-r"><div><dt>Quem recebe</dt><dd>{c.fantasia || c.nome}</dd></div>{c.fantasia && <div><dt>Razão social</dt><dd>{c.nome}</dd></div>}<div><dt>{c.tipo === 'pj' ? 'CNPJ' : 'CPF'}</dt><dd>{c.doc}</dd></div><div><dt>{PIX_NOME[c.pixTipo!]}</dt><dd>{c.pix}</dd></div>{e && <div><dt>Endereço</dt><dd>{[`${e.rua}, ${e.numero}`, e.complemento, e.bairro, `${e.cidade}/${e.uf}`].filter(Boolean).join(', ')}</dd></div>}</dl></section>}
    <button type="button" className="fol-b" onClick={() => setFaz(true)} data-testid="receber-abre">{c.status === 'nova' ? 'Cadastrar' : c.status === 'recusado' ? 'Corrigir' : 'Trocar os dados'}</button>
    <p className="gr-n"><Lock size={18} /><span>O ELO não pede senha do banco nem código por mensagem. {c.status === 'aprovado' ? 'Se você trocar o documento ou a chave, a conta passa por outra conferência.' : 'O cadastro só é preciso antes do primeiro Pix.'}</span></p>
    {faz && <CadastroReceber pede={api} base={`/driver/${code}`} c={c} onClose={() => setFaz(false)} onFeito={r => { setC(r); setFaz(false); window.scrollTo(0, 0); }} />}
  </div>;
}
