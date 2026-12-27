import { Router, type IRouter, type Response } from "express";
import { and, desc, eq, isNotNull, ne } from "drizzle-orm";
import { childrenTable, db, identitiesTable, notificationsTable, usersTable, vansTable } from "@workspace/db";
import { ObjectStorageService } from "../lib/objectStorage";
import { sendPush, sendPushVan } from "../lib/push";
import { randomInt } from "node:crypto";
import { liberacao, liberaMotorista, oQueFalta, prazoDe } from "../lib/liberado";
import { salvaTrafego, trafego, trafegoChave, trafegoUso } from "../lib/trafego";
import { allowed } from "./achados";
import { familyOwnerId, ownerId, vanByCode } from "./elo";
import { getUser } from "../lib/auth";
import { clean } from "./loja";
import { issueUpload, sendPhoto, takeUpload } from "./ocorrencias";

/**
 * Verificação de identidade do motorista e do responsável: documento, rosto ao vivo e a conferência de uma pessoa do ELO no painel do
 * administrador. As fotos ficam fechadas, só o administrador abre, e são apagadas quando sai a decisão.
 */
const router: IRouter = Router();
const storage = new ObjectStorageService();
type Row = typeof identitiesTable.$inferSelect;
type Dono = { vanId: number } | { userId: number };
const DOCS = ["CNH", "RG", "CIN", "Passaporte"];
const onde = (d: Dono) => ("vanId" in d ? eq(identitiesTable.vanId, d.vanId) : eq(identitiesTable.userId, d.userId));
/** Os envios de foto são guardados por veículo; o responsável usa o número negativo para nunca cruzar com um deles. */
const chaveFoto = (d: Dono) => ("vanId" in d ? d.vanId : -d.userId);
const rascunho = async (d: Dono) => (await db.select().from(identitiesTable).where(onde(d)))[0] as Row | undefined;
const apaga = async (r: Row) => { for (const p of [r.front, r.back, r.selfie, ...(r.prova?.fotos ?? [])]) if (p) await storage.deleteObjectEntity(p).catch(() => undefined); };

/** Fotos de documento de uma conta que está sendo excluída. */
export async function apagaIdentidade(d: Dono) { const r = await rascunho(d); if (r) { await apaga(r); await db.delete(identitiesTable).where(eq(identitiesTable.id, r.id)); } }

const estado = (r: Row | undefined, verificadoEm: Date | null) => ({
  status: verificadoEm ? "aprovado" : r?.status === "aprovado" ? "nova" : r?.status ?? "nova",
  desde: verificadoEm, motivo: r?.status === "recusado" ? r.reason : null, enviadoEm: r?.sentAt ?? null, prazo: !verificadoEm && r?.status === "analise" ? prazoDe(r.sentAt) : null,
});

/**
 * Rosto ao vivo: o servidor sorteia a ordem dos movimentos e só aceita as fotos daquela ordem, uma vez, em até 10 minutos.
 * Uma foto de outra pessoa na frente da câmera não segue o sorteio. Quem confere vê cada movimento.
 */
const desafios = new Map<number, { passos: string[]; ate: number }>();
function sorteia(d: Dono) {
  const resto = ["esquerda", "direita", "perto"], passos = ["frente"];
  while (resto.length) passos.push(resto.splice(randomInt(resto.length), 1)[0]);
  for (const [k, v] of desafios) if (v.ate < Date.now()) desafios.delete(k);
  desafios.set(chaveFoto(d), { passos, ate: Date.now() + 10 * 60_000 });
  return { passos };
}

async function envia(d: Dono, body: Record<string, unknown>, res: Response) {
  const antes = await rascunho(d), k = chaveFoto(d);
  if (antes?.status === "analise") { res.status(409).json({ error: "Já recebemos seu pedido. Ele está em análise." }); return; }
  const fullName = clean(body.nome, 120), docKind = clean(body.documento, 20);
  if (fullName.split(/\s+/).length < 2) { res.status(400).json({ error: "Escreva o nome completo, igual ao do documento." }); return; }
  if (!DOCS.includes(docKind)) { res.status(400).json({ error: "Escolha o documento." }); return; }
  if (body.aceite !== true) { res.status(400).json({ error: "Marque que você autoriza a conferência." }); return; }
  const desafio = desafios.get(k), rosto = Array.isArray(body.rosto) ? (body.rosto as unknown[]) : [];
  if (!desafio || desafio.ate < Date.now() || rosto.length !== desafio.passos.length) { res.status(409).json({ error: "O tempo da verificação do rosto acabou. Faça só essa parte de novo.", refazer: "rosto" }); return; }
  const front = await takeUpload(body.frente, k), back = body.verso ? await takeUpload(body.verso, k) : null, vivas: (string | null)[] = [];
  for (const f of rosto) vivas.push(await takeUpload(f, k));
  const [selfie, ...fotos] = vivas;
  if (!front || vivas.some((v) => !v) || (body.verso && !back)) { for (const p of [front, back, ...vivas]) if (p) await storage.deleteObjectEntity(p).catch(() => undefined); res.status(400).json({ error: "Uma das fotos não chegou. Tire de novo." }); return; }
  const values = { ...("vanId" in d ? { vanId: d.vanId } : { userId: d.userId }), fullName, docKind, front, back, selfie, prova: { passos: desafio.passos.slice(1), fotos: fotos as string[], sozinho: body.sozinho === true }, status: "analise", reason: null, sentAt: new Date(), decidedAt: null };
  desafios.delete(k);
  if (antes) { await apaga(antes); await db.update(identitiesTable).set(values).where(eq(identitiesTable.id, antes.id)); } else await db.insert(identitiesTable).values(values);
  res.status(201).json(estado(await rascunho(d), null));
}

/* ---------- Motorista (só ele: o auxiliar não entra aqui, ver elo.ts) ---------- */
router.get("/driver/:code/identidade", async (req, res): Promise<void> => {
  const van = (await vanByCode(req.params.code))!; res.json({ ...estado(await rascunho({ vanId: van.id }), van.verifiedAt), nome: van.driverName });
});
router.post("/driver/:code/identidade/foto", async (req, res): Promise<void> => {
  const van = (await vanByCode(req.params.code))!;
  if (van.isDemo) { res.status(403).json({ error: "Na demonstração não dá para enviar documento." }); return; }
  if (!allowed(`identidade:v${van.id}`, 40, 60 * 60_000)) { res.status(429).json({ error: "Muitas fotos seguidas. Aguarde alguns minutos." }); return; }
  res.json(await issueUpload(req, van.id));
});
router.post("/driver/:code/identidade/desafio", async (req, res): Promise<void> => { res.json(sorteia({ vanId: (await vanByCode(req.params.code))!.id })); });
router.post("/driver/:code/identidade", async (req, res): Promise<void> => {
  const van = (await vanByCode(req.params.code))!;
  if (van.isDemo) { res.status(403).json({ error: "Na demonstração não dá para enviar documento." }); return; }
  if (van.verifiedAt) { res.status(409).json({ error: "Sua identidade já foi verificada." }); return; }
  await envia({ vanId: van.id }, req.body ?? {}, res);
});

/* ---------- Responsável ---------- */
router.get("/identidade", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return; const u = await getUser(userId);
  res.json({ ...estado(await rascunho({ userId }), u?.verifiedAt ?? null), nome: u?.name ?? "" });
});
router.post("/identidade/foto", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  if (!allowed(`identidade:u${userId}`, 40, 60 * 60_000)) { res.status(429).json({ error: "Muitas fotos seguidas. Aguarde alguns minutos." }); return; }
  res.json(await issueUpload(req, -userId));
});
router.post("/identidade/desafio", async (req, res): Promise<void> => { const userId = await ownerId(req, res); if (!userId) return; res.json(sorteia({ userId })); });
router.post("/identidade", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  if ((await getUser(userId))?.verifiedAt) { res.status(409).json({ error: "Sua identidade já foi verificada." }); return; }
  await envia({ userId }, req.body ?? {}, res);
});

/** O que falta para a família acompanhar ao vivo: identidade conferida e pulseira paga, criança por criança. */
router.get("/liberacao", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const rootId = await familyOwnerId(userId), kids = await db.select().from(childrenTable).where(eq(childrenTable.familyId, rootId)).orderBy(childrenTable.id), l = await liberacao(rootId, kids);
  res.json({ exige: l.exige, identidade: l.identidade, prazo: l.prazo, motivo: l.motivo, aCaminho: l.pulseirasACaminho, chegou: l.chegaram, criancas: kids.map((k) => ({ id: k.id, nome: k.preferredName || k.name, falta: oQueFalta(l, k.id), paga: l.paga.has(k.id), van: !!k.vanId })) });
});

/* ---------- Administrador (a chave é conferida em senha.ts, que vem antes) ---------- */
router.get("/admin/identidades", async (_req, res): Promise<void> => {
  const base = db.select({ i: identitiesTable, van: vansTable, user: usersTable }).from(identitiesTable).leftJoin(vansTable, eq(vansTable.id, identitiesTable.vanId)).leftJoin(usersTable, eq(usersTable.id, identitiesTable.userId));
  const [espera, feitas] = await Promise.all([base.where(eq(identitiesTable.status, "analise")).orderBy(identitiesTable.sentAt), db.select({ i: identitiesTable, van: vansTable, user: usersTable }).from(identitiesTable).leftJoin(vansTable, eq(vansTable.id, identitiesTable.vanId)).leftJoin(usersTable, eq(usersTable.id, identitiesTable.userId)).where(ne(identitiesTable.status, "analise")).orderBy(desc(identitiesTable.decidedAt)).limit(30)]);
  res.json({ items: [...espera, ...feitas].map(({ i, van, user }) => ({
    id: i.id, quem: i.vanId ? "motorista" : "responsavel", conta: van?.driverName ?? user?.name ?? "", contato: van?.driverPhone ?? user?.phone ?? "", veiculo: van ? [van.model, van.plate].filter(Boolean).join(" · ") : "",
    nome: i.fullName, documento: i.docKind, status: i.status, motivo: i.reason, enviadoEm: i.sentAt, decididoEm: i.decidedAt, verso: !!i.back, vivo: i.prova?.fotos.length ? { passos: i.prova.passos, sozinho: i.prova.sozinho } : null, perfil: !!(van?.driverPhotoUrl ?? user?.photoUrl)?.startsWith("/objects/"),
  })) });
});
router.get("/admin/identidades/:id/:qual", async (req, res): Promise<void> => {
  const [r] = await db.select().from(identitiesTable).where(eq(identitiesTable.id, Number(req.params.id) || 0));
  let path: string | null | undefined = req.params.qual === "frente" ? r?.front : req.params.qual === "verso" ? r?.back : req.params.qual === "selfie" ? r?.selfie : null;
  const vivo = /^vivo(\d)$/.exec(req.params.qual)?.[1]; if (vivo) path = r?.prova?.fotos[Number(vivo)];
  if (r && req.params.qual === "perfil") path = r.vanId ? (await db.select({ p: vansTable.driverPhotoUrl }).from(vansTable).where(eq(vansTable.id, r.vanId)))[0]?.p : (await getUser(r.userId!))?.photoUrl;
  await sendPhoto(res, path?.startsWith("/objects/") ? path : null);
});
router.post("/admin/identidades/:id", async (req, res): Promise<void> => {
  const ok = req.body?.ok === true, reason = clean(req.body?.motivo, 200);
  if (!ok && reason.length < 4) { res.status(400).json({ error: "Escreva o motivo, para a pessoa saber o que corrigir." }); return; }
  const [r] = await db.select().from(identitiesTable).where(and(eq(identitiesTable.id, Number(req.params.id) || 0), eq(identitiesTable.status, "analise")));
  if (!r) { res.status(404).json({ error: "Este pedido já foi decidido." }); return; }
  const agora = new Date();
  await db.update(identitiesTable).set({ status: ok ? "aprovado" : "recusado", reason: ok ? null : reason, front: null, back: null, selfie: null, prova: null, decidedAt: agora }).where(eq(identitiesTable.id, r.id));
  if (ok && r.vanId) await db.update(vansTable).set({ verifiedAt: agora }).where(eq(vansTable.id, r.vanId));
  if (ok && r.vanId) await liberaMotorista(r.vanId);
  if (ok && r.userId) await db.update(usersTable).set({ verifiedAt: agora }).where(eq(usersTable.id, r.userId));
  await apaga(r);
  if (r.vanId) {
    const [van] = await db.select().from(vansTable).where(eq(vansTable.id, r.vanId));
    sendPushVan(r.vanId, { title: ok ? (van.veiculoVerificadoEm ? "Conta verificada" : "Rosto e documento verificados") : "Refaça a verificação", body: ok ? (van.veiculoVerificadoEm ? "O selo já aparece para os pais." : "Agora falta verificar o seu veículo.") : reason, url: `/motorista/${van.code}/identidade`, tag: "identidade" }).catch(() => undefined);
  }
  if (r.userId) {
    const title = ok ? "Identidade verificada" : "Refaça a verificação", message = ok ? "O selo já aparece na sua conta e para o motorista." : reason;
    await db.insert(notificationsTable).values({ userId: r.userId, title, message, type: "access", link: "/configuracoes/identidade" });
    sendPush(r.userId, { title, body: message, url: "/configuracoes/identidade", tag: "identidade" }).catch(() => undefined);
  }
  res.json({ ok: true });
});

/* ---------- Foto trocada por um motorista já verificado ---------- */
router.get("/admin/fotos", async (_req, res): Promise<void> => {
  const l = await db.select().from(vansTable).where(isNotNull(vansTable.fotoNova)).orderBy(vansTable.fotoNovaEm);
  res.json({ items: l.map((v) => ({ id: v.id, nome: v.driverName, contato: v.driverPhone ?? "", veiculo: [v.model, v.plate].filter(Boolean).join(" · "), enviadoEm: v.fotoNovaEm, atual: !!v.driverPhotoUrl?.startsWith("/objects/") })) });
});
router.get("/admin/fotos/:id/:qual", async (req, res): Promise<void> => {
  const [v] = await db.select().from(vansTable).where(eq(vansTable.id, Number(req.params.id) || 0)), path = req.params.qual === "nova" ? v?.fotoNova : req.params.qual === "atual" ? v?.driverPhotoUrl : null;
  await sendPhoto(res, path?.startsWith("/objects/") ? path : null);
});
router.post("/admin/fotos/:id", async (req, res): Promise<void> => {
  const ok = req.body?.ok === true, motivo = clean(req.body?.motivo, 200);
  if (!ok && motivo.length < 4) { res.status(400).json({ error: "Escreva o motivo, para a pessoa saber o que corrigir." }); return; }
  const [v] = await db.select().from(vansTable).where(eq(vansTable.id, Number(req.params.id) || 0));
  if (!v?.fotoNova || String(v.fotoNovaEm?.toISOString()) !== String(req.body?.enviadoEm)) { res.status(409).json({ error: "Esta foto já foi decidida ou trocada. Atualize a página." }); return; }
  const sai = ok ? v.driverPhotoUrl : v.fotoNova;
  await db.update(vansTable).set({ fotoNova: null, fotoNovaEm: null, ...(ok ? { driverPhotoUrl: v.fotoNova } : {}) }).where(eq(vansTable.id, v.id));
  if (sai?.startsWith("/objects/")) await storage.deleteObjectEntity(sai).catch(() => undefined);
  sendPushVan(v.id, { title: ok ? "Sua foto nova já aparece" : "Troque a sua foto", body: ok ? "Os pais já veem no mapa e no crachá." : motivo, url: `/motorista/${v.code}/conta`, tag: "foto" }).catch(() => undefined);
  res.json({ ok: true });
});

/* ---------- Trânsito ao vivo: a chave do serviço de mapas ---------- */
const situacao = async () => ({ ligado: !!(await trafegoChave()), ...(await trafegoUso()) });
router.get("/admin/trafego", async (_req, res): Promise<void> => { res.json(await situacao()); });
router.put("/admin/trafego", async (req, res): Promise<void> => {
  if (req.body?.clear === true) { await salvaTrafego(null); res.json(await situacao()); return; }
  const chave = String(req.body?.chave ?? "").trim();
  if (!/^[A-Za-z0-9_-]{16,120}$/.test(chave)) { res.status(400).json({ error: "Cole a chave inteira, sem espaços." }); return; }
  // Teste em um trecho público de avenida, antes de salvar.
  try { await trafego("teste", [[-12.98104, -38.46431], [-12.97873, -38.45508], [-12.98033, -38.44512]], chave); }
  catch (e) { res.status(400).json({ error: /^40[13]$/.test((e as Error).message) ? "O serviço recusou esta chave. Confira se copiou inteira." : "O serviço de trânsito não respondeu. Tente de novo em um minuto." }); return; }
  await salvaTrafego(chave); res.json(await situacao());
});

export default router;
