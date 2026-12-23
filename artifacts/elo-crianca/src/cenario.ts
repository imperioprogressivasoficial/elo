/** Conta dos cenários: dado um custo, quanto cobrar e quanto dá para pagar de comissão. Dinheiro em centavos, porcentagens inteiras ou com decimais. */
export type Cenario = {
  anual: number; mensal: number; adesao: number; motorista: number;
  pctAnual: number; taxaFamilia: number; taxaMotorista: number; imposto: number;
  pulseira: number; adesivo: number; kit: number; fixo: number;
  comMotorista: number; comEscola: number; escolas: number;
  motoristas: number; familias: number; meta: number;
};
/** Parte percentual da Kiwify sobre a adesão. A parte fixa (R$ 2,49) já está na taxa da mensalidade. */
const CARTAO = 8.99;

export function calc(c: Cenario) {
  const p = (n: number) => n / 100;
  const mix = p(c.pctAnual), com = p(c.comMotorista), fee = p(c.taxaFamilia), tax = p(c.imposto);
  const price = mix * c.anual / 12 + (1 - mix) * c.mensal; // mensalidade média
  const entry = (1 - mix) * c.adesao, entryFee = entry * (p(CARTAO) + tax);
  const family = { price, fee: price * fee + entry * p(CARTAO) / 12, tax: price * tax + entry * tax / 12, driver: price * com, band: Math.max(0, c.pulseira) / 12, entry: entry / 12, left: 0, renew: 0 };
  family.renew = price * (1 - fee - tax - com);
  family.left = family.renew + (entry - entryFee - c.pulseira) / 12;
  const school = c.motorista * p(c.comEscola) * p(c.escolas);
  const driver = { price: c.motorista, fee: c.motorista * p(c.taxaMotorista), tax: c.motorista * tax, school, gifts: (c.adesivo + c.kit) / 12, left: 0, afterGifts: 0 };
  driver.left = c.motorista - driver.fee - driver.tax - school;
  driver.afterGifts = driver.left - driver.gifts;
  const van = c.familias * family.left + driver.afterGifts; // um motorista com as famílias dele, 1º ano
  const month = c.motoristas * van - c.fixo;
  const earns = c.familias * price * com;
  // Meta sobre tudo que entra no mês. Cada resposta muda só um número e mantém os outros.
  const kids = c.motoristas * c.familias, revenue = kids * (price + entry / 12) + c.motoristas * c.motorista;
  const slack = month - revenue * p(c.meta), room = kids * (1 - fee - tax - com - p(c.meta));
  const need = room > 0 && price > 0 ? Math.max(0, price - slack / room) : null;
  const limit = (now: number, base: number) => (base > 0 ? Math.max(0, Math.min(100, now + slack / base * 100)) : null);
  const maxDriver = limit(c.comMotorista, kids * price), maxSchool = limit(c.comEscola, c.motoristas * p(c.escolas) * c.motorista);
  return {
    family, driver, van, month, earns, net: earns - c.motorista, schoolPerDriver: c.motorista * p(c.comEscola), revenue, needYear: need === null ? null : c.anual * need / price, maxDriver, maxSchool,
    freeAt: price * com > 0 ? Math.ceil(c.motorista / (price * com) - 1e-9) : null, // famílias para o motorista não pagar nada do bolso
    vansToPay: van > 0 ? Math.max(c.fixo > 0 ? 1 : 0, Math.ceil(c.fixo / van - 1e-9)) : null, // motoristas para cobrir os gastos fixos
    kitGoal: family.left > 0 ? Math.max(1, Math.ceil((c.kit + c.adesivo) / (family.left * 12) - 1e-9)) : null, // famílias que pagam o kit no 1º ano
    kitMonths: driver.left > 0 ? Math.ceil((c.kit + c.adesivo) / driver.left - 1e-9) : null,
  };
}
