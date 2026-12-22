/** Preços do ELO, em centavos. Iguais aos do servidor (api-server/src/lib/precos.ts). */
export const PRECO = { anual: 23990, mensal: 2990, adesao: 2990, motorista: 4900, cartao: 2990, extra: 3990 };
export const reais = (cents: number) => `R$\u00a0${(cents / 100).toFixed(2).replace('.', ',')}`;

/**
 * Custos planejados, até a nota fiscal chegar. cotado: preço aberto no site do fornecedor. pago: o que o ELO já paga.
 * limite: o máximo a aceitar na compra. Dólar de 22/12/2026 (Banco Central): R$ 5,66.
 */
export type Origem = 'cotado' | 'pago' | 'limite';
export const PLANO: Record<string, { v: number; de: Origem; nota: string; url?: string }> = {
  pulseira: { v: 2000, de: 'limite', nota: 'Com chip e sem impressão sai R$ 12,00 no Brasil, em lote de 100', url: 'https://www.kabum.com.br/produto/1018171/pulseira-rfid-13-56-mhz-silicone-slim-preto-100-unidades' },
  embalagem: { v: 300, de: 'limite', nota: 'Envelope e cartão de boas-vindas' },
  freteFamilia: { v: 200, de: 'limite', nota: 'Vai em lote: o motorista entrega às famílias' },
  adesivo: { v: 1291, de: 'cotado', nota: 'Vinil para carro, lote de 10', url: 'https://www.printi.com.br/adesivo-para-carro/' },
  freteAdesivo: { v: 200, de: 'limite', nota: 'Vai junto com as pulseiras' },
  cracha: { v: 1216, de: 'limite', nota: 'Cordão de R$ 7,16 mais o cartão impresso', url: 'https://www.printi.com.br/cordao-para-cracha/' },
  blusa: { v: 5406, de: 'cotado', nota: 'Camiseta com silk, lote de 25', url: 'https://www.printi.com.br/camiseta-unissex-classica/' },
  pulseiraKit: { v: 2000, de: 'limite', nota: 'Mesma pulseira das famílias' },
  caneta: { v: 447, de: 'cotado', nota: 'Lote de 50', url: 'https://www.printi.com.br/caneta-plastica-color/' },
  caderno: { v: 4171, de: 'cotado', nota: 'Caderneta grande, lote de 25', url: 'https://www.printi.com.br/caderneta-grande/' },
  caixa: { v: 1298, de: 'cotado', nota: 'Lote de 25', url: 'https://www.printi.com.br/embalagem-correios/' },
  freteKit: { v: 2000, de: 'limite', nota: 'Entrega em Salvador e região' },
  servidor: { v: 13870, de: 'pago', nota: 'Hostinger, US$ 24,49 por mês' },
  sms: { v: 0, de: 'pago', nota: 'Avisos pelo app não têm custo' },
  lojas: { v: 4670, de: 'cotado', nota: 'Apple, US$ 99 por ano', url: 'https://developer.apple.com/programs/enroll/' },
  equipe: { v: 0, de: 'limite', nota: 'Sem salário no início' },
  outros: { v: 32000, de: 'limite', nota: 'Contador, domínio e e-mail' },
  taxa: { v: 1500, de: 'cotado', nota: 'App Store e Google Play', url: 'https://developer.apple.com/app-store/small-business-program/' },
  imposto: { v: 1550, de: 'limite', nota: 'Simples, faixa mais cara para software. Pode cair para 6%', url: 'https://agilize.com.br/artigos/simples-nacional-para-software' },
};
export const plano = (...keys: string[]) => keys.reduce((n, k) => n + PLANO[k]!.v, 0);
/** O que precisa existir antes do primeiro cliente. O lote de kits só é comprado quando o primeiro motorista bate a meta. */
export const LOTE = { pulseiras: 100, adesivos: 10, kits: 25, metaKit: 10 };
