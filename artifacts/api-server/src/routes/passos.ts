import { Router, type IRouter } from "express";
import { and, asc, eq, inArray, isNull, notLike, or } from "drizzle-orm";
import { childrenTable, db, identitiesTable, partnersTable, routinesTable, usersTable, vansTable, vehicleChecksTable } from "@workspace/db";
import { covers, paidOrders } from "../lib/plano";
import { listaTrajetos } from "../lib/trajetos";
import { brTime, DEMO_DOMAIN, driverAccess, vanByCode } from "./elo";

/** Primeiros passos: o que falta para o motorista rodar o primeiro dia, e onde cada um para no caminho (admin). */
const router: IRouter = Router();
const dias = (n: number) => n * 86_400_000;

router.get("/driver/:code/passos", async (req, res): Promise<void> => {
  const van = await vanByCode(req.params.code);
  if (!van || van.isDemo || (await driverAccess(req, van))?.role !== "driver") { res.status(404).json({ error: "Transporte não encontrado" }); return; }
  const [[rosto], [veiculo], [parceiro], kids, trajetos, [leitura]] = await Promise.all([
    db.select({ status: identitiesTable.status }).from(identitiesTable).where(eq(identitiesTable.vanId, van.id)),
    db.select({ status: vehicleChecksTable.status }).from(vehicleChecksTable).where(eq(vehicleChecksTable.vanId, van.id)),
    db.select({ id: partnersTable.id }).from(partnersTable).where(eq(partnersTable.vanId, van.id)).limit(1),
    db.select({ id: childrenTable.id }).from(childrenTable).where(eq(childrenTable.vanId, van.id)),
    listaTrajetos([van.id]),
    db.select({ em: routinesTable.createdAt }).from(routinesTable).where(and(eq(routinesTable.vanId, van.id), eq(routinesTable.category, "transport"))).orderBy(asc(routinesTable.createdAt)).limit(1),
  ]);
  const estado = (ok: Date | null, s?: string) => (ok ? "ok" : s === "analise" ? "analise" : s === "recusado" ? "refazer" : "falta");
  const passos = [
    { id: "conta", estado: (() => { const a = estado(van.verifiedAt, rosto?.status), b = estado(van.veiculoVerificadoEm, veiculo?.status); return a === "refazer" || b === "refazer" ? "refazer" : a === "falta" || b === "falta" ? "falta" : a === "analise" || b === "analise" ? "analise" : "ok"; })() },
    // Quem trabalha para uma empresa não recebe pelo app dele.
    ...(van.orgId ? [] : [{ id: "ganhos", estado: parceiro ? "ok" : "falta" }]),
    { id: "convite", estado: kids.length ? "ok" : "falta" },
    ...(kids.length > 1 || trajetos.length ? [{ id: "trajeto", estado: trajetos.length ? "ok" : "falta" }] : []),
    { id: "viagem", estado: leitura ? "ok" : "falta" },
  ];
  // Some quando termina, ou uma semana depois do primeiro embarque: aí ele já sabe usar.
  const fim = passos.every((p) => p.estado === "ok" || p.estado === "analise") || (!!leitura && Date.now() - leitura.em.getTime() > dias(7));
  res.json({ passos, fim });
});

/** Funil: de quem criou a conta no período, quantos chegaram a cada passo. Só o que está no banco. */
router.get("/admin/funil", async (req, res): Promise<void> => {
  const n = [30, 90, 365].includes(Number(req.query.dias)) ? Number(req.query.dias) : 30, desde = Date.now() - dias(n);
  const familias = (await db.select({ id: usersTable.id, em: usersTable.createdAt }).from(usersTable).where(and(isNull(usersTable.familyOwnerId), eq(usersTable.role, "family"), notLike(usersTable.email, `%${DEMO_DOMAIN}`), notLike(usersTable.email, "%@teste.%")))).filter((f) => f.em.getTime() >= desde);
  const vans = (await db.select().from(vansTable).where(eq(vansTable.isDemo, false))).filter((v) => v.createdAt.getTime() >= desde && !v.loginEmail?.includes("@teste."));
  // A criança pode ter sido cadastrada por outra pessoa da mesma família.
  const membros = await db.select({ id: usersTable.id, dono: usersTable.familyOwnerId }).from(usersTable), dono = new Map(membros.map((u) => [u.id, u.dono ?? u.id])), fam = new Set(familias.map((f) => f.id));
  const ids = membros.filter((u) => fam.has(dono.get(u.id)!)).map((u) => u.id), vanIds = vans.map((v) => v.id);
  const kids = ids.length || vanIds.length ? await db.select().from(childrenTable).where(or(...(ids.length ? [inArray(childrenTable.familyId, ids)] : []), ...(vanIds.length ? [inArray(childrenTable.vanId, vanIds)] : []))) : [];
  const leituras = kids.length || vanIds.length ? await db.select({ childId: routinesTable.childId, vanId: routinesTable.vanId, em: routinesTable.createdAt }).from(routinesTable).where(and(eq(routinesTable.category, "transport"), or(...(kids.length ? [inArray(routinesTable.childId, kids.map((k) => k.id))] : []), ...(vanIds.length ? [inArray(routinesTable.vanId, vanIds)] : [])))) : [];
  const pagas = new Set(covers(await paidOrders()).map((c) => c.bandCode));
  const [rostos, carros, ganhos] = vanIds.length ? await Promise.all([
    db.select({ v: identitiesTable.vanId }).from(identitiesTable).where(inArray(identitiesTable.vanId, vanIds)),
    db.select({ v: vehicleChecksTable.vanId }).from(vehicleChecksTable).where(inArray(vehicleChecksTable.vanId, vanIds)),
    db.select({ v: partnersTable.vanId }).from(partnersTable).where(inArray(partnersTable.vanId, vanIds)),
  ]) : [[], [], []];
  const tem = (l: { v: number | null }[], id: number) => l.some((x) => x.v === id);
  // Voltou: usou de novo sete dias ou mais depois da primeira vez.
  const voltou = (l: { em: Date }[]) => { if (!l.length) return false; const t = l.map((x) => x.em.getTime()), a = Math.min(...t); return t.some((x) => x - a >= dias(7)); };
  const deKid = (f: number) => kids.filter((k) => dono.get(k.familyId) === f), usoF = (f: number) => { const s = new Set(deKid(f).map((k) => k.id)); return leituras.filter((l) => s.has(l.childId)); }, usoV = (v: number) => leituras.filter((l) => l.vanId === v);
  // Cada passo conta sozinho: quem conectou sem pôr endereço aparece em um e não no outro.
  const f = (nome: string, cond: (id: number) => boolean) => ({ nome, n: familias.filter((x) => cond(x.id)).length });
  const m = (nome: string, cond: (v: (typeof vans)[number]) => boolean) => ({ nome, n: vans.filter(cond).length });
  res.json({ dias: n, em: brTime().date,
    familias: [f("Criou a conta", () => true), f("Cadastrou a criança", (id) => deKid(id).length > 0), f("Colocou casa e escola", (id) => deKid(id).some((k) => k.homeLat != null && k.schoolLat != null)), f("Conectou o transporte", (id) => deKid(id).some((k) => k.vanId)), f("Pagou o plano", (id) => deKid(id).some((k) => k.bandCode && pagas.has(k.bandCode))), f("Primeiro embarque", (id) => usoF(id).length > 0), f("Voltou na semana seguinte", (id) => voltou(usoF(id)))],
    motoristas: [m("Criou o acesso", () => true), m("Enviou rosto e veículo", (v) => (!!v.verifiedAt || tem(rostos, v.id)) && (!!v.veiculoVerificadoEm || tem(carros, v.id))), m("Ligou os ganhos", (v) => tem(ganhos, v.id)), m("Primeira família conectada", (v) => kids.some((k) => k.vanId === v.id)), m("Primeiro embarque", (v) => usoV(v.id).length > 0), m("Voltou na semana seguinte", (v) => voltou(usoV(v.id)))] });
});

export default router;
