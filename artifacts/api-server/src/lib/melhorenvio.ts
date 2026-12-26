import { setting } from "../routes/loja";

/**
 * Melhor Envio: cotação, compra da etiqueta e rastreio. O token é colado pelo administrador e fica só no banco.
 * Comprar uma etiqueta gasta o saldo da conta dele: só acontece no clique de confirmação, com o preço que estava na tela.
 */
export type Remetente = { nome: string; telefone: string; email: string; doc: string; cep: string; rua: string; numero: string; complemento: string; bairro: string; cidade: string; uf: string };
export type Pacote = { altura: number; largura: number; comprimento: number; peso: number };
export type ConfigEnvio = { token: string; email: string; teste: boolean; remetente: Remetente; pacote: Pacote };
/** Uma pulseira em um envelope pequeno. */
export const PACOTE: Pacote = { altura: 2, largura: 11, comprimento: 16, peso: 0.1 };

export async function configEnvio(): Promise<ConfigEnvio | null> { const v = await setting("melhor_envio"); return v ? (JSON.parse(v) as ConfigEnvio) : null; }

export class ErroEnvio extends Error { constructor(message: string, public incerto = false) { super(message); } }
export async function me<T>(c: ConfigEnvio, method: string, path: string, body?: unknown): Promise<T> {
  const base = process.env.MELHOR_ENVIO_URL ?? (c.teste ? "https://sandbox.melhorenvio.com.br" : "https://melhorenvio.com.br");
  let r: globalThis.Response;
  // O Melhor Envio pede o nome do aplicativo e um e-mail de contato no User-Agent: é o que o administrador escreveu.
  try { r = await fetch(`${base}/api/v2/me${path}`, { method, headers: { accept: "application/json", "content-type": "application/json", authorization: `Bearer ${c.token}`, "user-agent": `ELO (${c.email})` }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(20_000) }); }
  catch { throw new ErroEnvio("O Melhor Envio não respondeu.", method !== "GET"); }
  const j = (await r.json().catch(() => ({}))) as { message?: string; error?: string; errors?: Record<string, string[] | string> };
  if (r.status === 401) throw new ErroEnvio("O Melhor Envio recusou o token. Gere outro no painel deles.");
  if (!r.ok) throw new ErroEnvio([j.message ?? j.error, ...Object.values(j.errors ?? {}).flat()].filter(Boolean).slice(0, 3).join(" ") || `O Melhor Envio respondeu com erro ${r.status}.`, r.status >= 500 && method !== "GET");
  return j as T;
}

const volume = (p: Pacote, n: number) => ({ height: Math.max(p.altura, Math.ceil(p.altura * n / 2)), width: p.largura, length: p.comprimento, weight: Math.round(p.peso * n * 1000) / 1000 });
export type Opcao = { id: number; nome: string; cents: number; dias: number };
export async function cotar(c: ConfigEnvio, cep: string, pulseiras: number, valorCents: number): Promise<Opcao[]> {
  const l = await me<{ id: number; name: string; price?: string; custom_price?: string; delivery_time?: number; error?: string; company?: { name: string } }[]>(c, "POST", "/shipment/calculate", { from: { postal_code: c.remetente.cep }, to: { postal_code: cep }, package: volume(c.pacote, pulseiras), options: { insurance_value: valorCents / 100, receipt: false, own_hand: false } });
  return (Array.isArray(l) ? l : []).filter((x) => !x.error && Number(x.custom_price ?? x.price) > 0).map((x) => ({ id: x.id, nome: [x.company?.name, x.name].filter(Boolean).join(" "), cents: Math.round(Number(x.custom_price ?? x.price) * 100), dias: x.delivery_time ?? 0 })).sort((a, b) => a.cents - b.cents);
}

type Destino = { customerName: string; phone: string; email: string; cep: string; street: string; number: string; complement: string; neighborhood: string; city: string; state: string; code: string };
export async function poeNoCarrinho(c: ConfigEnvio, o: Destino, cpf: string, servico: number, pulseiras: number, valorCents: number) {
  const r = c.remetente, doc = r.doc.replace(/\D/g, "");
  const x = await me<{ id: string; protocol?: string; price?: number | string }>(c, "POST", "/cart", {
    service: servico,
    from: { name: r.nome, phone: r.telefone, email: r.email, ...(doc.length === 14 ? { company_document: doc } : { document: doc }), address: r.rua, number: r.numero, complement: r.complemento, district: r.bairro, city: r.cidade, state_abbr: r.uf, country_id: "BR", postal_code: r.cep },
    to: { name: o.customerName, phone: o.phone, email: o.email, document: cpf, address: o.street, number: o.number, complement: o.complement, district: o.neighborhood, city: o.city, state_abbr: o.state, country_id: "BR", postal_code: o.cep },
    products: [{ name: "Pulseira de identificação", quantity: pulseiras, unitary_value: Math.round(valorCents / Math.max(1, pulseiras)) / 100 }],
    volumes: [volume(c.pacote, pulseiras)],
    options: { insurance_value: valorCents / 100, receipt: false, own_hand: false, reverse: false, non_commercial: true, platform: "ELO", tags: [{ tag: o.code, url: null }] },
  });
  return { id: x.id, protocolo: x.protocol, cents: Math.round(Number(x.price ?? 0) * 100) };
}
