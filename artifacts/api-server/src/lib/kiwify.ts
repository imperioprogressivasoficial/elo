import { createHmac, timingSafeEqual } from "node:crypto";
import { ANNUAL_CENTS, MONTHLY_CENTS, SETUP_CENTS } from "./precos";

/**
 * Kiwify: assinatura "ELO Criança". Cada plano tem preço fixo lá dentro, então existe um link por quantidade de crianças.
 * A Kiwify não troca o preço de um plano pronto: preço novo pede planos novos aqui e lá.
 * "volta" é o mensal de quem já tem a pulseira: sem adesão.
 */
type Kind = "anual" | "mensal" | "volta";
export type KiwifyPlan = { id: string; link: string; kind: Kind; kids: number; plan: "anual" | "mensal"; firstCents: number };
const plan = (kind: Kind, kids: number, link: string, id: string): KiwifyPlan => ({
  id, link, kind, kids, plan: kind === "anual" ? "anual" : "mensal",
  firstCents: kids * (kind === "anual" ? ANNUAL_CENTS : kind === "mensal" ? MONTHLY_CENTS + SETUP_CENTS : MONTHLY_CENTS),
});
const PLANS: KiwifyPlan[] = [
  plan("mensal", 1, "CZqFcyy", "e28ea1b3-76b8-43b1-adb1-b9483a9ba339"),
  plan("mensal", 2, "yL9ebMC", "5e95616f-ce14-4a73-891c-870770661350"),
  plan("mensal", 3, "a2tNJBe", "2e72c21e-6dcf-4527-b3c4-ce100a720da8"),
  plan("anual", 1, "teKhjXZ", "22db37e2-886f-46ec-9e06-f459ca7d777f"),
  plan("anual", 2, "NIeCOgR", "c68b8d7f-8fa4-4d10-9cb4-d006c5d8ff0f"),
  plan("anual", 3, "tUBqnKD", "ea7dae92-5d0a-4d8f-9f40-a082c081e3a5"),
  plan("volta", 1, "OJIQc8z", "68bef5eb-1cc1-4bb7-be70-6abe161ff707"),
  plan("volta", 2, "eIZ5H5q", "53407177-9a44-433a-b6aa-cff3d2d237ae"),
  plan("volta", 3, "0XdMmPR", "c862afa2-14ad-4359-b5a2-ee3e2973732c"),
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
  Customer?: { email?: string; full_name?: string };
  Subscription?: { id?: string; status?: string; next_payment?: string; plan?: { id?: string } };
  TrackingParameters?: { s1?: string | null; sck?: string | null };
};
/** O que fica guardado em checkoutData do pedido pago pela Kiwify. */
export type KiwifyData = { provider: "kiwify"; planId: string; subscriptionId?: string; subscription?: "active" | "late" | "canceled"; nextPayment?: string | null };
export const kiwifyData = (v: unknown) => ((v as KiwifyData | null)?.provider === "kiwify" ? (v as KiwifyData) : null);
