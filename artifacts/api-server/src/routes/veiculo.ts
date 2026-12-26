import { Router, type IRouter } from "express";
import { and, desc, eq, ne } from "drizzle-orm";
import { db, vansTable, vehicleChecksTable } from "@workspace/db";
import { apagaFotos, veiculoMudou } from "../lib/conta";
import { sendPushVan } from "../lib/push";
import { liberaMotorista, prazoDe } from "../lib/liberado";
import { CORES, veiculoDe } from "../lib/veiculo";
import { brTime, vanByCode } from "./elo";
import { clean } from "./loja";
import { sendPhoto, takeUpload } from "./ocorrencias";

/**
 * Cadastro do veículo pelo motorista: dados, foto com a placa, documento (CRLV) e, se a cidade exige, a autorização de
 * transporte escolar. Uma pessoa do ELO confere no painel do administrador. As fotos dos papéis são apagadas depois da decisão.
 * O envio das fotos usa a mesma rota da identidade (POST /driver/:code/identidade/foto).
 */
const router: IRouter = Router();
type Row = typeof vehicleChecksTable.$inferSelect;
const PLACA = /^[A-Z]{3}\d[A-Z0-9]\d{2}$/;
const pedido = async (vanId: number) => (await db.select().from(vehicleChecksTable).where(eq(vehicleChecksTable.vanId, vanId)))[0] as Row | undefined;

async function estado(code: string) {
  const van = (await vanByCode(code))!, r = await pedido(van.id), espera = r?.status === "analise";
  const d = r && (espera || r.status === "recusado") ? r : van;
  return {
    status: van.veiculoVerificadoEm ? "aprovado" : r && r.status !== "aprovado" ? r.status : "nova", desde: van.veiculoVerificadoEm, motivo: r?.status === "recusado" ? r.reason : null, empresa: !!van.orgId, prazo: espera ? prazoDe(r!.sentAt) : null,
    dados: { tipo: d.tipo, plate: d.plate ?? "", model: d.model ?? "", cor: d.cor ?? "", ano: d.ano, lugares: d.lugares }, foto: van.veiculoFoto && van.badgeCode ? `/api/cracha/${van.badgeCode}/veiculo?v=${van.veiculoFoto.slice(-8)}` : null,
  };
}

router.get("/driver/:code/veiculo", async (req, res): Promise<void> => { res.json(await estado(req.params.code)); });
router.post("/driver/:code/veiculo", async (req, res): Promise<void> => {
  const van = (await vanByCode(req.params.code))!, b = req.body ?? {};
  if (van.isDemo) { res.status(403).json({ error: "Na demonstração não dá para enviar documento." }); return; }
  const antes = await pedido(van.id);
  if (antes?.status === "analise") { res.status(409).json({ error: "Já recebemos seu veículo. Ele está em análise." }); return; }
  // Veículo de empresa: tipo, placa e modelo são os que ela cadastrou no painel.
  const tipo = van.orgId ? van.tipo : veiculoDe(b.tipo), plate = (van.orgId ? van.plate ?? "" : clean(b.plate, 12)).toUpperCase().replace(/[^A-Z0-9]/g, ""), model = van.orgId ? van.model ?? "" : clean(b.model, 60);
  const cor = clean(b.cor, 24), ano = Number(b.ano), lugares = Number(b.lugares), esteAno = Number(brTime().date.slice(0, 4));
  const erro = !tipo ? "Escolha se é van, carro ou ônibus." : model.length < 2 ? (van.orgId ? "A empresa ainda não cadastrou o modelo deste veículo." : "Escreva a marca e o modelo.") : !PLACA.test(plate) ? (van.orgId ? "A placa cadastrada pela empresa está incompleta. Peça para ela corrigir no painel." : "Confira a placa. Ela tem 3 letras e 4 números, ou o padrão Mercosul.")
    : !Number.isInteger(ano) || ano < 1980 || ano > esteAno + 1 ? "Confira o ano do veículo." : !CORES.includes(cor) ? "Escolha a cor." : !Number.isInteger(lugares) || lugares < 2 || lugares > 90 ? "Diga quantos lugares o veículo tem." : b.aceite !== true ? "Marque que os dados são verdadeiros." : "";
  if (erro) { res.status(400).json({ error: erro }); return; }
  const foto = await takeUpload(b.foto, van.id), documento = await takeUpload(b.documento, van.id), autorizacao = b.autorizacao ? await takeUpload(b.autorizacao, van.id) : null;
  if (!foto || !documento || (b.autorizacao && !autorizacao)) { await apagaFotos([foto, documento, autorizacao]); res.status(400).json({ error: "Uma das fotos não chegou. Tire de novo." }); return; }
  const dados = { tipo: tipo!, plate, model, cor, ano, lugares }, values = { vanId: van.id, ...dados, foto, documento, autorizacao, status: "analise", reason: null, sentAt: new Date(), decidedAt: null };
  // O veículo novo já vale no app; o selo volta quando a conferência terminar.
  await db.update(vansTable).set({ ...dados, ...(van.plate?.replace(/[^A-Z0-9]/g, "") === plate ? await veiculoMudou(van, { tipo: tipo!, model }) : await veiculoMudou(van, dados)) }).where(eq(vansTable.id, van.id));
  if (antes) await apagaFotos([antes.foto === van.veiculoFoto ? null : antes.foto, antes.documento, antes.autorizacao]);
  await db.insert(vehicleChecksTable).values(values).onConflictDoUpdate({ target: vehicleChecksTable.vanId, set: values });
  res.status(201).json(await estado(req.params.code));
});

/* ---------- Administrador (a chave é conferida em senha.ts, que vem antes) ---------- */
router.get("/admin/veiculos", async (_req, res): Promise<void> => {
  const lista = (espera: boolean) => db.select({ r: vehicleChecksTable, van: vansTable }).from(vehicleChecksTable).innerJoin(vansTable, eq(vansTable.id, vehicleChecksTable.vanId)).where((espera ? eq : ne)(vehicleChecksTable.status, "analise")).orderBy(espera ? vehicleChecksTable.sentAt : desc(vehicleChecksTable.decidedAt)).limit(espera ? 200 : 30);
  const [espera, feitas] = await Promise.all([lista(true), lista(false)]);
  res.json({ items: [...espera, ...feitas].map(({ r, van }) => ({ id: r.id, motorista: van.driverName, contato: van.driverPhone ?? "", tipo: r.tipo, placa: r.plate, modelo: r.model, cor: r.cor, ano: r.ano, lugares: r.lugares, autorizacao: !!r.autorizacao, status: r.status, motivo: r.reason, enviadoEm: r.sentAt, decididoEm: r.decidedAt })) });
});
router.get("/admin/veiculos/:id/:qual", async (req, res): Promise<void> => {
  const [r] = await db.select().from(vehicleChecksTable).where(eq(vehicleChecksTable.id, Number(req.params.id) || 0)), q = req.params.qual;
  await sendPhoto(res, (q === "foto" ? r?.foto : q === "documento" ? r?.documento : q === "autorizacao" ? r?.autorizacao : null) ?? null);
});
router.post("/admin/veiculos/:id", async (req, res): Promise<void> => {
  const ok = req.body?.ok === true, reason = clean(req.body?.motivo, 200);
  if (!ok && reason.length < 4) { res.status(400).json({ error: "Escreva o motivo, para a pessoa saber o que corrigir." }); return; }
  const agora = new Date();
  // Um só decide: o segundo toque não acha mais o pedido na fila.
  const [r] = await db.update(vehicleChecksTable).set({ status: ok ? "aprovado" : "recusado", reason: ok ? null : reason, decidedAt: agora }).where(and(eq(vehicleChecksTable.id, Number(req.params.id) || 0), eq(vehicleChecksTable.status, "analise"))).returning();
  if (!r) { res.status(404).json({ error: "Este pedido já foi decidido." }); return; }
  await db.update(vehicleChecksTable).set({ foto: null, documento: null, autorizacao: null }).where(eq(vehicleChecksTable.id, r.id));
  const [van] = await db.select().from(vansTable).where(eq(vansTable.id, r.vanId));
  await apagaFotos([r.documento, r.autorizacao, ok ? null : r.foto, ok && van.veiculoFoto !== r.foto ? van.veiculoFoto : null]);
  if (ok) await db.update(vansTable).set({ veiculoVerificadoEm: agora, veiculoFoto: r.foto, tipo: r.tipo, plate: r.plate, model: r.model, cor: r.cor, ano: r.ano, lugares: r.lugares }).where(eq(vansTable.id, r.vanId));
  if (ok) await liberaMotorista(r.vanId);
  sendPushVan(r.vanId, { title: ok ? (van.verifiedAt ? "Conta verificada" : "Veículo verificado") : "Refaça o cadastro do veículo", body: ok ? (van.verifiedAt ? "O selo já aparece para os pais." : "Agora falta verificar o seu rosto.") : reason, url: `/motorista/${van.code}/identidade`, tag: "identidade" }).catch(() => undefined);
  res.json({ ok: true });
});

export default router;
