import { useState, type CSSProperties } from 'react';
import { calc } from '@/cenario';
import { MODELO } from '@/cenarios';
import { money } from '@/painel-ui';
import { PLANO, PRECO, plano } from '@/precos';

/** Proposta de dezembro de 2026. Nada daqui é cobrado: os preços em vigor estão em precos.ts. */
const NOVO = { crianca: 790, sugerido: 1990, chip: 500 };
const m = (n: number) => `${n < 0 ? '− ' : ''}${money(Math.abs(Math.round(n)))}`;
const FIXO = plano('servidor', 'lojas', 'outros');
/** Por van e por mês. O motorista só paga pela criança cuja família aceitou, então o ganho dele nunca fica negativo. */
function van(criancas: number, pct: number) {
  const n = Math.round(criancas * pct / 100), paga = n * NOVO.crianca, depois = paga * (1 - PLANO.imposto!.v / 10000), entrada = n ? n * NOVO.chip + plano('adesivo', 'freteAdesivo') : 0;
  return { n, paga, motorista: n * (NOVO.sugerido - NOVO.crianca), elo: depois - entrada / 12 };
}
type Fonte = [string, string];
const GRANDES: [string, string, string, string, Fonte][] = [
  ['China Mobile', 'Aviso da escola por SMS, pago pelo pai', '33 milhões de famílias pagavam no setor em 2010', 'Mês grátis e venda para o grupo inteiro. Deixamos de fora a comissão para professor, que virou escândalo.', ['Prospecto da Qtone', 'http://pdf.dfcfw.com/pdf/H2_AN201206240005297769_1.pdf']],
  ['Xiaotiancai', 'Relógio infantil: encostou, virou amigo', '52,6% do dinheiro das vendas online na China', 'O gesto de aproximar vira hábito, e a turma inteira usa junto.', ['iFeng, 2026', 'https://tech.ifeng.com/c/8xRuVzTh53t']],
  ['Alipay', 'QR Code grátis na porta da loja pequena', 'Mais de 80 milhões de pequenos comerciantes', 'Ferramenta grátis para quem está no ponto. No nosso caso, a van.', ['Xinhua, 2023', 'https://www.news.cn/info/20230110/2e774a39f03e424ebc650344588af42a/c.html']],
  ['Zum, Estados Unidos', 'Transporte escolar pago pela rede de ensino', 'US$\u00a0333 milhões de receita em 2025', 'O pai recebe o app sem pagar à parte. Quem contrata o transporte já leva junto.', ['Zum, 2026', 'https://www.ridezum.com/press-release/zum-achieves-record-revenue-in-2025-scaling-rapidly-in-the-largest-mass-mobility-market/']],
];
const OFERTAS: { id: string; quem: string; frase: string; itens: string[]; risco: string }[] = [
  { id: 'motorista', quem: 'Motorista', frase: 'Sua van conectada. Só paga pela família que aceitar.', itens: ['30 dias grátis para a van inteira, sem cartão', `Depois, ${money(NOVO.crianca)} por criança. O preço para a família é você quem decide`, 'No mês grátis, QR Code. Depois do primeiro pagamento, o chip de cada criança e o adesivo vão por nossa conta', 'Rota com voz, auxiliar e aviso antes de encerrar com criança a bordo', 'A construir: contrato pronto, lembrete de cobrança com o seu Pix e página de vagas'], risco: 'Família não aceitou, você não paga por ela. Cancela quando quiser.' },
  { id: 'familia', quem: 'Família', frase: 'A van do seu filho já vem com aviso de embarque.', itens: ['Aviso quando ele entra e quando sai', 'Mapa da van durante o trajeto', 'Quem pode buscar, alergias e documentos', `Valor dentro da mensalidade da van. Sugestão: ${money(NOVO.sugerido)} por mês`, 'Pulseira de silicone é opcional'], risco: 'Primeiro mês sem custo. Aceita ou recusa no app, com o valor na tela.' },
  { id: 'escola', quem: 'Escola', frase: 'Cada aluno da van na sua tela, sem pagar nada.', itens: ['Painel de chegada e saída', 'Portaria sabe quem vem antes de abrir', 'Sem reconhecimento facial', 'Todos os motoristas da escola no mesmo lugar'], risco: 'Grátis de verdade. A escola não vende, não cobra e não recebe comissão.' },
];
const CONFIRMAR: [string, string][] = [
  ['Quantas famílias aceitam', 'Ninguém publicou esse número. Só o teste com motoristas de verdade responde.'],
  ['Adesivo na van', 'Em Salvador, marca de terceiros só vai no vidro traseiro, com autorização e taxa. Sem isso, o motorista pode ser multado.'],
  ['Nome', '"Elo" está na lista de marcas famosas do INPI. Decidir antes de imprimir.'],
  ['Preço do chip', `A conta usa até ${money(NOVO.chip)} por criança. Falta a cotação fechada com frete.`],
  ['Advogado', 'Aceite da família, dados da criança e regra das lojas de app para plano vendido ao motorista.'],
];

export function Oferta() {
  const [criancas, setCriancas] = useState(15); const [pct, setPct] = useState(60);
  const x = van(criancas, pct), hoje = { motorista: x.n * PRECO.mensal * .3 - PRECO.motorista, elo: calc({ ...MODELO, familias: x.n }).van };
  const vans = x.elo > 0 ? Math.ceil(FIXO / x.elo) : 0;
  const slide = (label: string, value: number, set: (n: number) => void, min: number, max: number, step: number, unit: string, id: string) => <label className="block py-2.5"><span className="flex items-baseline justify-between gap-3 text-[15px]"><span>{label}</span><b className="whitespace-nowrap">{value}{unit}</b></span><input type="range" className="mt-1 w-full" style={{ '--at': `${(value - min) / (max - min) * 100}%` } as CSSProperties} min={min} max={max} step={step} value={value} onChange={e => set(Number(e.target.value))} data-testid={id} /></label>;
  return <div className="pn-grid" data-testid="oferta">
    <section className="pn-hero"><small>{'Proposta que ficou de fora. O site usa R$\u00a049 no primeiro mês e R$\u00a019,90 depois.'}</small><b className="big !text-[clamp(26px,3.4vw,40px)]">O motorista não tem como sair no prejuízo.</b><p className="mb-5 mt-1 max-w-[68ch] text-[16px] leading-relaxed text-white/90">Ele inclui a proteção na mensalidade da van e fica com a maior parte. Paga {money(NOVO.crianca)} ao ELO só pela criança cuja família aceitou, e cobra dela o valor que escolher acima disso.</p>
      <dl><div><dt>Motorista ganha por mês</dt><dd data-testid="of-mot">{m(x.motorista)}</dd></div><div><dt>Fica no ELO por mês, no 1º ano</dt><dd data-testid="of-elo">{m(x.elo)}</dd></div><div><dt>Vans iguais a esta para pagar os gastos fixos</dt><dd>{vans}</dd></div></dl></section>
    <section className="pn-card w5"><h2>Teste a conta</h2><p className="sub">Simulação, não previsão. Antes do imposto do motorista.</p>{slide('Crianças na van', criancas, setCriancas, 5, 40, 1, '', 'of-criancas')}{slide('Famílias que aceitam', pct, setPct, 0, 100, 5, '%', 'of-pct')}<p className="mt-2 text-[14.5px] text-muted-foreground">{x.n} {x.n === 1 ? 'criança paga' : 'crianças pagam'}. O motorista repassa {m(x.paga)} ao ELO.</p></section>
    <section className="pn-card w7"><h2>Modelo de hoje e proposta</h2><p className="sub">Com as mesmas {x.n} famílias, por mês</p><div className="pn-scroll"><table className="pn-tb [&_td]:!whitespace-normal [&_th]:!whitespace-normal"><thead><tr><th scope="col"> </th><th scope="col">Hoje</th><th scope="col">Proposta</th></tr></thead><tbody>
      <tr><th scope="row">Motorista ganha</th><td className={hoje.motorista < 0 ? 'text-destructive' : ''}>{m(hoje.motorista)}</td><td><b>{m(x.motorista)}</b></td></tr>
      <tr><th scope="row">Fica no ELO</th><td>{m(hoje.elo)}</td><td><b>{m(x.elo)}</b></td></tr>
      <tr><th scope="row">Família paga</th><td>{m(PRECO.mensal)}</td><td>{m(NOVO.sugerido)}</td></tr>
      <tr><th scope="row">Comissão da loja de app</th><td>15%</td><td>Nenhuma, se vendido ao motorista no site</td></tr></tbody></table></div></section>
    {OFERTAS.map(o => <section key={o.id} className="pn-card w4 flex flex-col" data-testid={`of-${o.id}`}><p className="text-[14px] font-medium text-muted-foreground">{o.quem}</p><h2 className="!text-[20px] !leading-snug">{o.frase}</h2><ul className="mb-4 mt-3 grid list-disc gap-2 pl-5 text-[15px] leading-relaxed">{o.itens.map(i => <li key={i}>{i}</li>)}</ul><p className="mt-auto rounded-2xl bg-muted p-3.5 text-[15px] font-medium leading-relaxed">{o.risco}</p></section>)}
    <section className="pn-card"><h2>Para fechar agora</h2><p className="mt-2 max-w-[80ch] text-[15.5px] leading-relaxed">Os contratos de 2027 estão sendo fechados nestas semanas, e é a hora de mudar a mensalidade. Abrimos 10 vagas de instalação até a volta às aulas, com o preço travado por 12 meses. Quando as 10 encherem, as vagas fecham de verdade.</p></section>
    <section className="pn-card"><h2>Quem já fez isso em escala</h2><div className="pn-scroll mt-1"><table className="pn-tb pn-stack [&_td]:!whitespace-normal [&_td]:!text-left [&_td]:align-top [&_th]:!text-left [&_th]:align-top"><thead><tr><th scope="col">Empresa</th><th scope="col">O que fez</th><th scope="col">Tamanho</th><th scope="col">O que levamos</th></tr></thead><tbody>{GRANDES.map(([n, f, t, l, s]) => <tr key={n}><th scope="row">{n}<span className="block font-normal"><a className="text-[13.5px] font-medium text-muted-foreground underline underline-offset-2" href={s[1]} target="_blank" rel="noreferrer">{s[0]}</a></span></th><td data-l="Fez">{f}</td><td data-l="Tamanho">{t}</td><td data-l="Levamos">{l}</td></tr>)}</tbody></table></div></section>
    <section className="pn-card"><h2>Confirmar antes de vender</h2><div className="mt-3 grid gap-x-7 gap-y-5 sm:grid-cols-2 xl:grid-cols-3">{CONFIRMAR.map(([t, d]) => <div key={t}><b className="text-[15.5px]">{t}</b><p className="mt-0.5 text-[15px] leading-relaxed text-muted-foreground">{d}</p></div>)}</div></section>
  </div>;
}
