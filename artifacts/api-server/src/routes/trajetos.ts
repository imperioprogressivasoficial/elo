import { falaVeiculo } from "../lib/veiculo";
import { Router, type IRouter, type Request, type Response } from "express";
import { and, eq, gte } from "drizzle-orm";
import { childrenTable, db, routinesTable, trajetosTable, vansTable } from "@workspace/db";
import { orgScope, sessionOrg } from "../lib/painel";
import { escolaDe, leTrajeto, listaTrajetos, mostra, tiraDosTrajetos, trajetoDeAgora, type VanViva } from "../lib/trajetos";
import { aBordoAgora, addNotification, brTime, esqueceAvisos, lastBandEvents, vanByCode, withSchool } from "./elo";

/** Montar e escolher trajetos: o motorista no app dele e a empresa no painel, para qualquer veículo da frota. */
const router: IRouter = Router();
const turma = async (vanId: number) => withSchool(await db.select().from(childrenTable).where(eq(childrenTable.vanId, vanId)).orderBy(childrenTable.name));

async function salva(req: Request, res: Response, vanId: number, id?: number) {
  const { error, values } = leTrajeto(req.body ?? {}, await turma(vanId)); if (error || !values) { res.status(400).json({ error }); return; }
  if (id === undefined) {
    if ((await listaTrajetos([vanId])).length >= 20) { res.status(409).json({ error: "São muitos trajetos. Apague um antes." }); return; }
    const [t] = await db.insert(trajetosTable).values({ ...values, vanId }).returning(); res.status(201).json({ id: t.id }); return;
  }
  const [t] = await db.update(trajetosTable).set(values).where(and(eq(trajetosTable.id, id), eq(trajetosTable.vanId, vanId))).returning();
  if (!t) { res.status(404).json({ error: "Este trajeto não existe mais." }); return; } res.json({ id: t.id });
}
async function apaga(res: Response, vanId: number, id: number) { await db.delete(trajetosTable).where(and(eq(trajetosTable.id, id), eq(trajetosTable.vanId, vanId))); res.json({ ok: true }); }

/* ---------- Motorista ---------- */
router.post("/driver/:code/trajetos", async (req, res): Promise<void> => { await salva(req, res, (await vanByCode(req.params.code))!.id); });
router.put("/driver/:code/trajetos/:id", async (req, res): Promise<void> => { await salva(req, res, (await vanByCode(req.params.code))!.id, Number(req.params.id) || 0); });
router.delete("/driver/:code/trajetos/:id", async (req, res): Promise<void> => { await apaga(res, (await vanByCode(req.params.code))!.id, Number(req.params.id) || 0); });
/** Qual trajeto vai rodar. Com criança a bordo não troca: a rota dela mudaria no meio do caminho. */
router.post("/driver/:code/trajeto", async (req, res): Promise<void> => {
  const van = (await vanByCode(req.params.code))! as VanViva, lista = await listaTrajetos([van.id]), novo = lista.find((t) => t.id === Number(req.body?.id));
  if (!novo) { res.status(404).json({ error: "Este trajeto não existe mais." }); return; }
  const antes = lista.find((t) => t.id === van.trajetoId), { date } = brTime();
  if (van.trajeto?.id !== novo.id) {
    const kids = await db.select().from(childrenTable).where(eq(childrenTable.vanId, van.id)), last = await lastBandEvents(kids.map((k) => k.id)), bordo = kids.filter((k) => aBordoAgora(last.get(k.id)));
    if (bordo.length) { res.status(409).json({ error: `${bordo.map((k) => k.preferredName || k.name).slice(0, 2).join(" e ")} ainda ${bordo.length === 1 ? "está" : "estão"} ${falaVeiculo(van).no}. Encerre este trajeto primeiro.` }); return; }
    // Trocou no meio do dia com a van rodando: o anterior acabou.
    const vivo = !!van.locationAt && Date.now() - van.locationAt.getTime() < 10 * 60_000;
    if (vivo && antes && van.trajeto?.id === antes.id) {
      // Ninguém lido desde que abriu: ele tocou no trajeto errado. O certo continua marcado para a hora dele.
      const [lida] = van.sentidoAt ? await db.select({ id: routinesTable.id }).from(routinesTable).where(and(eq(routinesTable.vanId, van.id), eq(routinesTable.category, "transport"), gte(routinesTable.createdAt, van.sentidoAt))).limit(1) : [];
      if (lida) await db.update(trajetosTable).set({ feitoEm: date }).where(eq(trajetosTable.id, antes.id)); else await esqueceAvisos(van.id, antes);
    }
  }
  if (novo.feitoEm === date) await db.update(trajetosTable).set({ feitoEm: null }).where(eq(trajetosTable.id, novo.id));
  // Tocar de novo no mesmo não recomeça: quem já desceu continua fora da rota.
  const segue = van.trajetoId === novo.id && van.trajeto?.id === novo.id && van.trajetoDesde?.getTime() === van.sentidoAt?.getTime();
  if (!segue) await db.update(vansTable).set({ trajetoId: novo.id, sentido: novo.sentido, sentidoAt: new Date() }).where(eq(vansTable.id, van.id));
  res.json({ ok: true, sentido: novo.sentido });
});

/* ---------- Empresa: a frota inteira ---------- */
async function daEmpresa(req: Request, res: Response) {
  const org = await sessionOrg(req, res); if (!org) return null;
  if (org.kind !== "empresa") { res.status(403).json({ error: "Só a empresa de transporte monta trajetos." }); return null; }
  if (org.isDemo && req.method !== "GET") { res.status(403).json({ error: "Na demonstração os dados não mudam." }); return null; }
  return { org, ...(await orgScope(org)) };
}
router.get("/painel/trajetos", async (req, res): Promise<void> => {
  const e = await daEmpresa(req, res); if (!e) return;
  const kids = await withSchool(e.kids), lista = await listaTrajetos(e.vans.map((v) => v.id)), saida = mostra(lista, kids);
  res.json({
    dia: brTime().date, trajetos: saida.filter((t) => t.kids.length),
    vans: e.vans.map((v) => { const meus = lista.filter((t) => t.vanId === v.id), a = trajetoDeAgora(v, meus); return { id: v.id, agora: a?.dia === brTime().date ? a.t.id : null, rodando: !!v.locationAt && Date.now() - v.locationAt.getTime() < 10 * 60_000 }; }),
    kids: kids.map((k) => ({ id: k.id, vanId: k.vanId, name: k.preferredName || k.name, escola: { key: escolaDe(k), label: k.schoolLabel || "Escola não informada" } })),
  });
});
const veiculo = (e: { vans: { id: number }[] }, raw: unknown, res: Response) => { const v = e.vans.find((x) => x.id === Number(raw)); if (!v) res.status(404).json({ error: "Veículo não encontrado" }); return v; };
router.post("/painel/vans/:van/trajetos", async (req, res): Promise<void> => { const e = await daEmpresa(req, res), v = e && veiculo(e, req.params.van, res); if (v) await salva(req, res, v.id); });
router.put("/painel/vans/:van/trajetos/:id", async (req, res): Promise<void> => { const e = await daEmpresa(req, res), v = e && veiculo(e, req.params.van, res); if (v) await salva(req, res, v.id, Number(req.params.id) || 0); });
router.delete("/painel/vans/:van/trajetos/:id", async (req, res): Promise<void> => { const e = await daEmpresa(req, res), v = e && veiculo(e, req.params.van, res); if (v) await apaga(res, v.id, Number(req.params.id) || 0); });

/** O aluno passa para outro veículo da mesma empresa. A família é avisada de quem vai levar. */
router.post("/painel/criancas/:id/van", async (req, res): Promise<void> => {
  const e = await daEmpresa(req, res); if (!e) return;
  const kid = e.kids.find((k) => k.id === Number(req.params.id)), van = veiculo(e, req.body?.vanId, res); if (!van) return;
  if (!kid) { res.status(404).json({ error: "Aluno não encontrado" }); return; }
  if (kid.vanId === van.id) { res.json({ ok: true }); return; }
  if (aBordoAgora((await lastBandEvents([kid.id])).get(kid.id))) { res.status(409).json({ error: "O aluno está a bordo agora. Troque depois que ele descer." }); return; }
  const antes = kid.vanId!, nome = kid.preferredName || kid.name, novo = e.vans.find((v) => v.id === van.id)!;
  await db.update(childrenTable).set({ vanId: van.id }).where(eq(childrenTable.id, kid.id)); await tiraDosTrajetos(antes, kid.id);
  await addNotification(kid.familyId, `${nome} mudou de transporte`, `${[`Agora quem leva é ${novo.driverName}`, novo.plate && `placa ${novo.plate}`].filter(Boolean).join(", ")}. A empresa é a mesma: ${e.org.name}.`, "access", `mudou-van:${kid.id}:${van.id}:${Date.now()}`);
  res.json({ ok: true });
});

export default router;
