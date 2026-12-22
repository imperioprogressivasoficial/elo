import { Router, type IRouter } from "express";
import { and, eq, gte, inArray, notLike } from "drizzle-orm";
import { childrenTable, db, gatesTable, orgsTable, partnersTable, routinesTable, settingsTable, usersTable, vanHelpersTable, vansTable } from "@workspace/db";
import { covers, paidOrders, planState, type Cover } from "../lib/plano";
import { BAND_READS, brTime, DEMO_DOMAIN } from "./elo";
import { statement } from "./parceiros";

/** Análise do administrador: só conta o que está no banco, sem previsão. A chave é conferida em admin.ts (/admin). */
const router: IRouter = Router();
const DAY = 86_400_000;
const PERIODS: Record<string, { days: number; step: "dia" | "semana" | "mes" }> = { "30": { days: 30, step: "dia" }, "90": { days: 91, step: "semana" }, "365": { days: 365, step: "mes" } };
/** Datas de calendário tratadas em UTC para o dia nunca escorregar com o fuso. */
const plusDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);

router.get("/admin/analise", async (req, res): Promise<void> => {
  const { days, step } = PERIODS[String(req.query.dias)] ?? PERIODS["30"];
  const today = brTime().date;
  const starts: string[] = [];
  if (step === "mes") { const [y, m] = today.split("-").map(Number); for (let i = 11; i >= 0; i--) starts.push(new Date(Date.UTC(y, m - 1 - i, 1)).toISOString().slice(0, 10)); }
  else { const size = step === "dia" ? 1 : 7, n = Math.round(days / size); for (let i = n - 1; i >= 0; i--) starts.push(plusDays(today, -(i + 1) * size + 1)); }
  const from = starts[0], span = Math.round((Date.parse(today) - Date.parse(from)) / DAY) + 1, before = plusDays(from, -span);
  const slot = (date: string) => { let i = starts.length - 1; while (i >= 0 && starts[i] > date) i--; return i; };

  const users = await db.select({ id: usersTable.id, root: usersTable.familyOwnerId, createdAt: usersTable.createdAt }).from(usersTable).where(notLike(usersTable.email, `%${DEMO_DOMAIN}`));
  const real = new Set(users.map((u) => u.id)), families = users.filter((u) => !u.root);
  const kids = (await db.select().from(childrenTable)).filter((k) => real.has(k.familyId));
  const vans = await db.select().from(vansTable).where(eq(vansTable.isDemo, false));
  const orgs = await db.select().from(orgsTable).where(eq(orgsTable.isDemo, false));
  const helpers = vans.length ? await db.select({ id: vanHelpersTable.id }).from(vanHelpersTable).where(inArray(vanHelpersTable.vanId, vans.map((v) => v.id))) : [];
  const gates = await db.select({ id: gatesTable.id }).from(gatesTable);
  const reads = kids.length ? await db.select({ childId: routinesTable.childId, date: routinesTable.date, time: routinesTable.time, how: routinesTable.description }).from(routinesTable)
    .where(and(inArray(routinesTable.childId, kids.map((k) => k.id)), eq(routinesTable.category, "transport"), gte(routinesTable.date, before))) : [];
  const partners = await db.select().from(partnersTable);
  const byBand = new Map<string, Cover[]>();
  for (const c of covers(await paidOrders())) byBand.set(c.bandCode, [...(byBand.get(c.bandCode) ?? []), c]);
  const paying = new Set(kids.filter((k) => k.bandCode && ["ativo", "vencendo"].includes(planState(byBand.get(k.bandCode) ?? []).state)).map((k) => k.id));

  const planOf = (k: (typeof kids)[number]) => (paying.has(k.id) ? planState(byBand.get(k.bandCode!)!).plan : null);

  const series = starts.map((date) => ({ date, familias: 0, criancas: 0, motoristas: 0, leituras: 0 }));
  const total = { familias: [0, 0], criancas: [0, 0], motoristas: [0, 0], leituras: [0, 0] };
  const add = (key: keyof typeof total, date: string) => { if (date >= from && date <= today) { series[slot(date)][key]++; total[key][0]++; } else if (date >= before && date < from) total[key][1]++; };
  for (const f of families) add("familias", brTime(f.createdAt).date);
  for (const k of kids) add("criancas", brTime(k.createdAt).date);
  for (const v of vans) add("motoristas", brTime(v.createdAt).date);
  for (const r of reads) add("leituras", r.date);

  const inPeriod = reads.filter((r) => r.date >= from), week = plusDays(today, -6);
  const hours = Array.from({ length: 24 }, (_, hour) => ({ hour, leituras: inPeriod.filter((r) => Number(r.time.slice(0, 2)) === hour).length }));
  const recent = new Set(reads.filter((r) => r.date >= week).map((r) => r.childId));
  const has = (test: (k: (typeof kids)[number]) => boolean) => new Set(kids.filter(test).map((k) => k.familyId)).size;
  const owner = new Map(users.map((u) => [u.id, u.root ?? u.id]));

  const commission = { motorista: 0, escola: 0, pai: 0 };
  const brought = new Map<number, number>();
  for (const p of partners) {
    const s = await statement(p);
    if (p.kind in commission) commission[p.kind as keyof typeof commission] += s.thisMonth.runningCents;
    if (p.vanId) brought.set(p.vanId, s.families);
  }
  const orgName = new Map(orgs.map((o) => [o.id, o.name]));
  res.json({
    step, from, to: today,
    series, total,
    people: { familias: families.length, responsaveis: users.length, criancas: kids.length, pagantes: paying.size, motoristas: vans.length, auxiliares: helpers.length, escolas: orgs.filter((o) => o.kind === "escola").length, empresas: orgs.filter((o) => o.kind === "empresa").length, portarias: gates.length },
    funnel: [
      { label: "Criou a conta", n: families.length },
      { label: "Cadastrou a criança", n: new Set(kids.map((k) => owner.get(k.familyId))).size },
      { label: "Conectou ao motorista", n: has((k) => !!k.vanId) },
      { label: "Pagou o plano", n: has((k) => paying.has(k.id)) },
      { label: "Usou nos últimos 7 dias", n: has((k) => recent.has(k.id)) },
    ],
    hours,
    how: { pulseira: inPeriod.filter((r) => BAND_READS.includes(r.how)).length, manual: inPeriod.filter((r) => !BAND_READS.includes(r.how)).length },
    drivers: vans.map((v) => { const mine = kids.filter((k) => k.vanId === v.id), ids = new Set(mine.map((k) => k.id)); return { id: v.id, name: v.driverName, org: v.orgId ? orgName.get(v.orgId) ?? null : null, children: mine.length, paying: mine.filter((k) => paying.has(k.id)).length, brought: brought.get(v.id) ?? 0, days: new Set(inPeriod.filter((r) => ids.has(r.childId)).map((r) => r.date)).size }; }).sort((a, b) => b.children - a.children || a.name.localeCompare(b.name)).slice(0, 50),
    schools: orgs.filter((o) => o.kind === "escola").map((o) => { const mine = kids.filter((k) => k.schoolId === o.id); return { id: o.id, name: o.name, children: mine.length, paying: mine.filter((k) => paying.has(k.id)).length, drivers: new Set(mine.map((k) => k.vanId).filter(Boolean)).size }; }).sort((a, b) => b.children - a.children).slice(0, 50),
    plans: { anual: kids.filter((k) => planOf(k) === "anual").length, mensal: kids.filter((k) => planOf(k) === "mensal").length, sem: kids.filter((k) => !planOf(k)).length },
    commission,
  });
});

/** Números do simulador de cenários. O servidor só guarda; a conta é feita na tela. */
router.get("/admin/cenario", async (_req, res): Promise<void> => {
  const [row] = await db.select().from(settingsTable).where(eq(settingsTable.key, "cenario"));
  try { res.json(row ? JSON.parse(row.value) : {}); } catch { res.json({}); }
});
router.put("/admin/cenario", async (req, res): Promise<void> => {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries((req.body ?? {}) as Record<string, unknown>).slice(0, 40)) if (/^[a-zA-Z0-9]{1,30}$/.test(k) && typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 1e9) out[k] = Math.round(v);
  const value = JSON.stringify(out);
  await db.insert(settingsTable).values({ key: "cenario", value }).onConflictDoUpdate({ target: settingsTable.key, set: { value } });
  res.json(out);
});

export default router;
