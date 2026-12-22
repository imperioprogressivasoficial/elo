import { Router, type IRouter } from "express";
import { and, eq, gte, inArray } from "drizzle-orm";
import { absencesTable, childrenTable, db, orgsTable, partnersTable, routinesTable, vanArrivalsTable, vanLogTable, vansTable } from "@workspace/db";
import { orgScope, sessionOrg } from "../lib/painel";
import { period } from "../lib/periodo";
import { BAND_READS, brTime, vanByCode } from "./elo";
import { clean } from "./loja";
import { KINDS } from "./ocorrencias";

/** Resumo do motorista, da escola e da empresa. Cada um só vê as crianças e os veículos dele; nada de previsão. */
const router: IRouter = Router();
type Kid = typeof childrenTable.$inferSelect;
type Van = typeof vansTable.$inferSelect;
const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const clock = (n: number) => `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(Math.round(n) % 60).padStart(2, "0")}`;

async function performance(kids: Kid[], vans: Van[], dias: unknown, schoolId?: number) {
  const { step, starts, from, to, before, slot } = period(dias, brTime().date);
  const ids = kids.map((k) => k.id), kidIds = ids.length ? ids : [0], vanIds = vans.length ? vans.map((v) => v.id) : [0], since = new Date(`${before}T00:00:00-03:00`);
  const [reads, absences, logs, arrivals] = await Promise.all([
    db.select({ childId: routinesTable.childId, date: routinesTable.date, title: routinesTable.title, how: routinesTable.description }).from(routinesTable).where(and(inArray(routinesTable.childId, kidIds), eq(routinesTable.category, "transport"), gte(routinesTable.date, before))),
    db.select({ childId: absencesTable.childId, date: absencesTable.date }).from(absencesTable).where(and(inArray(absencesTable.childId, kidIds), gte(absencesTable.date, before))),
    db.select({ vanId: vanLogTable.vanId, childId: vanLogTable.childId, kind: vanLogTable.kind, createdAt: vanLogTable.createdAt }).from(vanLogTable).where(and(inArray(vanLogTable.vanId, vanIds), gte(vanLogTable.createdAt, since))),
    db.select().from(vanArrivalsTable).where(and(inArray(vanArrivalsTable.vanId, vanIds), gte(vanArrivalsTable.date, from), eq(vanArrivalsTable.period, "manha"), ...(schoolId ? [eq(vanArrivalsTable.schoolId, schoolId)] : []))),
  ]);
  const mine = new Set(ids), vanOf = new Map(kids.map((k) => [k.id, k.vanId]));
  // A escola só conta ocorrência de aluno dela ou do veículo inteiro.
  const issues = logs.filter((l) => l.childId === null || mine.has(l.childId)).map((l) => ({ ...l, date: brTime(l.createdAt).date }));

  const series = starts.map((date) => ({ date, embarques: 0, faltas: 0 }));
  const total = { embarques: [0, 0], faltas: [0, 0], ocorrencias: [0, 0], dias: [0, 0] };
  const put = (key: "embarques" | "faltas", date: string) => { if (date >= from && date <= to) { series[slot(date)][key]++; total[key][0]++; } else if (date >= before && date < from) total[key][1]++; };
  const boards = reads.filter((r) => r.title.startsWith("Embarcou"));
  for (const r of boards) put("embarques", r.date);
  for (const a of absences) put("faltas", a.date);
  for (const l of issues) if (l.date >= from) total.ocorrencias[0]++; else if (l.date >= before) total.ocorrencias[1]++;
  const now = reads.filter((r) => r.date >= from && r.date <= to);
  total.dias = [new Set(now.map((r) => r.date)).size, new Set(reads.filter((r) => r.date < from).map((r) => r.date)).size];

  const mean = (list: { arrivedAt: Date }[]) => (list.length ? clock(list.reduce((n, a) => n + minutes(brTime(a.arrivedAt).time), 0) / list.length) : null);
  const absent = absences.filter((a) => a.date >= from && a.date <= to);
  const missed = kids.map((k) => ({ name: k.preferredName || k.name, days: absent.filter((a) => a.childId === k.id).length })).filter((x) => x.days).sort((a, b) => b.days - a.days).slice(0, 6);
  const byKind = new Map<string, number>();
  for (const l of issues.filter((x) => x.date >= from)) byKind.set(l.kind, (byKind.get(l.kind) ?? 0) + 1);
  return {
    step, from, to, series, total,
    how: { pulseira: now.filter((r) => BAND_READS.includes(r.how)).length, manual: now.filter((r) => !BAND_READS.includes(r.how)).length },
    arrival: { mean: mean(arrivals), days: new Set(arrivals.map((a) => a.date)).size },
    missed,
    issues: [...byKind].map(([kind, n]) => ({ label: KINDS[kind as keyof typeof KINDS]?.label ?? "Outro", n })).sort((a, b) => b.n - a.n),
    vans: vans.map((v) => {
      const kidsOf = kids.filter((k) => k.vanId === v.id), own = now.filter((r) => vanOf.get(r.childId) === v.id);
      return { id: v.id, name: v.driverName, plate: v.plate, children: kidsOf.length, days: new Set(own.map((r) => r.date)).size, boards: own.filter((r) => r.title.startsWith("Embarcou")).length, issues: issues.filter((l) => l.vanId === v.id && l.date >= from).length, arrival: mean(arrivals.filter((a) => a.vanId === v.id)) };
    }).sort((a, b) => b.boards - a.boards || b.children - a.children),
    children: { total: kids.length, withVan: kids.filter((k) => k.vanId).length, withBand: kids.filter((k) => k.bandCode).length },
  };
}

router.get("/painel/analise", async (req, res): Promise<void> => {
  const org = await sessionOrg(req, res); if (!org) return;
  const { kids, vans } = await orgScope(org);
  res.json(await performance(kids, vans, req.query.dias, org.kind === "escola" ? org.id : undefined));
});

/* O auxiliar não chega aqui: o acesso dele para em elo.ts (HELPER_PATHS). */
router.get("/driver/:code/analise", async (req, res): Promise<void> => {
  const van = (await vanByCode(req.params.code))!;
  const kids = await db.select().from(childrenTable).where(eq(childrenTable.vanId, van.id));
  res.json(await performance(kids, [van], req.query.dias));
});

/** Quem recebe os ganhos desta van: o próprio motorista ou a empresa dona do veículo. */
router.get("/driver/:code/recebimento", async (req, res): Promise<void> => {
  const van = (await vanByCode(req.params.code))!;
  const [p] = await db.select({ pixKey: partnersTable.pixKey }).from(partnersTable).where(eq(partnersTable.vanId, van.id));
  const [org] = van.orgId ? await db.select({ name: orgsTable.name }).from(orgsTable).where(eq(orgsTable.id, van.orgId)) : [];
  res.json({ company: org?.name ?? null, pixKey: org ? null : p?.pixKey ?? null });
});
router.put("/driver/:code/recebimento", async (req, res): Promise<void> => {
  const van = (await vanByCode(req.params.code))!;
  if (van.orgId) { res.status(403).json({ error: "A chave Pix deste veículo é da empresa." }); return; }
  const pixKey = clean(req.body?.pixKey, 120);
  if (pixKey.length < 5) { res.status(400).json({ error: "Informe a chave Pix para receber." }); return; }
  const [p] = await db.update(partnersTable).set({ pixKey }).where(eq(partnersTable.vanId, van.id)).returning({ pixKey: partnersTable.pixKey });
  if (!p) { res.status(404).json({ error: "Gere o seu código primeiro." }); return; }
  res.json({ company: null, pixKey: p.pixKey });
});

export default router;
