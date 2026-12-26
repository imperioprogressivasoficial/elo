import { randomBytes } from "node:crypto";
import { Router, type IRouter, type Response } from "express";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { db, ordersTable, settingsTable, usersTable } from "@workspace/db";
import { cotar, configEnvio, ErroEnvio, me, PACOTE, poeNoCarrinho, type ConfigEnvio } from "../lib/melhorenvio";
import { configMl, ErroMl, guardaMl, ml, mlJson, troca } from "../lib/mercadolivre";
import { cpfOk, cnpjOk } from "../lib/documento";
import { logger } from "../lib/logger";
import { MONTHLY_CENTS } from "../lib/precos";
import { addNotification, newBandCode } from "./elo";
import { clean, novoCodigo, saveSetting, setting } from "./loja";
import { allowed, ipOf } from "./achados";
import { siteOrigin } from "./parceiros";

/** Loja do administrador: despacho dos pedidos pelo Melhor Envio e vendas do Mercado Livre na mesma fila. */
const router: IRouter = Router();
type Order = typeof ordersTable.$inferSelect;
const agora = () => new Date().toISOString();
const falha = (res: Response, e: unknown) => { if (e instanceof ErroEnvio || e instanceof ErroMl) { res.status(502).json({ error: e.message }); return; } throw e; };
const digitos = (v: unknown, n: number) => clean(v, 40).replace(/\D/g, "").slice(0, n);
/** Pulseiras que vão na caixa: renovação não leva nada. */
export const noPacote = (o: Order) => o.items.reduce((n, i) => n + (i.renew ? 0 : 1 + (i.extra ? 1 : 0)), 0);

/** Muda a situação do pedido uma vez só e avisa a família quando sai e quando chega. */
export async function andou(o: Order, status: "production" | "shipped" | "delivered" | "canceled", mais: Partial<Order> = {}) {
  const [novo] = await db.update(ordersTable).set({ ...mais, status, history: [...o.history, { status, at: agora() }], updatedAt: new Date() }).where(and(eq(ordersTable.id, o.id), eq(ordersTable.status, o.status))).returning();
  if (!novo || (status !== "shipped" && status !== "delivered") || !o.email) return novo ?? null;
  const [u] = await db.select({ id: usersTable.id }).from(usersTable).where(eq(usersTable.email, o.email.toLowerCase()));
  if (u) await addNotification(u.id, status === "shipped" ? "Sua pulseira está a caminho" : "Sua pulseira chegou", status === "shipped" ? "Toque para acompanhar a entrega." : "Ative no perfil da criança para começar.", "plan", `pedido:${o.code}:${status}`, status === "shipped" ? `/vendas/pedido?c=${o.code}` : "/criancas").catch(() => undefined);
  return novo;
}

/* ---------- Melhor Envio ---------- */
const publica = (c: ConfigEnvio | null) => (c ? { ligado: true, email: c.email, teste: c.teste, remetente: c.remetente, pacote: c.pacote } : { ligado: false, pacote: PACOTE });
router.get("/admin/envio", async (_req, res): Promise<void> => {
  const c = await configEnvio(); if (!c) { res.json(publica(null)); return; }
  try { const b = await me<{ balance: number }>(c, "GET", "/balance"); res.json({ ...publica(c), saldoCents: Math.round(Number(b.balance) * 100) }); }
  catch (e) { if (!(e instanceof ErroEnvio)) throw e; res.json({ ...publica(c), erro: e.message }); }
});
router.put("/admin/envio", async (req, res): Promise<void> => {
  const b = req.body ?? {}, velho = await configEnvio();
  if (b.clear === true) { await db.delete(settingsTable).where(eq(settingsTable.key, "melhor_envio")); res.json(publica(null)); return; }
  const r = b.remetente ?? {}, p = b.pacote ?? {}, num = (v: unknown, min: number, max: number) => { const n = Number(String(v).replace(",", ".")); return n >= min && n <= max ? n : null; };
  const token = clean(b.token, 4000) || velho?.token || "", email = clean(b.email, 120).toLowerCase(), doc = digitos(r.doc, 14);
  const remetente = { nome: clean(r.nome, 80), telefone: digitos(r.telefone, 13), email, doc, cep: digitos(r.cep, 8), rua: clean(r.rua, 120), numero: clean(r.numero, 20), complemento: clean(r.complemento, 60), bairro: clean(r.bairro, 80), cidade: clean(r.cidade, 80), uf: clean(r.uf, 2).toUpperCase() };
  const pacote = { altura: num(p.altura, 1, 100), largura: num(p.largura, 8, 100), comprimento: num(p.comprimento, 13, 100), peso: num(p.peso, 0.01, 30) };
  const erro = !token || !/^[\x21-\x7e]{20,}$/.test(token) ? "Cole o token do Melhor Envio." : !/^\S+@\S+\.\S+$/.test(email) ? "Informe o e-mail da conta do Melhor Envio." : !(doc.length === 14 ? cnpjOk(doc) : cpfOk(doc)) ? "Confira o CPF ou CNPJ de quem envia."
    : remetente.nome.length < 3 || remetente.telefone.length < 10 || remetente.cep.length !== 8 || !remetente.rua || !remetente.numero || !remetente.bairro || !remetente.cidade || remetente.uf.length !== 2 ? "Complete o endereço de quem envia." : Object.values(pacote).some((v) => v === null) ? "Confira as medidas do pacote." : null;
  if (erro) { res.status(400).json({ error: erro }); return; }
  const c = { token, email, teste: b.teste === true, remetente, pacote } as ConfigEnvio;
  // Só guarda depois que o Melhor Envio aceita.
  try { const s = await me<{ balance: number }>(c, "GET", "/balance"); await saveSetting("melhor_envio", JSON.stringify(c)); res.json({ ...publica(c), saldoCents: Math.round(Number(s.balance) * 100) }); } catch (e) { falha(res, e); }
});
const pedido = async (code: unknown) => (await db.select().from(ordersTable).where(eq(ordersTable.code, String(code).toUpperCase())))[0];
const PRONTO = ["paid", "production"];
const valor = (o: Order) => Math.max(1000, Math.min(o.totalCents, 30_000));
router.get("/admin/envio/:code/cotacao", async (req, res): Promise<void> => {
  const c = await configEnvio(), o = await pedido(req.params.code);
  if (!c) { res.status(409).json({ error: "Ligue o Melhor Envio primeiro." }); return; }
  if (!o || !noPacote(o)) { res.status(404).json({ error: "Este pedido não tem entrega." }); return; }
  if (!/^\d{8}$/.test(o.cep)) { res.status(409).json({ error: "O pedido está sem CEP." }); return; }
  const cpf = (o.checkoutData as { cpf?: string } | null)?.cpf;
  try { res.json({ opcoes: await cotar(c, o.cep, noPacote(o), valor(o)), temCpf: !!cpf }); } catch (e) { falha(res, e); }
});
/** Compra a etiqueta. Gasta saldo de verdade: exige o preço confirmado na tela e nunca compra duas vezes o mesmo pedido. */
router.post("/admin/envio/:code/etiqueta", async (req, res): Promise<void> => {
  const c = await configEnvio(), o = await pedido(req.params.code), servico = Number(req.body?.servico), cents = Number(req.body?.cents);
  if (!c) { res.status(409).json({ error: "Ligue o Melhor Envio primeiro." }); return; }
  if (!o || !noPacote(o) || !PRONTO.includes(o.status)) { res.status(409).json({ error: "Só dá para gerar etiqueta de pedido pago e ainda não enviado." }); return; }
  if (!Number.isInteger(servico) || !Number.isInteger(cents) || cents <= 0) { res.status(400).json({ error: "Escolha o envio." }); return; }
  const cpf = digitos(req.body?.cpf, 11) || String((o.checkoutData as { cpf?: string } | null)?.cpf ?? "");
  if (!cpfOk(cpf)) { res.status(400).json({ error: "Informe o CPF de quem recebe. A transportadora exige.", campo: "cpf" }); return; }
  const marca = { via: "melhorenvio" as const, id: "", estado: "comprando", servico: clean(req.body?.nome, 60), cents, em: agora() };
  const [meu] = await db.update(ordersTable).set({ envio: marca }).where(and(eq(ordersTable.id, o.id), isNull(ordersTable.envio))).returning();
  if (!meu) { res.status(409).json({ error: "Este pedido já tem uma etiqueta ou uma compra em andamento." }); return; }
  const poe = (envio: Order["envio"]) => db.update(ordersTable).set({ envio }).where(eq(ordersTable.id, o.id));
  let id = "";
  try {
    const cart = await poeNoCarrinho(c, o, cpf, servico, noPacote(o), valor(o)); id = cart.id;
    if (cart.cents > cents + 1) { await me(c, "DELETE", `/cart/${id}`).catch(() => undefined); await poe(null); res.status(409).json({ error: `O preço mudou para R$ ${(cart.cents / 100).toFixed(2).replace(".", ",")}. Confira e confirme de novo.` }); return; }
    const envio = { ...marca, id, protocolo: cart.protocolo, cents: cart.cents || cents };
    await poe(envio);
    await me(c, "POST", "/shipment/checkout", { orders: [id] });
    await me(c, "POST", "/shipment/generate", { orders: [id] }).catch((e) => logger.warn({ err: e, code: o.code }, "Etiqueta comprada, geração pendente"));
    const { cpf: _cpf, ...resto } = (o.checkoutData ?? {}) as Record<string, unknown>;
    const mais = { envio: { ...envio, estado: "comprada" }, checkoutData: o.checkoutData ? resto : null };
    res.json(o.status === "paid" ? await andou({ ...o, envio }, "production", mais) : (await db.update(ordersTable).set(mais).where(eq(ordersTable.id, o.id)).returning())[0]);
  } catch (e) {
    // Resposta perdida depois do pedido de compra: pode ter comprado. Trava até alguém conferir, para não pagar duas vezes.
    if (e instanceof ErroEnvio && e.incerto && id) await poe({ ...marca, id, estado: "conferir" });
    else { if (id) await me(c, "DELETE", `/cart/${id}`).catch(() => undefined); await poe(null); }
    if (e instanceof ErroEnvio && e.incerto && id) { res.status(502).json({ error: "O Melhor Envio não confirmou a compra. Toque em Conferir envio antes de tentar de novo." }); return; }
    falha(res, e);
  }
});
router.get("/admin/envio/:code/imprimir", async (req, res): Promise<void> => {
  const o = await pedido(req.params.code);
  try {
    if (o?.envio?.via === "mercadolivre") {
      const r = await ml(`/shipment_labels?shipment_ids=${encodeURIComponent(o.envio.id)}&response_type=pdf`);
      res.setHeader("content-type", "application/pdf"); res.setHeader("content-disposition", `inline; filename="etiqueta-${o.code}.pdf"`); res.end(Buffer.from(await r.arrayBuffer())); return;
    }
    const c = await configEnvio();
    if (!c || !o?.envio?.id || o.envio.estado !== "comprada") { res.status(404).json({ error: "Este pedido não tem etiqueta." }); return; }
    await me(c, "POST", "/shipment/generate", { orders: [o.envio.id] }).catch(() => undefined);
    res.json({ url: (await me<{ url: string }>(c, "POST", "/shipment/print", { mode: "public", orders: [o.envio.id] })).url });
  } catch (e) { falha(res, e); }
});

/** Confere no Melhor Envio e no Mercado Livre o que já foi postado e entregue. */
export async function confereEnvios() {
  const abertos = await db.select().from(ordersTable).where(and(inArray(ordersTable.status, ["paid", "production", "shipped"]), sql`${ordersTable.envio} is not null`));
  let mudou = 0; const c = await configEnvio(), meus = c ? abertos.filter((o) => o.envio?.via === "melhorenvio" && o.envio.id) : [];
  for (let i = 0; c && i < meus.length; i += 50) {
    const lote = meus.slice(i, i + 50), r = await me<Record<string, { status?: string; tracking?: string | null; melhorenvio_tracking?: string | null }>>(c, "POST", "/shipment/tracking", { orders: lote.map((o) => o.envio!.id) });
    for (const o of lote) {
      const x = r[o.envio!.id]; if (!x) { if (o.envio!.estado === "conferir" && Date.now() - Date.parse(o.envio!.em) > 10 * 60_000) await db.update(ordersTable).set({ envio: null }).where(eq(ordersTable.id, o.id)); continue; }
      const trackingCode = x.tracking || x.melhorenvio_tracking || o.trackingCode, comprou = ["released", "posted", "delivered", "undelivered"].includes(x.status ?? "");
      if (o.envio!.estado === "conferir") { await db.update(ordersTable).set({ envio: comprou ? { ...o.envio!, estado: "comprada" } : null }).where(eq(ordersTable.id, o.id)); if (!comprou) continue; }
      if (x.status === "canceled") { await db.update(ordersTable).set({ envio: null, trackingCode: null }).where(eq(ordersTable.id, o.id)); mudou++; continue; }
      const alvo = x.status === "delivered" ? "delivered" as const : x.status === "posted" ? "shipped" as const : null;
      if (alvo && alvo !== o.status) { await andou({ ...o }, alvo, { trackingCode }); mudou++; } else if (trackingCode !== o.trackingCode) { await db.update(ordersTable).set({ trackingCode }).where(eq(ordersTable.id, o.id)); mudou++; }
    }
  }
  return mudou;
}
router.post("/admin/envio/conferir", async (_req, res): Promise<void> => {
  try { const n = await confereEnvios(), v = (await configMl())?.refresh ? await buscaVendas() : null; res.json({ mudou: n, vendas: v?.novas ?? 0 }); } catch (e) { falha(res, e); }
});

/* ---------- Mercado Livre ---------- */
type Venda = { id: number; status: string; date_closed?: string; date_created: string; total_amount: number; buyer?: { nickname?: string; first_name?: string; last_name?: string }; shipping?: { id?: number | null }; order_items: { quantity: number; unit_price: number; item: { id: string; title: string; variation_attributes?: { name: string; value_name: string }[] } }[] };
type Remessa = { status?: string; tracking_number?: string | null; destination?: { receiver_name?: string; receiver_phone?: string; shipping_address?: Endereco }; receiver_address?: Endereco };
type Endereco = { zip_code?: string; street_name?: string; street_number?: string; comment?: string | null; neighborhood?: { name?: string }; city?: { name?: string }; state?: { id?: string }; receiver_name?: string };
const CORES: Record<string, string> = { amarelo: "amarelo", verde: "verde", preto: "preto", azul: "azul", vermelho: "vermelho", tiffany: "tiffany" };
const variante = (v: Venda["order_items"][number]["item"]) => {
  const de = (n: RegExp) => (v.variation_attributes ?? []).find((a) => n.test(a.name))?.value_name?.toLowerCase() ?? "";
  return { color: Object.entries(CORES).find(([k]) => de(/cor/i).includes(k))?.[1] ?? "tiffany", size: de(/tamanho|medida|size/i).match(/180|202|210/)?.[0] ?? "202" };
};
/** Uma venda do Mercado Livre vira um pedido do ELO, com o código de cada pulseira. A mesma venda nunca entra duas vezes. */
async function entraVenda(v: Venda, anuncios: Set<string>): Promise<"nova" | "mudou" | null> {
  const externo = `ml:${v.id}`, [ja] = await db.select().from(ordersTable).where(eq(ordersTable.externo, externo));
  const remessa = v.shipping?.id ? await mlJson<Remessa>(`/shipments/${v.shipping.id}`, { "x-format-new": "true" }).catch(() => null) : null;
  if (ja) {
    if (["cancelled", "invalid"].includes(v.status)) { if (ja.status !== "canceled") { await andou(ja, "canceled"); return "mudou"; } return null; }
    const alvo = remessa?.status === "delivered" ? "delivered" as const : remessa?.status === "shipped" ? "shipped" as const : null, ordem = ["paid", "production", "shipped", "delivered"];
    if (alvo && ordem.indexOf(alvo) > ordem.indexOf(ja.status)) { await andou(ja, alvo, { trackingCode: remessa?.tracking_number ?? ja.trackingCode }); return "mudou"; }
    if (remessa?.tracking_number && remessa.tracking_number !== ja.trackingCode) { await db.update(ordersTable).set({ trackingCode: remessa.tracking_number }).where(eq(ordersTable.id, ja.id)); return "mudou"; }
    return null;
  }
  const linhas = v.order_items.filter((i) => anuncios.has(i.item.id));
  if (v.status !== "paid" || !linhas.length) return null;
  const items = linhas.flatMap((l) => Array.from({ length: Math.min(l.quantity, 20) }, () => ({ childName: "", ...variante(l.item), bandCode: newBandCode(), card: false, plan: "mensal" as const, planCents: MONTHLY_CENTS })));
  const e = remessa?.destination?.shipping_address ?? remessa?.receiver_address, pago = new Date(v.date_closed ?? v.date_created), entregue = remessa?.status === "delivered", saiu = remessa?.status === "shipped";
  const status = entregue ? "delivered" : saiu ? "shipped" : "paid";
  const [novo] = await db.insert(ordersTable).values({
    code: novoCodigo(), status, canal: "mercadolivre", externo, origem: "mercadolivre", customerName: remessa?.destination?.receiver_name || e?.receiver_name || [v.buyer?.first_name, v.buyer?.last_name].filter(Boolean).join(" ") || v.buyer?.nickname || "Cliente do Mercado Livre",
    phone: "", email: "", cep: (e?.zip_code ?? "").replace(/\D/g, ""), street: e?.street_name ?? "", number: e?.street_number ?? "", complement: e?.comment ?? "", neighborhood: e?.neighborhood?.name ?? "", city: e?.city?.name ?? "", state: (e?.state?.id ?? "").replace(/^BR-/, "").slice(0, 2),
    items, totalCents: Math.round(linhas.reduce((n, l) => n + l.unit_price * l.quantity, 0) * 100), captureMethod: "mercadolivre", paidAt: pago, trackingCode: remessa?.tracking_number ?? null, history: [{ status: "paid", at: pago.toISOString() }, ...(status !== "paid" ? [{ status, at: agora() }] : [])],
    ...(v.shipping?.id ? { envio: { via: "mercadolivre" as const, id: String(v.shipping.id), estado: "comprada", em: agora() } } : {}),
  }).onConflictDoNothing().returning({ id: ordersTable.id });
  return novo ? "nova" : null;
}
export async function buscaVendas() {
  const c = await configMl(); if (!c?.refresh || !c.userId) return { novas: 0, mudou: 0 };
  const anuncios = new Set(c.anuncios); let novas = 0, mudou = 0;
  if (anuncios.size) for (let offset = 0; offset < 200; offset += 50) {
    const r = await mlJson<{ results: Venda[]; paging: { total: number } }>(`/orders/search?seller=${c.userId}&sort=date_desc&limit=50&offset=${offset}`);
    for (const v of r.results) { const x = await entraVenda(v, anuncios); if (x === "nova") novas++; else if (x) mudou++; }
    if (offset + 50 >= r.paging.total) break;
  }
  await guardaMl((x) => (x ? { ...x, ultima: agora() } : null));
  return { novas, mudou };
}
const voltaMl = (req: Parameters<typeof siteOrigin>[0]) => `${siteOrigin(req)}/api/mercadolivre/volta`;
const mlPublica = async (req: Parameters<typeof siteOrigin>[0]) => { const c = await configMl(); return { app: !!c?.clientId, clientId: c?.clientId ?? "", ligado: !!c?.refresh, nome: c?.nome ?? null, anuncios: c?.anuncios ?? [], ultima: c?.ultima ?? null, volta: voltaMl(req), avisos: `${siteOrigin(req)}/api/mercadolivre/aviso` }; };
router.get("/admin/mercadolivre", async (req, res): Promise<void> => { res.json(await mlPublica(req)); });
router.put("/admin/mercadolivre", async (req, res): Promise<void> => {
  const b = req.body ?? {};
  if (b.clear === true) { await guardaMl(() => null); res.json(await mlPublica(req)); return; }
  if (Array.isArray(b.anuncios)) { await guardaMl((c) => (c ? { ...c, anuncios: b.anuncios.map((x: unknown) => clean(x, 30)).filter((x: string) => /^ML[A-Z]\d+$/.test(x)).slice(0, 100) } : null)); res.json(await mlPublica(req)); return; }
  const clientId = digitos(b.clientId, 30), secret = clean(b.secret, 100);
  if (!clientId || !/^[\x21-\x7e]{16,100}$/.test(secret)) { res.status(400).json({ error: "Confira o ID do aplicativo e a chave secreta." }); return; }
  await guardaMl((c) => ({ anuncios: c?.anuncios ?? [], clientId, secret }));
  res.json(await mlPublica(req));
});
router.post("/admin/mercadolivre/ligar", async (req, res): Promise<void> => {
  const estado = randomBytes(24).toString("hex"), volta = voltaMl(req), c = await guardaMl((x) => (x ? { ...x, estado, volta, estadoAte: Date.now() + 15 * 60_000 } : null));
  if (!c) { res.status(409).json({ error: "Salve o aplicativo primeiro." }); return; }
  res.json({ url: `${process.env.MERCADO_LIVRE_LOGIN ?? "https://auth.mercadolivre.com.br"}/authorization?${new URLSearchParams({ response_type: "code", client_id: c.clientId, redirect_uri: volta, state: estado })}` });
});
/** O Mercado Livre devolve a pessoa aqui. Só vale com o código de uso único que saiu do painel. */
router.get("/mercadolivre/volta", async (req, res): Promise<void> => {
  const code = clean(req.query.code, 200), c = await configMl(), fim = (r: string) => res.redirect(`/admin/conexoes?r=${r}`);
  if (!allowed(`ml-volta:${ipOf(req)}`, 20, 15 * 60_000) || !c?.estado || !c.volta || (c.estadoAte ?? 0) < Date.now() || String(req.query.state ?? "") !== c.estado || !code) { fim("expirou"); return; }
  await guardaMl((x) => (x ? { ...x, estado: undefined, estadoAte: undefined } : null));
  try {
    const t = await troca(c, { grant_type: "authorization_code", code, redirect_uri: c.volta });
    await guardaMl((x) => (x ? { ...x, ...t } : null));
    const eu = await mlJson<{ id: number; nickname?: string }>("/users/me");
    await guardaMl((x) => (x ? { ...x, userId: eu.id, nome: eu.nickname } : null)); fim("ok");
  } catch (e) { logger.warn({ err: e }, "Mercado Livre não ligou"); fim("erro"); }
});
router.get("/admin/mercadolivre/anuncios", async (_req, res): Promise<void> => {
  try {
    const c = await configMl(); if (!c?.userId) { res.status(409).json({ error: "Ligue a conta primeiro." }); return; }
    const ids = (await mlJson<{ results: string[] }>(`/users/${c.userId}/items/search?limit=100`)).results, items: { id: string; titulo: string; cents: number; foto: string | null; estoque: number; ativo: boolean }[] = [];
    for (let i = 0; i < ids.length; i += 20) for (const x of await mlJson<{ code: number; body: { id: string; title: string; price: number; thumbnail?: string; available_quantity?: number; status?: string } }[]>(`/items?ids=${ids.slice(i, i + 20).join(",")}&attributes=id,title,price,thumbnail,available_quantity,status`)) if (x.code === 200) items.push({ id: x.body.id, titulo: x.body.title, cents: Math.round(x.body.price * 100), foto: x.body.thumbnail?.replace(/^http:/, "https:") ?? null, estoque: x.body.available_quantity ?? 0, ativo: x.body.status === "active" });
    res.json({ items });
  } catch (e) { falha(res, e); }
});
router.post("/admin/mercadolivre/buscar", async (_req, res): Promise<void> => { try { res.json(await buscaVendas()); } catch (e) { falha(res, e); } });
/** Aviso de venda. O corpo não tem assinatura: serve só de sinal, e a venda é lida direto na conta. */
let ultimoAviso = 0;
router.post("/mercadolivre/aviso", async (req, res): Promise<void> => {
  res.sendStatus(200);
  if (!/^\/orders\/\d+$/.test(String(req.body?.resource ?? "")) || Date.now() - ultimoAviso < 10_000) return;
  ultimoAviso = Date.now(); setTimeout(() => { buscaVendas().catch((e) => logger.warn({ err: e }, "Vendas do Mercado Livre não vieram")); }, 3000).unref();
});

/** Rotina do servidor. */
export async function rotinaLoja() {
  const partes: string[] = [];
  if ((await configMl())?.refresh) { const r = await buscaVendas(); partes.push(`${r.novas} vendas novas`); }
  if (await setting("melhor_envio")) partes.push(`${await confereEnvios()} envios atualizados`);
  return partes.join(" · ") || "Nada ligado";
}
export default router;
