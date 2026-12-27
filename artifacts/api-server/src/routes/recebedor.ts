import { Router, type IRouter, type Request, type Response } from "express";
import { and, desc, eq, inArray, ne } from "drizzle-orm";
import { db, identitiesTable, orgsTable, partnersTable, payeesTable, vansTable } from "@workspace/db";
import { cnpjOk, consultaCep, consultaCnpj, cpfOk, docBonito, docMascara, limpaDoc, limpaPix, mesmoNome, pixMascara } from "../lib/documento";
import { sessionOrg } from "../lib/painel";
import { sendPushVan } from "../lib/push";
import { allowed } from "../lib/limite";
import { vanByCode } from "./elo";
import { clean } from "./loja";

/**
 * Conta para receber: quem é (CPF ou CNPJ), onde fica e a chave Pix. Só faz falta antes do primeiro Pix; até lá o app funciona
 * inteiro sem ela. Uma pessoa do ELO confere no painel do administrador.
 */
const router: IRouter = Router();
type Row = typeof payeesTable.$inferSelect;
type Dono = { vanId: number } | { orgId: number };
const onde = (d: Dono) => ("vanId" in d ? eq(payeesTable.vanId, d.vanId) : eq(payeesTable.orgId, d.orgId));
const conta = async (d: Dono) => (await db.select().from(payeesTable).where(onde(d)))[0] as Row | undefined;

/** O que o dono vê: tudo mascarado, menos o endereço, que ele mesmo escreveu. */
const mostra = (r: Row | undefined) => (r ? {
  status: r.status as "analise" | "aprovado" | "recusado", motivo: r.status === "recusado" ? r.reason : null, enviadoEm: r.sentAt, decididoEm: r.decidedAt,
  tipo: r.tipo, doc: docMascara(r.doc), nome: r.nome, fantasia: r.fantasia, pixTipo: r.pixTipo, pix: pixMascara(r.pixKey),
  endereco: { cep: r.cep, rua: r.rua, numero: r.numero, complemento: r.complemento, bairro: r.bairro, cidade: r.cidade, uf: r.uf },
} : { status: "nova" as const });

/** Quem recebe pelos ganhos deste parceiro: a empresa ou a escola pela conta dela, o motorista pela dele. */
export async function contaDoParceiro(p: typeof partnersTable.$inferSelect): Promise<{ precisa: boolean; conta: Row | null }> {
  if (p.kind === "pai") return { precisa: false, conta: null };
  if (p.vanId) {
    const [van] = await db.select({ orgId: vansTable.orgId }).from(vansTable).where(eq(vansTable.id, p.vanId));
    return { precisa: true, conta: (await conta(van?.orgId ? { orgId: van.orgId } : { vanId: p.vanId })) ?? null };
  }
  const [org] = await db.select({ id: orgsTable.id }).from(orgsTable).where(eq(orgsTable.partnerId, p.id));
  return org ? { precisa: true, conta: (await conta({ orgId: org.id })) ?? null } : { precisa: false, conta: null };
}

async function envia(d: Dono, body: Record<string, unknown>, res: Response) {
  const antes = await conta(d), tipo = body.tipo === "pj" ? "pj" as const : body.tipo === "pf" ? "pf" as const : null;
  const erro = (error: string, campo?: string) => { res.status(400).json({ error, campo }); };
  if (!tipo) return erro("Escolha se você recebe como pessoa ou como empresa.");
  // Quem só troca a chave não digita o documento de novo: ele aparece mascarado e volta vazio.
  const doc = !body.doc && antes?.tipo === tipo ? antes.doc : limpaDoc(body.doc);
  if (tipo === "pf" ? !cpfOk(doc) : !cnpjOk(doc)) return erro(tipo === "pf" ? "Confira o CPF. Os números não batem." : "Confira o CNPJ. Os números não batem.", "doc");
  const nome = clean(body.nome, 160);
  if (nome.split(/\s+/).length < 2 && tipo === "pf") return erro("Escreva o nome completo, igual ao do banco.", "nome");
  if (nome.length < 3) return erro("Escreva o nome da empresa.", "nome");
  const e = (body.endereco ?? {}) as Record<string, unknown>;
  const end = { cep: String(e.cep ?? "").replace(/\D/g, ""), rua: clean(e.rua, 120), numero: clean(e.numero, 20), complemento: clean(e.complemento, 60), bairro: clean(e.bairro, 80), cidade: clean(e.cidade, 80), uf: clean(e.uf, 2).toUpperCase() };
  if (end.cep.length !== 8) return erro("Digite o CEP completo.", "cep");
  if (!end.rua || !end.numero || !end.bairro || !end.cidade || !/^[A-Z]{2}$/.test(end.uf)) return erro("Complete o endereço. Sem número? Escreva S/N.", "rua");
  const pix = !body.pix && body.pixTipo !== "doc" && antes?.pixTipo === body.pixTipo ? { tipo: antes!.pixTipo, chave: antes!.pixKey } : limpaPix(body.pixTipo, body.pix, doc);
  if (!pix) return erro(body.pixTipo === "celular" ? "Confira o celular, com DDD." : body.pixTipo === "email" ? "Confira o e-mail da chave." : body.pixTipo === "aleatoria" ? "Cole a chave aleatória inteira." : "Escolha a chave Pix.", "pix");
  if (body.aceite !== true) return erro("Confirme que a conta está no nome de quem recebe.");
  let receita: Row["receita"] = null;
  if (tipo === "pj") {
    try {
      const r = await consultaCnpj(doc);
      if (!r) return erro("Este CNPJ não aparece no cadastro da Receita.", "doc");
      if (r.situacao !== "ATIVA") return erro(`Este CNPJ está com a situação ${r.situacao.toLowerCase()} na Receita. Para receber, ele precisa estar ativo.`, "doc");
      receita = { situacao: r.situacao, nome: r.nome, socios: r.socios };
    } catch { /* sem resposta: segue, e quem confere vê que faltou a consulta */ }
  }
  // Só o endereço mudou e já estava aprovado: não precisa conferir de novo.
  const igual = antes?.status === "aprovado" && antes.doc === doc && antes.tipo === tipo && antes.pixKey === pix.chave && antes.nome === nome;
  const values = { ...("vanId" in d ? { vanId: d.vanId } : { orgId: d.orgId }), tipo, doc, nome, fantasia: clean(body.fantasia, 120) || null, ...end, pixTipo: pix.tipo, pixKey: pix.chave, receita: receita ?? (igual ? antes!.receita : null), ...(igual ? {} : { status: "analise", reason: null, sentAt: new Date(), decidedAt: null }) };
  if (antes) await db.update(payeesTable).set(values).where(eq(payeesTable.id, antes.id)); else await db.insert(payeesTable).values(values).onConflictDoNothing();
  await gravaPix(d, pix.chave);
  res.status(201).json(mostra(await conta(d)));
}
/** A chave também fica no código de ganhos: é ela que aparece na hora do acerto. */
async function gravaPix(d: Dono, pixKey: string) {
  if ("vanId" in d) { await db.update(partnersTable).set({ pixKey }).where(eq(partnersTable.vanId, d.vanId)); return; }
  const [org] = await db.update(orgsTable).set({ pixKey }).where(eq(orgsTable.id, d.orgId)).returning();
  if (org?.partnerId) await db.update(partnersTable).set({ pixKey }).where(eq(partnersTable.id, org.partnerId));
  const vans = await db.select({ id: vansTable.id }).from(vansTable).where(eq(vansTable.orgId, d.orgId));
  if (vans.length) await db.update(partnersTable).set({ pixKey }).where(inArray(partnersTable.vanId, vans.map((v) => v.id)));
}
async function busca(req: Request, res: Response, quem: string) {
  if (!allowed(`consulta:${quem}`, 30, 60 * 60_000)) { res.status(429).json({ error: "Muitas consultas seguidas. Aguarde alguns minutos." }); return; }
  try {
    if (req.query.cnpj !== undefined) {
      const c = limpaDoc(req.query.cnpj); if (!cnpjOk(c)) { res.status(400).json({ error: "Confira o CNPJ. Os números não batem." }); return; }
      const e = await consultaCnpj(c); if (!e) { res.status(404).json({ error: "Este CNPJ não aparece no cadastro da Receita." }); return; }
      res.json({ nome: e.nome, fantasia: e.fantasia, situacao: e.situacao, ativa: e.situacao === "ATIVA", endereco: e.endereco }); return;
    }
    const cep = String(req.query.cep ?? "").replace(/\D/g, ""); if (cep.length !== 8) { res.status(400).json({ error: "Digite o CEP completo." }); return; }
    const e = await consultaCep(cep); if (!e) { res.status(404).json({ error: "Não achei esse CEP. Confira os números." }); return; }
    res.json(e);
  } catch { res.status(503).json({ error: "A consulta não respondeu. Preencha você mesmo." }); }
}

/* ---------- Motorista ---------- */
const doMotorista = async (req: Request, res: Response) => {
  const van = (await vanByCode(String(req.params.code)))!;
  if (van.orgId) { res.status(403).json({ error: "Quem recebe pelos ganhos deste veículo é a empresa." }); return null; }
  if (van.isDemo && req.method !== "GET") { res.status(403).json({ error: "Na demonstração os dados não mudam." }); return null; }
  return van;
};
router.get("/driver/:code/conta-receber", async (req, res): Promise<void> => { const van = await doMotorista(req, res); if (van) res.json({ ...mostra(await conta({ vanId: van.id })), sugestao: van.driverName }); });
router.put("/driver/:code/conta-receber", async (req, res): Promise<void> => { const van = await doMotorista(req, res); if (van) await envia({ vanId: van.id }, req.body ?? {}, res); });
router.get("/driver/:code/consulta", async (req, res): Promise<void> => { const van = await doMotorista(req, res); if (van) await busca(req, res, `v${van.id}`); });

/* ---------- Escola e empresa ---------- */
router.get("/painel/conta-receber", async (req, res): Promise<void> => { const org = await sessionOrg(req, res); if (org) res.json({ ...mostra(await conta({ orgId: org.id })), sugestao: org.name }); });
router.put("/painel/conta-receber", async (req, res): Promise<void> => {
  const org = await sessionOrg(req, res); if (!org) return;
  if (org.isDemo) { res.status(403).json({ error: "Na demonstração os dados não mudam." }); return; }
  await envia({ orgId: org.id }, req.body ?? {}, res);
});
router.get("/painel/consulta", async (req, res): Promise<void> => { const org = await sessionOrg(req, res); if (org) await busca(req, res, `o${org.id}`); });

/* ---------- Administrador (a chave é conferida em senha.ts, que vem antes) ---------- */
router.get("/admin/contas-receber", async (_req, res): Promise<void> => {
  const lista = (espera: boolean) => db.select({ r: payeesTable, van: vansTable, org: orgsTable, doc: identitiesTable.fullName, docOk: identitiesTable.status }).from(payeesTable).leftJoin(vansTable, eq(vansTable.id, payeesTable.vanId)).leftJoin(orgsTable, eq(orgsTable.id, payeesTable.orgId)).leftJoin(identitiesTable, eq(identitiesTable.vanId, payeesTable.vanId))
    .where((espera ? eq : ne)(payeesTable.status, "analise")).orderBy(espera ? payeesTable.sentAt : desc(payeesTable.decidedAt)).limit(espera ? 200 : 30);
  const [espera, feitas] = await Promise.all([lista(true), lista(false)]);
  res.json({ items: [...espera, ...feitas].map(({ r, van, org, doc, docOk }) => {
    const gente = org ? org.contactName : doc && docOk === "aprovado" ? doc : van?.driverName ?? "";
    const bate = r.tipo === "pf" ? mesmoNome(r.nome, gente) : !!r.receita?.socios.some((s) => mesmoNome(s, gente));
    return { id: r.id, quem: org ? (org.kind === "escola" ? "Escola" : "Empresa") : "Motorista", conta: org?.name ?? van?.driverName ?? "", contato: org?.phone ?? van?.driverPhone ?? "", pessoa: gente, conferida: !!van?.verifiedAt,
      tipo: r.tipo, doc: docBonito(r.doc), nome: r.nome, fantasia: r.fantasia, endereco: [`${r.rua}, ${r.numero}`, r.complemento, r.bairro, `${r.cidade}/${r.uf}`, `CEP ${r.cep}`].filter(Boolean).join(", "), pixTipo: r.pixTipo, pix: r.pixTipo === "doc" ? docBonito(r.pixKey) : r.pixKey,
      receita: r.receita, bate, status: r.status, motivo: r.reason, enviadoEm: r.sentAt, decididoEm: r.decidedAt };
  }) });
});
router.post("/admin/contas-receber/:id", async (req, res): Promise<void> => {
  const ok = req.body?.ok === true, reason = clean(req.body?.motivo, 200);
  if (!ok && reason.length < 4) { res.status(400).json({ error: "Escreva o motivo, para a pessoa saber o que corrigir." }); return; }
  // Vale para o que estava na tela: se a pessoa mandou outra chave nesse meio tempo, o envio mudou e precisa abrir de novo.
  const visto = req.body?.enviadoEm ? new Date(String(req.body.enviadoEm)) : null;
  const [atual] = await db.select().from(payeesTable).where(eq(payeesTable.id, Number(req.params.id) || 0));
  if (!atual || atual.status !== "analise") { res.status(404).json({ error: "Este pedido já foi decidido." }); return; }
  if (visto && visto.getTime() !== atual.sentAt.getTime()) { res.status(409).json({ error: "A pessoa mandou outros dados agora. Atualize a página e confira de novo." }); return; }
  const [r] = await db.update(payeesTable).set({ status: ok ? "aprovado" : "recusado", reason: ok ? null : reason, decidedAt: new Date() }).where(and(eq(payeesTable.id, atual.id), eq(payeesTable.status, "analise"), eq(payeesTable.sentAt, atual.sentAt))).returning();
  if (!r) { res.status(409).json({ error: "Este pedido mudou agora. Atualize a página." }); return; }
  if (r.vanId) {
    const [van] = await db.select({ code: vansTable.code }).from(vansTable).where(eq(vansTable.id, r.vanId));
    sendPushVan(r.vanId, { title: ok ? "Conta para receber aprovada" : "Corrija a sua conta para receber", body: ok ? "Seus próximos ganhos já podem ir para o seu Pix." : reason, url: `/motorista/${van!.code}/receber`, tag: "receber" }).catch(() => undefined);
  }
  res.json({ ok: true });
});

export default router;
