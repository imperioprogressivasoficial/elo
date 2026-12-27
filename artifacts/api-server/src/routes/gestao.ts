import { createHash } from "node:crypto";
import { Router, type IRouter } from "express";
import { and, desc, eq, gte, inArray, isNotNull, lte, notLike, sql } from "drizzle-orm";
import { aparelhosTable, childrenTable, db, gastosTable, identitiesTable, instalacoesTable, leadsTable, ordersTable, orgsTable, partnerPayoutsTable, partnersTable, payeesTable, pushSubscriptionsTable, recadosTable, routinesTable, sessionsTable, tripMarksTable, usersTable, vanLogTable, vansTable, vehicleChecksTable } from "@workspace/db";
import { canalDe } from "../lib/canal";
import { kiwifyData } from "../lib/kiwify";
import { covers, paidOrders, planState, type Cover } from "../lib/plano";
import { sessionOrg } from "../lib/painel";
import { EXIGE_DESDE } from "../lib/liberado";
import { MONTHLY_CENTS } from "../lib/precos";
import { sendPushVan } from "../lib/push";
import { allowed, ipOf } from "./achados";
import { conversas } from "./ajuda";
import { noPacote } from "./envios";
import { addNotification, BAND_READS, brTime, DEMO_DOMAIN } from "./elo";
import { clean, saveSetting, setting } from "./loja";
import { KINDS } from "./ocorrencias";

/** Gestão do ELO: recorrência, clientes, avisos, investimento, relatórios e documento. A chave é conferida em admin.ts (/admin). */
const router: IRouter = Router();
const DIA = 86_400_000;
const dataBr = (d: Date | null | undefined) => (d ? brTime(d).date : "");
const usuarios = () => db.select({ id: usersTable.id, root: usersTable.familyOwnerId, name: usersTable.name, email: usersTable.email, phone: usersTable.phone, origem: usersTable.origem, verifiedAt: usersTable.verifiedAt, createdAt: usersTable.createdAt }).from(usersTable).where(notLike(usersTable.email, `%${DEMO_DOMAIN}`)).orderBy(desc(usersTable.createdAt));

/* ---------- Recorrência: quem pagou e quem não pagou ---------- */
async function recorrencia() {
  const [users, todos, orders, vans, parceiros, abertos] = await Promise.all([usuarios(), db.select().from(childrenTable).orderBy(childrenTable.name), paidOrders(), db.select({ id: vansTable.id, nome: vansTable.driverName }).from(vansTable), db.select({ id: partnersTable.id, nome: partnersTable.name, company: partnersTable.company, kind: partnersTable.kind }).from(partnersTable), db.select().from(ordersTable).where(eq(ordersTable.status, "pending")).orderBy(desc(ordersTable.createdAt)).limit(200)]);
  const dono = new Map(users.map((u) => [u.id, u])), porPulseira = new Map<string, Cover[]>(), ultimo = new Map<string, (typeof orders)[number]>(), vezes = new Map<string, number>();
  for (const c of covers(orders)) porPulseira.set(c.bandCode, [...(porPulseira.get(c.bandCode) ?? []), c]);
  for (const o of [...orders].sort((a, b) => a.paidAt!.getTime() - b.paidAt!.getTime())) for (const i of o.items) if (i.bandCode && !i.onlyCard) { ultimo.set(i.bandCode, o); vezes.set(i.bandCode, (vezes.get(i.bandCode) ?? 0) + 1); }
  const veiculo = new Map(vans.map((v) => [v.id, v.nome])), quem = new Map(parceiros.map((p) => [p.id, p.company || p.nome])), vistas = new Set<string>();
  const linha = (band: string | null, nome: string, familia: string, telefone: string, email: string, kidId: number | null, van: string | null) => {
    const p = planState(band ? porPulseira.get(band) ?? [] : []), o = band ? ultimo.get(band) : undefined, k = kiwifyData(o?.checkoutData);
    // Situação em uma palavra: cobrança que não passou, plano cancelado que ainda vale até o fim do período, em dia, vencido ou nunca pagou.
    const situacao = p.state === "sem" ? "nunca" : k?.subscription === "late" ? "atrasado" : p.state === "vencido" ? "vencido" : k?.subscription === "canceled" ? "cancelado" : "emdia";
    return { id: kidId ?? `p:${band}`, crianca: nome, familia, telefone, email, transporte: van, situacao, ate: p.until, pagoEm: o?.paidAt ?? null, cents: o ? (o.items.find((i) => i.bandCode === band)?.planCents ?? MONTHLY_CENTS) : 0, pagamentos: band ? vezes.get(band) ?? 0 : 0, sozinho: k?.subscription === "active", canal: o?.canal ?? null, indicou: o?.partnerId ? quem.get(o.partnerId) ?? null : null };
  };
  const linhas = todos.filter((k) => dono.has(k.familyId)).map((k) => { if (k.bandCode) vistas.add(k.bandCode); const u = dono.get(k.familyId)!, d = u.root ? dono.get(u.root) ?? u : u; return linha(k.bandCode, k.name, d.name, d.phone, d.email, k.id, k.vanId ? veiculo.get(k.vanId) ?? null : null); });
  // Pagou e ainda não ativou a pulseira no app: também é cliente.
  for (const [band, o] of ultimo) if (!vistas.has(band)) linhas.push({ ...linha(band, o.items.find((i) => i.bandCode === band)?.childName || "Pulseira ainda não ativada", o.customerName, o.phone, o.email, null, null), id: `p:${band}` });
  return { linhas, abertos };
}
router.get("/admin/recorrencia", async (_req, res): Promise<void> => {
  const { linhas, abertos } = await recorrencia(), n = (s: string) => linhas.filter((l) => l.situacao === s), agora = Date.now(), mes = brTime().date.slice(0, 7);
  const soma = (l: typeof linhas) => l.length * MONTHLY_CENTS, emdia = n("emdia");
  const pagos = await paidOrders(), doMes = pagos.filter((o) => dataBr(o.paidAt).startsWith(mes));
  res.json({ linhas, resumo: {
    emDia: emdia.length, atrasado: n("atrasado").length, vencido: n("vencido").length, cancelado: n("cancelado").length, nunca: n("nunca").length,
    mensalCents: soma([...emdia, ...n("atrasado")]), emRiscoCents: soma([...n("atrasado"), ...n("vencido")]), recebidoMesCents: doMes.reduce((a, o) => a + o.totalCents, 0), pagamentosMes: doMes.length,
    proximos7Cents: soma(emdia.filter((l) => l.ate && l.ate.getTime() - agora < 7 * DIA)), proximos30Cents: soma(emdia.filter((l) => l.ate && l.ate.getTime() - agora < 30 * DIA)),
  }, abertos: abertos.map((o) => ({ code: o.code, nome: o.customerName, telefone: o.phone, cents: o.totalCents, em: o.createdAt, link: o.checkoutUrl, renova: o.items.some((i) => i.renew) })) });
});

/* ---------- Clientes ---------- */
router.get("/admin/clientes", async (_req, res): Promise<void> => {
  const [users, kids, { linhas }, contatos, acessos, ids] = await Promise.all([usuarios(), db.select().from(childrenTable), recorrencia(), db.select().from(leadsTable).orderBy(desc(leadsTable.createdAt)).limit(300), db.select({ u: sessionsTable.userId, em: sql<string>`max(${sessionsTable.lastSeenAt})` }).from(sessionsTable).groupBy(sessionsTable.userId), db.select({ u: identitiesTable.userId, s: identitiesTable.status }).from(identitiesTable).where(isNotNull(identitiesTable.userId))]);
  const visto = new Map(acessos.map((a) => [a.u, a.em])), plano = new Map(linhas.map((l) => [l.id, l])), doc = new Map(ids.map((i) => [i.u, i.s]));
  res.json({ familias: users.filter((u) => !u.root).map((u) => { const gente = users.filter((x) => x.id === u.id || x.root === u.id), g = new Set(gente.map((x) => x.id)); return { id: u.id, nome: u.name, email: u.email, telefone: u.phone, desde: u.createdAt, origem: u.origem, identidade: gente.some((x) => x.verifiedAt) ? "aprovado" : doc.get(u.id) ?? "nova", visto: gente.map((x) => visto.get(x.id)).filter(Boolean).sort().at(-1) ?? null, pessoas: gente.length,
    criancas: kids.filter((k) => g.has(k.familyId)).map((k) => { const p = plano.get(k.id); return { id: k.id, nome: k.name, escola: k.schoolLabel, transporte: p?.transporte ?? null, situacao: p?.situacao ?? "nunca", ate: p?.ate ?? null, pulseira: !!k.bandCode }; }) }; }),
  contatos: contatos.map((c) => ({ id: c.id, nome: c.name, telefone: c.phone, perfil: c.profile, empresa: c.company, veiculos: c.vehicles, origem: c.source, em: c.createdAt })) });
});

/* ---------- Motoristas ---------- */
router.get("/admin/motoristas", async (_req, res): Promise<void> => {
  const [vans, orgs, kids, usos, notas, rosto, carro, contas, parceiros, pagas] = await Promise.all([
    db.select().from(vansTable).where(eq(vansTable.isDemo, false)).orderBy(desc(vansTable.createdAt)), db.select({ id: orgsTable.id, nome: orgsTable.name }).from(orgsTable), db.select({ van: childrenTable.vanId, band: childrenTable.bandCode }).from(childrenTable).where(isNotNull(childrenTable.vanId)),
    db.select({ van: routinesTable.vanId, dia: sql<string>`max(${routinesTable.date})`, n: sql<number>`count(distinct ${routinesTable.date})::int` }).from(routinesTable).where(and(eq(routinesTable.category, "transport"), isNotNull(routinesTable.vanId), gte(routinesTable.date, dataBr(new Date(Date.now() - 30 * DIA))))).groupBy(routinesTable.vanId),
    db.select({ van: tripMarksTable.vanId, media: sql<number>`round(avg(${tripMarksTable.stars}),1)::float`, n: sql<number>`count(*)::int` }).from(tripMarksTable).where(sql`${tripMarksTable.stars} > 0`).groupBy(tripMarksTable.vanId),
    db.select({ van: identitiesTable.vanId, s: identitiesTable.status }).from(identitiesTable), db.select({ van: vehicleChecksTable.vanId, s: vehicleChecksTable.status }).from(vehicleChecksTable), db.select({ van: payeesTable.vanId, org: payeesTable.orgId, s: payeesTable.status }).from(payeesTable), db.select({ van: partnersTable.vanId, code: partnersTable.code }).from(partnersTable).where(isNotNull(partnersTable.vanId)), paidOrders()]);
  const paga = new Set(covers(pagas).filter((c) => c.to.getTime() > Date.now()).map((c) => c.bandCode)), empresa = new Map(orgs.map((o) => [o.id, o.nome]));
  res.json({ motoristas: vans.map((v) => { const meus = kids.filter((k) => k.van === v.id), uso = usos.find((u) => u.van === v.id), nota = notas.find((n) => n.van === v.id);
    return { id: v.id, code: v.code, nome: v.driverName, telefone: v.driverPhone, empresa: v.orgId ? empresa.get(v.orgId) ?? null : null, tipo: v.tipo, modelo: v.model, placa: v.plate, cor: v.cor, desde: v.createdAt, origem: v.origem, alunos: meus.length, pagantes: meus.filter((k) => k.band && paga.has(k.band)).length,
      rosto: v.verifiedAt ? "aprovado" : rosto.find((r) => r.van === v.id)?.s ?? "nova", veiculo: v.veiculoVerificadoEm ? "aprovado" : carro.find((r) => r.van === v.id)?.s ?? "nova", conta: contas.find((c) => (v.orgId ? c.org === v.orgId : c.van === v.id))?.s ?? "nova", codigo: parceiros.find((p) => p.van === v.id)?.code ?? null,
      garagem: v.garagemLat != null, ultimoUso: uso?.dia ?? null, diasUso: uso?.n ?? 0, nota: nota?.media ?? null, notas: nota?.n ?? 0 }; }) });
});

/* ---------- Avisos ---------- */
const PUBLICO = ["familias", "motoristas", "escolas", "empresas"] as const;
async function destino(p: (typeof PUBLICO)[number]) {
  if (p === "familias") return (await usuarios()).filter((u) => !u.root && !/@teste\./.test(u.email)).map((u) => u.id);
  if (p === "motoristas") return (await db.select({ id: vansTable.id }).from(vansTable).where(eq(vansTable.isDemo, false))).map((v) => v.id);
  return (await db.select({ id: orgsTable.id }).from(orgsTable).where(and(eq(orgsTable.isDemo, false), eq(orgsTable.active, true), eq(orgsTable.kind, p === "escolas" ? "escola" : "empresa")))).map((o) => o.id);
}
router.get("/admin/recados", async (_req, res): Promise<void> => {
  const [lista, ...n] = await Promise.all([db.select().from(recadosTable).orderBy(desc(recadosTable.createdAt)).limit(50), ...PUBLICO.map((p) => destino(p))]);
  const [push] = await db.select({ f: sql<number>`count(distinct ${pushSubscriptionsTable.userId})::int`, m: sql<number>`count(distinct ${pushSubscriptionsTable.vanId})::int` }).from(pushSubscriptionsTable);
  res.json({ recados: lista, publico: Object.fromEntries(PUBLICO.map((p, i) => [p, n[i]!.length])), comAviso: { familias: push?.f ?? 0, motoristas: push?.m ?? 0 } });
});
router.post("/admin/recados", async (req, res): Promise<void> => {
  const publico = PUBLICO.find((p) => p === req.body?.publico), titulo = clean(req.body?.titulo, 60), texto = clean(req.body?.texto, 240);
  if (!publico || titulo.length < 3 || texto.length < 3) { res.status(400).json({ error: "Escolha para quem vai e escreva o título e a mensagem." }); return; }
  const [igual] = await db.select({ id: recadosTable.id }).from(recadosTable).where(and(eq(recadosTable.publico, publico), eq(recadosTable.titulo, titulo), eq(recadosTable.texto, texto), gte(recadosTable.createdAt, new Date(Date.now() - 10 * 60_000))));
  if (igual) { res.status(409).json({ error: "Este aviso acabou de ser enviado." }); return; }
  const ids = await destino(publico);
  const [r] = await db.insert(recadosTable).values({ publico, titulo, texto, pessoas: ids.length }).returning();
  res.status(201).json(r);
  // Em levas, sem segurar a resposta: o app continua rápido enquanto os avisos saem.
  if (publico === "familias" || publico === "motoristas") void (async () => { for (let i = 0; i < ids.length; i += 25) await Promise.allSettled(ids.slice(i, i + 25).map((id) => (publico === "familias" ? addNotification(id, titulo, texto, "aviso", `recado:${r!.id}`) : sendPushVan(id, { title: titulo, body: texto, url: "/motorista", tag: `recado-${r!.id}` })))); })();
});
const recentes = (p: (typeof PUBLICO)[number], desde: Date) => db.select({ id: recadosTable.id, titulo: recadosTable.titulo, texto: recadosTable.texto, em: recadosTable.createdAt }).from(recadosTable).where(and(eq(recadosTable.publico, p), gte(recadosTable.createdAt, desde.getTime() > Date.now() - 14 * DIA ? desde : new Date(Date.now() - 14 * DIA)))).orderBy(desc(recadosTable.createdAt)).limit(3);
/** O recado também aparece dentro do painel e do app do motorista, para quem não ligou as notificações. */
router.get("/painel/recados", async (req, res): Promise<void> => { const org = await sessionOrg(req, res); if (org) res.json({ recados: await recentes(org.kind === "escola" ? "escolas" : "empresas", org.createdAt) }); });
router.get("/driver/:code/recados", async (req, res): Promise<void> => {
  const [van] = await db.select({ em: vansTable.createdAt }).from(vansTable).where(eq(vansTable.code, String(req.params.code).toUpperCase()));
  res.json({ recados: van ? await recentes("motoristas", van.em) : [] });
});

/* ---------- Investimento e marketing ---------- */
export const CATEGORIAS = ["anuncio", "pulseira", "frete", "brinde", "ferramenta", "equipe", "outro"] as const;
const ehData = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
router.get("/admin/investimento", async (req, res): Promise<void> => {
  const n = [30, 90, 365].includes(Number(req.query.dias)) ? Number(req.query.dias) : 30, hoje = brTime().date, desde = dataBr(new Date(Date.now() - (n - 1) * DIA));
  const [gastos, users, vans, orders, contatos, inst, nativos, parceiros] = await Promise.all([db.select().from(gastosTable).where(gte(gastosTable.date, desde)).orderBy(desc(gastosTable.date), desc(gastosTable.id)), usuarios(), db.select().from(vansTable).where(eq(vansTable.isDemo, false)), paidOrders(), db.select().from(leadsTable), db.select().from(instalacoesTable), db.select({ app: aparelhosTable.app, tipo: aparelhosTable.tipo, em: aparelhosTable.createdAt, t: aparelhosTable.token }).from(aparelhosTable).where(inArray(aparelhosTable.tipo, ["android", "ios"])), db.select({ id: partnersTable.id, kind: partnersTable.kind }).from(partnersTable)]);
  const dentro = (d: Date | null) => !!d && dataBr(d) >= desde, tipo = new Map(parceiros.map((p) => [p.id, p.kind]));
  const novas = users.filter((u) => !u.root && dentro(u.createdAt) && !/@teste\./.test(u.email)), motoristas = vans.filter((v) => dentro(v.createdAt));
  // Pagamento novo é a primeira compra: renovação não é cliente novo.
  const compras = orders.filter((o) => dentro(o.paidAt) && o.items.some((i) => !i.renew && !i.onlyCard)), canais = new Map<string, { gastoCents: number; familias: number; motoristas: number; compras: number; receitaCents: number }>();
  const em = (c: string | null) => { const k = c ?? "semorigem"; if (!canais.has(k)) canais.set(k, { gastoCents: 0, familias: 0, motoristas: 0, compras: 0, receitaCents: 0 }); return canais.get(k)!; };
  for (const g of gastos) if (g.canal) em(g.canal).gastoCents += g.cents;
  for (const u of novas) em(u.origem).familias++;
  for (const v of motoristas) em(v.origem).motoristas++;
  for (const o of compras) { const c = em(o.partnerId ? "indicacao" : o.origem); c.compras++; c.receitaCents += o.totalCents; }
  const soma = (l: { cents: number }[]) => l.reduce((a, g) => a + g.cents, 0), anuncios = soma(gastos.filter((g) => g.categoria === "anuncio")), quem = { motorista: 0, escola: 0, pai: 0, direto: 0 } as Record<string, number>;
  for (const o of compras) quem[o.partnerId ? tipo.get(o.partnerId) ?? "direto" : "direto"]!++;
  res.json({ dias: n, desde, ate: hoje, gastos, totalCents: soma(gastos), anunciosCents: anuncios, categorias: CATEGORIAS.map((c) => ({ categoria: c, cents: soma(gastos.filter((g) => g.categoria === c)) })).filter((c) => c.cents),
    novos: { familias: novas.length, motoristas: motoristas.length, compras: compras.length, contatos: contatos.filter((c) => dentro(c.createdAt)).length }, receitaCents: orders.filter((o) => dentro(o.paidAt)).reduce((a, o) => a + o.totalCents, 0),
    // Sem gasto ou sem compra não há custo por cliente: fica vazio em vez de um zero que engana.
    porCompraCents: anuncios && compras.length ? Math.round(anuncios / compras.length) : null, porMotoristaCents: anuncios && motoristas.length ? Math.round(anuncios / motoristas.length) : null,
    canais: [...canais].map(([canal, v]) => ({ canal, ...v })).sort((a, b) => b.receitaCents - a.receitaCents || b.familias + b.motoristas - a.familias - a.motoristas), quem,
    instalacoes: { total: inst.length + nativos.length, periodo: inst.filter((i) => dentro(i.createdAt)).length + nativos.filter((i) => dentro(i.em)).length, apps: ["pais", "motorista", "escola"].map((app) => ({ app, n: inst.filter((i) => i.app === app).length + nativos.filter((i) => i.app === app).length })), sistemas: ["android", "ios", "computador"].map((s) => ({ sistema: s, n: inst.filter((i) => i.sistema === s).length + nativos.filter((i) => i.tipo === s).length })) } });
});
router.post("/admin/gastos", async (req, res): Promise<void> => {
  const b = req.body ?? {}, categoria = CATEGORIAS.find((c) => c === b.categoria), cents = Number(b.cents);
  if (!ehData(b.date) || !categoria || !Number.isInteger(cents) || cents <= 0 || cents > 100_000_000) { res.status(400).json({ error: "Confira a data, o tipo e o valor." }); return; }
  const [g] = await db.insert(gastosTable).values({ date: b.date, categoria, canal: canalDe(b.canal), descricao: clean(b.descricao, 160), cents }).returning(); res.status(201).json(g);
});
router.delete("/admin/gastos/:id", async (req, res): Promise<void> => { const r = await db.delete(gastosTable).where(eq(gastosTable.id, Number(req.params.id) || 0)).returning({ id: gastosTable.id }); res.status(r.length ? 200 : 404).json(r.length ? { ok: true } : { error: "Este gasto já foi apagado." }); });

/** Conta o app instalado. Guarda só um código do aparelho, sem dizer de quem é. */
router.post("/instalou", async (req, res): Promise<void> => {
  const app = ["pais", "motorista", "escola"].find((a) => a === req.body?.app), sistema = ["android", "ios", "computador"].find((a) => a === req.body?.sistema), id = clean(req.body?.aparelho, 60);
  if (app && sistema && /^[a-z0-9-]{16,60}$/i.test(id) && allowed(`instalou:${ipOf(req)}`, 10, DIA)) await db.insert(instalacoesTable).values({ aparelho: createHash("sha256").update(`${app}:${id}`).digest("hex").slice(0, 32), app, sistema }).onConflictDoNothing();
  res.sendStatus(204);
});

/* ---------- Relatórios ---------- */
type Tabela = { nome: string; colunas: string[]; linhas: (string | number)[][] };
const reais = (c: number) => (c / 100).toFixed(2).replace(".", ",");
const SIT: Record<string, string> = { emdia: "Em dia", atrasado: "Cobrança não passou", vencido: "Vencido", cancelado: "Cancelado", nunca: "Nunca pagou" };
const VER: Record<string, string> = { aprovado: "Aprovado", analise: "Em análise", recusado: "Recusado", nova: "Não enviou" };
const LISTA: Record<string, (de: string, ate: string) => Promise<Tabela>> = {
  clientes: async () => { const u = await usuarios(), k = await db.select({ f: childrenTable.familyId }).from(childrenTable); return { nome: "Clientes", colunas: ["Nome", "E-mail", "Celular", "Crianças", "Desde", "Origem", "Identidade"], linhas: u.filter((x) => !x.root).map((x) => { const g = new Set(u.filter((y) => y.id === x.id || y.root === x.id).map((y) => y.id)); return [x.name, x.email, x.phone, k.filter((c) => g.has(c.f)).length, dataBr(x.createdAt), x.origem ?? "", x.verifiedAt ? "Conferida" : ""]; }) }; },
  recorrencia: async () => ({ nome: "Recorrência", colunas: ["Criança", "Família", "Celular", "Situação", "Pago até", "Último pagamento", "Mensalidade", "Pagamentos", "Renova sozinho", "Transporte", "Quem indicou"], linhas: (await recorrencia()).linhas.map((l) => [l.crianca, l.familia, l.telefone, SIT[l.situacao]!, dataBr(l.ate), dataBr(l.pagoEm), reais(l.cents), l.pagamentos, l.sozinho ? "Sim" : "Não", l.transporte ?? "", l.indicou ?? ""]) }),
  pedidos: async (de, ate) => ({ nome: "Pedidos", colunas: ["Pedido", "Canal", "Situação", "Cliente", "Cidade", "UF", "Pulseiras", "Valor", "Pago em", "Rastreio", "Frete", "Origem"], linhas: (await db.select().from(ordersTable).orderBy(desc(ordersTable.createdAt))).filter((o) => dataBr(o.createdAt) >= de && dataBr(o.createdAt) <= ate).map((o) => [o.code, o.canal === "mercadolivre" ? "Mercado Livre" : "Site", o.status, o.customerName, o.city, o.state, noPacote(o), reais(o.totalCents), dataBr(o.paidAt), o.trackingCode ?? "", o.envio?.cents ? reais(o.envio.cents) : "", o.origem ?? ""]) }),
  motoristas: async () => { const v = await db.select().from(vansTable).where(eq(vansTable.isDemo, false)), k = await db.select({ van: childrenTable.vanId }).from(childrenTable), o = new Map((await db.select().from(orgsTable)).map((x) => [x.id, x.name])); return { nome: "Motoristas", colunas: ["Nome", "Celular", "Empresa", "Veículo", "Placa", "Cor", "Alunos", "Rosto conferido", "Veículo conferido", "Desde"], linhas: v.map((x) => [x.driverName, x.driverPhone ?? "", x.orgId ? o.get(x.orgId) ?? "" : "", [x.tipo, x.model].filter(Boolean).join(" "), x.plate ?? "", x.cor ?? "", k.filter((c) => c.van === x.id).length, x.verifiedAt ? "Sim" : "Não", x.veiculoVerificadoEm ? "Sim" : "Não", dataBr(x.createdAt)]) }; },
  escolas: async () => { const k = await db.select({ s: childrenTable.schoolId, v: childrenTable.vanId }).from(childrenTable), v = await db.select({ id: vansTable.id, o: vansTable.orgId }).from(vansTable); return { nome: "Escolas e empresas", colunas: ["Nome", "Tipo", "Responsável", "E-mail", "Celular", "Cidade", "Alunos", "Veículos", "Ativa", "Desde"], linhas: (await db.select().from(orgsTable).where(eq(orgsTable.isDemo, false))).map((o) => { const meus = new Set(v.filter((x) => x.o === o.id).map((x) => x.id)); return [o.name, o.kind === "escola" ? "Escola" : "Transporte", o.contactName, o.email, o.phone, o.city, k.filter((c) => (o.kind === "escola" ? c.s === o.id : c.v !== null && meus.has(c.v))).length, meus.size, o.active ? "Sim" : "Não", dataBr(o.createdAt)]; }) }; },
  pagamentos: async (de, ate) => ({ nome: "Pix enviados", colunas: ["Mês", "Para", "Código", "Valor", "Enviado em", "Transação"], linhas: (await db.select({ x: partnerPayoutsTable, p: partnersTable }).from(partnerPayoutsTable).innerJoin(partnersTable, eq(partnersTable.id, partnerPayoutsTable.partnerId)).orderBy(desc(partnerPayoutsTable.createdAt))).filter(({ x }) => dataBr(x.createdAt) >= de && dataBr(x.createdAt) <= ate).map(({ x, p }) => [x.month, x.pixPara ?? p.name, p.code, reais(x.cents), dataBr(x.createdAt), x.pixId ?? ""]) }),
  investimento: async (de, ate) => ({ nome: "Investimento", colunas: ["Data", "Tipo", "Canal", "Descrição", "Valor"], linhas: (await db.select().from(gastosTable).where(and(gte(gastosTable.date, de), lte(gastosTable.date, ate))).orderBy(desc(gastosTable.date))).map((g) => [g.date, g.categoria, g.canal ?? "", g.descricao, reais(g.cents)]) }),
  embarques: async (de, ate) => ({ nome: "Embarques e desembarques", colunas: ["Data", "Hora", "O que foi", "Criança", "Motorista", "Leitura"], linhas: (await db.select({ r: routinesTable, k: childrenTable.name, m: vansTable.driverName }).from(routinesTable).innerJoin(childrenTable, eq(childrenTable.id, routinesTable.childId)).leftJoin(vansTable, eq(vansTable.id, routinesTable.vanId)).where(and(eq(routinesTable.category, "transport"), gte(routinesTable.date, de), lte(routinesTable.date, ate))).orderBy(desc(routinesTable.date), desc(routinesTable.time)).limit(20_000)).map(({ r, k, m }) => [r.date, r.time, r.title, k, m ?? "", BAND_READS.includes(r.description ?? "") ? "Pulseira" : "Botão"]) }),
  ocorrencias: async (de, ate) => ({ nome: "Ocorrências", colunas: ["Data", "Tipo", "Motorista", "Criança", "Texto"], linhas: (await db.select({ l: vanLogTable, k: childrenTable.name }).from(vanLogTable).leftJoin(childrenTable, eq(childrenTable.id, vanLogTable.childId)).orderBy(desc(vanLogTable.createdAt)).limit(10_000)).filter(({ l }) => dataBr(l.createdAt) >= de && dataBr(l.createdAt) <= ate).map(({ l, k }) => [dataBr(l.createdAt), KINDS[l.kind as keyof typeof KINDS]?.label ?? l.kind, l.driverName, k ?? "", l.note]) }),
  contatos: async (de, ate) => ({ nome: "Pedidos de contato", colunas: ["Data", "Nome", "WhatsApp", "Perfil", "Empresa", "Veículos", "Origem"], linhas: (await db.select().from(leadsTable).orderBy(desc(leadsTable.createdAt))).filter((c) => dataBr(c.createdAt) >= de && dataBr(c.createdAt) <= ate).map((c) => [dataBr(c.createdAt), c.name, c.phone, c.profile, c.company ?? "", c.vehicles ?? "", c.source]) }),
};
router.get("/admin/relatorio/:qual", async (req, res): Promise<void> => {
  const faz = Object.hasOwn(LISTA, req.params.qual) ? LISTA[req.params.qual] : null, de = ehData(req.query.de) ? req.query.de : "2000-01-01", ate = ehData(req.query.ate) ? req.query.ate : brTime().date;
  if (!faz) { res.status(404).json({ error: "Relatório não encontrado." }); return; }
  res.json(await faz(de, ate));
});

/* ---------- O que espera por alguém ---------- */
router.get("/admin/pendencias", async (_req, res): Promise<void> => {
  const espera = async (t: typeof identitiesTable | typeof vehicleChecksTable | typeof payeesTable) => db.select({ em: t.sentAt }).from(t).where(eq(t.status, "analise"));
  const [a, b, c, orders, { linhas }, ultimos] = await Promise.all([espera(identitiesTable), espera(vehicleChecksTable), espera(payeesTable), db.select().from(ordersTable).where(inArray(ordersTable.status, ["paid", "production"])), recorrencia(), db.select({ em: leadsTable.createdAt }).from(leadsTable).where(gte(leadsTable.createdAt, new Date(Date.now() - 7 * DIA)))]);
  const fila = [...a, ...b, ...c, ...(await db.select({ em: vansTable.fotoNovaEm }).from(vansTable).where(isNotNull(vansTable.fotoNova))).map((x) => ({ em: x.em! }))].map((x) => x.em.getTime());
  res.json({ verificacoes: fila.length, atrasadas: fila.filter((t) => Date.now() - t > 2 * DIA).length, despachar: orders.filter((o) => noPacote(o) && o.envio?.estado !== "comprada").length, cobrar: linhas.filter((l) => l.situacao === "atrasado" || l.situacao === "vencido").length, contatos: ultimos.length, atender: (await conversas()).filter((c) => c.espera).length, exigeDesde: EXIGE_DESDE });
});

/* ---------- Documento do projeto ---------- */
type Doc = { texto: string; em: string | null };
const documento = async (): Promise<Doc> => { const v = await setting("documento"); return v ? (JSON.parse(v) as Doc) : { texto: "", em: null }; };
router.get("/admin/documento", async (_req, res): Promise<void> => { res.json(await documento()); });
router.put("/admin/documento", async (req, res): Promise<void> => {
  const texto = typeof req.body?.texto === "string" ? req.body.texto.replace(/\r\n/g, "\n") : "", atual = await documento();
  if (!texto.trim() || texto.length > 400_000) { res.status(400).json({ error: "O documento está vazio ou grande demais." }); return; }
  if ((req.body?.em ?? null) !== atual.em) { res.status(409).json({ error: "O documento mudou em outro aparelho. Abra de novo antes de salvar." }); return; }
  const novo = { texto, em: new Date().toISOString() };
  if (atual.texto && atual.texto !== texto) await saveSetting("documento:anterior", JSON.stringify(atual));
  await saveSetting("documento", JSON.stringify(novo)); res.json(novo);
});

export default router;
