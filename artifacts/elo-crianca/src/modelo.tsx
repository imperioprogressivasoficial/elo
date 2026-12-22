import { calc } from '@/cenario';
import { MODELO } from '@/cenarios';
import { money } from '@/painel-ui';
import { LOTE, PLANO, PRECO } from '@/precos';

const m = (n: number) => money(Math.round(n));
const DOLAR = 5.6635;
/** Modelo de negócio do ELO: preço, comissão, custo e as travas contra prejuízo. As contas saem do mesmo motor do cenário. */
export function Modelo() {
  const c = MODELO, r = calc(c);
  const worst = calc({ ...c, pctAnual: 100, escolas: 100 });
  const v = (k: string) => PLANO[k]!.v;
  const start: [string, number][] = [[`${LOTE.pulseiras} pulseiras com chip`, LOTE.pulseiras * v('pulseira')], [`${LOTE.adesivos} adesivos de carro`, LOTE.adesivos * v('adesivo')], ['Conta da Apple, um ano', 9900 * DOLAR], ['Conta do Google, uma vez', 2500 * DOLAR]];
  const kitLot = LOTE.kits * (v('cracha') + v('blusa') + v('caderno') + v('caixa')) + 50 * v('caneta');
  const who: [string, string, string, string][] = [
    ['Família', `${m(PRECO.anual)} por ano ou ${m(PRECO.mensal)} por mês`, '20% de cada família que indicar, em desconto', 'Com 5 indicadas, o plano sai de graça'],
    ['Motorista', `${m(PRECO.motorista)} por mês`, `30% de cada família: ${m(PRECO.anual / 12 * .3)} no anual, ${m(PRECO.mensal * .3)} no mensal`, 'Com 9 crianças no anual, o app se paga'],
    ['Escola', 'Nada', `20% do motorista que trouxe: ${m(PRECO.motorista * .2)} por mês`, '20% da família que entrar direto por ela'],
  ];
  const rules: [string, string][] = [
    ['Primeiro recebe, depois paga', 'Comissão sai 30 dias depois do pagamento da família. O plano anual é pago ao motorista em 12 partes.'],
    ['Comissão tem teto', 'O sistema recusa qualquer porcentagem que deixe menos de 10% no ELO, no pior caso.'],
    ['Pulseira só depois do pagamento', 'Ela é gravada quando a família paga. O primeiro pagamento já cobre o custo.'],
    ['Entrega pela van', 'As pulseiras vão juntas para o motorista. Um envio, em vez de um por família.'],
    ['Brinde é prêmio', `Adesivo na primeira família. Kit com ${LOTE.metaKit} famílias que já passaram dos 30 dias.`],
    ['Gráfica por etapa', `O lote de ${LOTE.kits} kits (${m(kitLot)}) só é comprado quando o primeiro motorista chegar perto da meta.`],
  ];
  return <div className="pn-grid" data-testid="modelo">
    <section className="pn-hero"><small>Um motorista com {c.familias} crianças deixa no ELO</small><b className="big">{m(r.van)} por mês</b><small>Primeiro ano, já descontados loja, imposto, comissões, pulseiras, adesivo e kit.</small>
      <dl><div><dt>Fica no ELO por criança</dt><dd>{m(r.family.left)}</dd></div><div><dt>Motoristas para pagar os gastos fixos</dt><dd>{r.vansToPay}</dd></div><div><dt>Dinheiro para começar</dt><dd>{m(start.reduce((n, [, x]) => n + x, 0))}</dd></div></dl></section>
    <section className="pn-card"><h2>Quem paga e quem ganha</h2><div className="pn-scroll mt-1"><table className="pn-tb pn-stack [&_td]:!whitespace-normal [&_td]:!text-left [&_td]:align-top [&_th]:!text-left [&_th]:align-top"><thead><tr><th scope="col">Quem</th><th scope="col">Paga</th><th scope="col">Ganha</th><th scope="col">Na prática</th></tr></thead><tbody>{who.map(([a, b, d, e]) => <tr key={a}><th scope="row">{a}</th><td data-l="Paga">{b}</td><td data-l="Ganha">{d}</td><td data-l="Na prática">{e}</td></tr>)}</tbody></table></div></section>
    <section className="pn-card"><h2>Como o ELO não tem prejuízo</h2><div className="mt-3 grid gap-x-7 gap-y-5 sm:grid-cols-2 xl:grid-cols-3">{rules.map(([t, x]) => <div key={t}><b className="text-[15.5px]">{t}</b><p className="mt-0.5 text-[15px] leading-relaxed text-muted-foreground">{x}</p></div>)}</div></section>
    <section className="pn-card w7"><h2>Conforme cresce</h2><p className="sub">{c.familias} crianças por motorista, {c.pctAnual}% no anual, tudo pago pelas lojas</p><div className="pn-scroll"><table className="pn-tb"><thead><tr><th scope="col">Motoristas</th><th scope="col">Entra</th><th scope="col">Sobra</th></tr></thead><tbody>{[3, 5, 10, 20, 50].map(n => { const x = calc({ ...c, motoristas: n }); return <tr key={n}><th scope="row">{n}</th><td>{m(x.revenue)}</td><td className={x.month < 0 ? 'text-destructive' : ''}><b>{x.month < 0 ? '− ' : ''}{m(Math.abs(x.month))}</b></td></tr>; })}</tbody></table></div><p className="mt-3 text-[14px] text-muted-foreground">Por mês, no primeiro ano, sem salário. Simulação com custos planejados, não previsão. No segundo ano a pulseira já está paga e sobra mais.</p></section>
    <section className="pn-card w5"><h2>Para começar</h2><p className="sub">O que comprar antes do primeiro cliente</p><ul>{start.map(([t, n]) => <li key={t} className="flex justify-between gap-4 border-b border-border py-2.5 text-[15px] last:border-0"><span>{t}</span><b className="whitespace-nowrap">{m(n)}</b></li>)}</ul></section>
    <section className="pn-card"><h2>E se tudo vier no pior jeito?</h2><p className="mt-2 max-w-[80ch] text-[15.5px] leading-relaxed">Todas as famílias no plano mais barato, todos os motoristas trazidos por escola, 15% para a loja e imposto de 15,5%: ainda ficam <b>{m(worst.family.left)}</b> por criança e <b>{m(worst.van)}</b> por motorista, por mês. A mensalidade média da família nesta conta é de {m(worst.family.price)}.</p></section>
  </div>;
}
