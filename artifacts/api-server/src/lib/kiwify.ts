import { createHmac, timingSafeEqual } from "node:crypto";
import { FIRST_CENTS, MONTHLY_CENTS } from "./precos";

/**
 * Kiwify: assinatura "ELO Criança". Cada plano tem preço fixo lá dentro, então existe um link por quantidade de crianças.
 * A Kiwify não troca o preço de um plano pronto: preço novo pede planos novos aqui e lá.
 * "novo" cobra o primeiro mês com a pulseira e depois a mensalidade. "volta" é de quem já tem a pulseira: só a mensalidade.
 */
type Kind = "novo" | "volta";
export type KiwifyPlan = { id: string; link: string; kind: Kind; kids: number; plan: "mensal"; firstCents: number };
const plan = (kind: Kind, kids: number, link: string, id: string): KiwifyPlan => ({
  id, link, kind, kids, plan: "mensal", firstCents: kids * (kind === "novo" ? FIRST_CENTS : MONTHLY_CENTS),
});
const PLANS: KiwifyPlan[] = [
  plan("novo", 1, "sdoE566", "f779320e-f2fd-415e-8bf9-46f3a3f22eb2"),
  plan("novo", 2, "qTqjkXZ", "52542cc9-6c44-48fa-ab94-5e26b64cd9b8"),
  plan("novo", 3, "l9IJcZk", "d84eb3b9-d289-44cc-8f6a-3bafcd4093ae"),
  plan("volta", 1, "SQ1t4yS", "d7e3e14e-115c-40e0-bbe6-3683572cf9d4"),
  plan("volta", 2, "ec8rlH4", "10cc8cf1-eda7-411b-bc6b-b32738b69373"),
  plan("volta", 3, "lCHhDEb", "4b9200b4-a3b7-4cd0-94fa-1afd7ee63c32"),
];
export const MAX_KIDS = 3;
export const planById = (id: unknown) => PLANS.find((p) => p.id === id) ?? null;
export const planFor = (kind: Kind, kids: number) => PLANS.find((p) => p.kind === kind && p.kids === kids) ?? null;

/** O código do pedido vai em s1 e sck e volta no aviso de pagamento. Nome, e-mail e celular já chegam preenchidos. */
export function checkoutUrl(p: KiwifyPlan, code: string, c: { customerName: string; email: string; phone: string }) {
  const phone = c.phone.replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "");
  return `https://pay.kiwify.com.br/${p.link}?${new URLSearchParams({ s1: code, sck: code, name: c.customerName, email: c.email, phone }).toString().replace(/\+/g, "%20")}`;
}

/** Assinatura do aviso: HMAC-SHA1 do corpo exatamente como chegou, com o token do webhook. */
export function validSignature(raw: Buffer | undefined, signature: unknown, token: string) {
  if (!raw || typeof signature !== "string" || !/^[0-9a-f]{40}$/.test(signature)) return false;
  return timingSafeEqual(Buffer.from(signature, "hex"), createHmac("sha1", token).update(raw).digest());
}

export type KiwifyEvent = {
  order_id?: string; order_status?: string; webhook_event_type?: string; payment_method?: string; subscription_id?: string;
  Customer?: { email?: string; full_name?: string; CPF?: string };
  Subscription?: { id?: string; status?: string; next_payment?: string; plan?: { id?: string } };
  TrackingParameters?: { s1?: string | null; sck?: string | null };
};
/** O que fica guardado em checkoutData do pedido pago pela Kiwify. */
export type KiwifyData = { provider: "kiwify"; planId: string; subscriptionId?: string; subscription?: "active" | "late" | "canceled"; nextPayment?: string | null; /** CPF de quem comprou, só até a etiqueta sair: a transportadora exige. */ cpf?: string };
export const kiwifyData = (v: unknown) => ((v as KiwifyData | null)?.provider === "kiwify" ? (v as KiwifyData) : null);
