import { falaVeiculo } from "../lib/veiculo";
import { Router, type IRouter } from "express";
import { and, desc, eq, gt, inArray, isNull, or } from "drizzle-orm";
import { childDocumentsTable, childrenTable, db, routinesTable, tripMarksTable, tripRequestsTable, usersTable, vanLogTable, vansTable } from "@workspace/db";
import { getUser } from "../lib/auth";
import { allowed } from "./achados";
import { addNotification, brTime, contaVerificada, driverPhotoUrl, familyOwnerId, meters, ownedChild, ownerId, vanByCode, withSchool, type DriverAccess } from "./elo";
import { clean, isAdmin } from "./loja";
import { ELOGIOS, notaDoMotorista, notaPublica, PROBLEMAS } from "../lib/nota";
import { KINDS } from "./ocorrencias";

/**
 * Uma viagem é o embarque e o desembarque que veio depois, no mesmo dia;
 * o número dela é o da primeira leitura. Só a família da criança vê.
 */
const router: IRouter = Router();
const nameOf = (kid: { name: string; preferredName: string | null }) => kid.preferredName || kid.name;
const first = (name: string) => name.trim().split(/\s+/)[0];

async function trip(id: number, userId: number) {
  const [a] = Number.isInteger(id) ? await db.select().from(routinesTable).where(and(eq(routinesTable.id, id), eq(routinesTable.category, "transport"))) : [];
  const kid = a && await ownedChild(a.childId, userId);
  if (!a || !kid) return null;
  const day = a.title.startsWith("Embarcou") ? (await db.select().from(routinesTable).where(and(eq(routinesTable.childId, a.childId), eq(routinesTable.date, a.date), eq(routinesTable.category, "transport"))))
    .filter((r) => r.id !== a.id && /^(Embarcou|Desembarcou)/.test(r.title)).sort((x, y) => x.time.localeCompare(y.time) || x.id - y.id).find((r) => r.time > a.time || (r.time === a.time && r.id > a.id)) : undefined;
  return { kid, start: a, end: day?.title.startsWith("Desembarcou") ? day : undefined };
}

type Kid = typeof childrenTable.$inferSelect;
type Read = { id: number; childId: number; date: string; time: string; title: string; lat: number | null; lng: number | null };
/**
 * Ida ou volta de cada viagem, pelo número da primeira leitura. Vale primeiro o lugar da leitura (subiu em casa = ida);
 * sem ele, a ordem do dia (a primeira de duas é a ida, também para quem estuda à tarde); por último, o horário.
 */
function directions(kids: Kid[], rows: Read[]) {
  const out: Record<number, "ida" | "volta"> = {}, byDay = new Map<string, Read[][]>(), kidOf = new Map(kids.map((k) => [k.id, k]));
  for (const r of rows.filter((x) => /^(Embarcou|Desembarcou)/.test(x.title)).sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time) || a.id - b.id)) {
    const key = `${r.childId} ${r.date}`, day = byDay.get(key) ?? [], last = day.at(-1);
    if (!day.length) byDay.set(key, day);
    if (r.title.startsWith("Desembarcou") && last?.length === 1 && last[0].title.startsWith("Embarcou")) last.push(r); else day.push([r]);
  }
  for (const day of byDay.values()) day.forEach((reads, i) => {
    const kid = kidOf.get(reads[0].childId);
    const byPlace = reads.map((r) => {
      if (r.lat == null || r.lng == null || kid?.homeLat == null || kid.homeLng == null || kid.schoolLat == null || kid.schoolLng == null) return null;
      const home = meters([r.lat, r.lng], [kid.homeLat, kid.homeLng]), school = meters([r.lat, r.lng], [kid.schoolLat, kid.schoolLng]);
      if (Math.min(home, school) > 800 || Math.abs(home - school) < 200) return null;
      return (home < school) === r.title.startsWith("Embarcou") ? "ida" as const : "volta" as const;
    }).find(Boolean);
    out[reads[0].id] = byPlace ?? (day.length === 2 ? (i ? "volta" : "ida") : reads[0].time < "12:00" ? "ida" : "volta");
  });
  return out;
}
const readCols = { id: routinesTable.id, childId: routinesTable.childId, date: routinesTable.date, time: routinesTable.time, title: routinesTable.title, lat: routinesTable.lat, lng: routinesTable.lng, vanId: routinesTable.vanId };

/** Viagens que a pessoa ocultou, as notas que deu e o sentido de cada uma, para a lista. */
router.get("/viagens", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const rows = await db.select({ id: tripMarksTable.routineId, stars: tripMarksTable.stars, hidden: tripMarksTable.hidden }).from(tripMarksTable).where(eq(tripMarksTable.userId, userId));
  const kids = await withSchool(await db.select().from(childrenTable).where(eq(childrenTable.familyId, await familyOwnerId(userId))));
  const reads = kids.length ? await db.select(readCols).from(routinesTable).where(and(inArray(routinesTable.childId, kids.map((k) => k.id)), eq(routinesTable.category, "transport"))) : [];
  // O desenho da lista segue o veículo de cada viagem; leitura antiga, sem veículo guardado, usa o de hoje.
  const daVez = new Map(kids.map((k) => [k.id, k.vanId])), usados = [...new Set([...reads.map((r) => r.vanId), ...daVez.values()].filter((id): id is number => id != null))];
  const tipos = new Map(usados.length ? (await db.select({ id: vansTable.id, tipo: vansTable.tipo }).from(vansTable).where(inArray(vansTable.id, usados))).filter((v) => v.tipo !== "van").map((v) => [v.id, v.tipo]) : []);
  const veiculos = Object.fromEntries(reads.flatMap((r) => { const t = tipos.get((r.vanId ?? daVez.get(r.childId)) ?? 0); return t ? [[r.id, t]] : []; }));
  res.json({ veiculos, sentidos: directions(kids, reads), ocultas: rows.filter((r) => r.hidden).map((r) => r.id), notas: Object.fromEntries(rows.filter((r) => r.stars).map((r) => [r.id, r.stars])) });
});

router.get("/viagens/:id", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const t = await trip(Number(req.params.id), userId);
  if (!t) { res.status(404).json({ error: "Viagem não encontrada" }); return; }
  const { kid, start, end } = t, vanId = start.vanId ?? end?.vanId ?? null;
  const [van] = vanId ?? kid.vanId ? await db.select().from(vansTable).where(eq(vansTable.id, (vanId ?? kid.vanId)!)) : [];
  // Leituras antigas não guardavam o veículo: só mostra o motorista se quem leu foi ele.
  const same = van && (vanId !== null || start.byName === van.driverName || end?.byName === van.driverName) ? van : undefined;
  const from = new Date(start.createdAt.getTime() - 60 * 60_000), to = new Date((end ?? start).createdAt.getTime() + (end ? 60 : 180) * 60_000);
  const [[mark], logs, asks, docs, [placed]] = await Promise.all([
    db.select().from(tripMarksTable).where(and(eq(tripMarksTable.routineId, start.id), eq(tripMarksTable.userId, userId))),
    same ? db.select().from(vanLogTable).where(and(eq(vanLogTable.vanId, same.id), or(eq(vanLogTable.childId, kid.id), isNull(vanLogTable.childId)), gt(vanLogTable.createdAt, from))).orderBy(vanLogTable.createdAt).limit(40) : Promise.resolve([] as (typeof vanLogTable.$inferSelect)[]),
    db.select().from(tripRequestsTable).where(and(eq(tripRequestsTable.routineId, start.id), eq(tripRequestsTable.childId, kid.id))).orderBy(desc(tripRequestsTable.id)),
    db.select({ id: childDocumentsTable.id }).from(childDocumentsTable).where(and(eq(childDocumentsTable.childId, kid.id), eq(childDocumentsTable.forTransport, true))),
    withSchool([kid]),
  ]);
  const day = await db.select(readCols).from(routinesTable).where(and(eq(routinesTable.childId, kid.id), eq(routinesTable.date, start.date), eq(routinesTable.category, "transport")));
  const place = (lat: number | null, lng: number | null, label: string | null, fallback: string) => (lat == null || lng == null ? null : { lat, lng, label: label || fallback });
  const read = (r: typeof start) => ({ id: r.id, title: r.title, time: r.time, how: r.description === "Registrado pelo motorista" ? "botao" : "pulseira", byName: r.byName, lat: r.lat, lng: r.lng });
  res.json({
    id: start.id, childId: kid.id, date: start.date, sentido: directions([placed], day)[start.id] ?? (start.time < "12:00" ? "ida" : "volta"), leituras: [read(start), ...(end ? [read(end)] : [])], path: end?.path ?? null,
    van: same ? { driverName: same.driverName, driverPhotoUrl: driverPhotoUrl(same), model: same.model, plate: same.plate, tipo: same.tipo, verified: contaVerificada(same), nota: await notaPublica(same.id) } : null,
    casa: place(placed.homeLat, placed.homeLng, placed.homeLabel, "Casa"), escola: place(placed.schoolLat, placed.schoolLng, placed.schoolLabel, "Escola"),
    estrelas: mark?.stars ?? null, motivos: mark?.motivos ?? [], oculta: mark?.hidden ?? false,
    ocorrencias: logs.filter((l) => l.createdAt <= to).map((l) => ({ id: l.id, label: KINDS[l.kind as keyof typeof KINDS]?.label ?? "Ocorrência", note: l.note, time: brTime(l.createdAt).time })),
    pedidos: asks.filter((p) => p.kind === "objeto" || p.userId === userId).map((p) => ({ id: p.id, kind: p.kind, note: p.note, status: p.status, answeredBy: p.answeredBy })),
    motoristaVe: { conectada: !!kid.vanId, casa: kid.homeLat != null, ficha: kid.fichaTransport, alergias: !!kid.allergies, observacoes: !!kid.notes, telefone: !!kid.fichaPhone, documentos: docs.length },
  });
});

router.put("/viagens/:id", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const t = await trip(Number(req.params.id), userId);
  if (!t) { res.status(404).json({ error: "Viagem não encontrada" }); return; }
  const stars = Number(req.body?.estrelas), set: { stars?: number; hidden?: boolean; motivos?: string[] } = {};
  if (req.body?.estrelas !== undefined) { if (!Number.isInteger(stars) || stars < 1 || stars > 5) { res.status(400).json({ error: "Escolha de 1 a 5 estrelas" }); return; } set.stars = stars; const pode: readonly string[] = stars > 3 ? ELOGIOS : PROBLEMAS; set.motivos = Array.isArray(req.body?.motivos) ? [...new Set((req.body.motivos as unknown[]).filter((m): m is string => typeof m === "string" && pode.includes(m)))] : []; }
  if (typeof req.body?.oculta === "boolean") set.hidden = req.body.oculta;
  const vanId = t.start.vanId ?? t.end?.vanId ?? null;
  const [row] = await db.insert(tripMarksTable).values({ routineId: t.start.id, userId, vanId, ...set }).onConflictDoUpdate({ target: [tripMarksTable.routineId, tripMarksTable.userId], set: { ...set, updatedAt: new Date() } }).returning();
  res.json({ estrelas: row.stars, motivos: row.motivos, oculta: row.hidden });
});

/** Nota do transporte para o próprio motorista. O auxiliar não entra aqui. */
router.get("/driver/:code/avaliacao", async (req, res): Promise<void> => { res.json(await notaDoMotorista((await vanByCode(req.params.code))!.id)); });

/** Objeto perdido vai para o motorista desta viagem; problema de segurança vai só para o ELO. */
router.post("/viagens/:id/pedido", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const t = await trip(Number(req.params.id), userId);
  if (!t) { res.status(404).json({ error: "Viagem não encontrada" }); return; }
  const kind = req.body?.kind, note = clean(req.body?.note, 500), vanId = t.start.vanId ?? t.end?.vanId ?? t.kid.vanId;
  if (kind !== "objeto" && kind !== "seguranca") { res.status(400).json({ error: "Pedido inválido" }); return; }
  if (note.length < 3) { res.status(400).json({ error: kind === "objeto" ? "Diga o que ficou no transporte" : "Conte o que aconteceu" }); return; }
  if (kind === "objeto" && !vanId) { res.status(400).json({ error: "Esta viagem não tem um transporte conectado" }); return; }
  if (!allowed(`viagem:${userId}`, 12, 60 * 60_000)) { res.status(429).json({ error: "Muitos pedidos seguidos. Aguarde alguns minutos." }); return; }
  const me = await getUser(userId);
  const [row] = await db.insert(tripRequestsTable).values({ kind, routineId: t.start.id, childId: t.kid.id, userId, vanId, byName: me?.name ?? "Família", note }).returning();
  res.status(201).json({ id: row.id, kind, note, status: row.status, answeredBy: null });
});

/* ---------- Motorista: objetos que as famílias procuram ---------- */
router.get("/driver/:code/pedidos", async (req, res): Promise<void> => {
  const van = await vanByCode(req.params.code);
  if (!van) { res.status(404).json({ error: "Van não encontrada" }); return; }
  const rows = await db.select({ r: tripRequestsTable, kid: childrenTable }).from(tripRequestsTable).innerJoin(childrenTable, eq(childrenTable.id, tripRequestsTable.childId))
    .where(and(eq(tripRequestsTable.vanId, van.id), eq(tripRequestsTable.kind, "objeto"), eq(tripRequestsTable.status, "aberto"))).orderBy(desc(tripRequestsTable.id)).limit(20);
  res.json({ items: rows.map(({ r, kid }) => ({ id: r.id, note: r.note, childName: nameOf(kid), byName: first(r.byName), ...brTime(r.createdAt) })) });
});

router.post("/driver/:code/pedidos/:id", async (req, res): Promise<void> => {
  const van = await vanByCode(req.params.code), id = Number(req.params.id);
  if (!van || !Number.isInteger(id) || typeof req.body?.achou !== "boolean") { res.status(400).json({ error: "Pedido inválido" }); return; }
  const by = (res.locals.access as DriverAccess).name, achou = req.body.achou as boolean;
  const [row] = await db.update(tripRequestsTable).set({ status: achou ? "achado" : "nao_achado", answeredBy: by, answeredAt: new Date() })
    .where(and(eq(tripRequestsTable.id, id), eq(tripRequestsTable.vanId, van.id), eq(tripRequestsTable.kind, "objeto"), eq(tripRequestsTable.status, "aberto"))).returning();
  if (!row) { res.status(404).json({ error: "Este pedido já foi respondido" }); return; }
  const [kid] = await db.select().from(childrenTable).where(eq(childrenTable.id, row.childId));
  // Achou: o objeto entra na lista do motorista e a família escolhe como quer receber.
  const [log] = achou && kid ? await db.insert(vanLogTable).values({ vanId: van.id, childId: kid.id, kind: "objeto", note: row.note, driverName: by }).returning() : [];
  if (kid) await addNotification(kid.familyId, achou ? "O motorista achou o objeto" : `O objeto não está ${falaVeiculo(van).no}`, achou ? `${by} achou: ${row.note}. Diga como quer receber.` : `${by} procurou e não achou: ${row.note}.`, "van", `pedido-${row.id}`, log ? `/esquecido/${log.id}` : row.routineId ? `/rotina/viagem/${row.routineId}` : "/rotina");
  res.json({ ok: true });
});

/* ---------- Administrador ---------- */
router.get("/admin/relatos", async (req, res): Promise<void> => {
  if (!isAdmin(req)) { res.status(401).json({ error: "Chave inválida." }); return; }
  const rows = await db.select({ r: tripRequestsTable, kid: childrenTable.name, phone: usersTable.phone, email: usersTable.email, driver: vansTable.driverName }).from(tripRequestsTable).innerJoin(childrenTable, eq(childrenTable.id, tripRequestsTable.childId))
    .leftJoin(usersTable, eq(usersTable.id, tripRequestsTable.userId)).leftJoin(vansTable, eq(vansTable.id, tripRequestsTable.vanId))
    .where(and(eq(tripRequestsTable.kind, "seguranca"), eq(tripRequestsTable.status, "aberto"))).orderBy(desc(tripRequestsTable.id)).limit(50);
  const marks = await db.select({ stars: tripMarksTable.stars, vanId: tripMarksTable.vanId, driver: vansTable.driverName }).from(tripMarksTable).innerJoin(vansTable, eq(vansTable.id, tripMarksTable.vanId)).where(gt(tripMarksTable.stars, 0));
  const by = new Map<number, { driver: string; n: number; sum: number }>();
  for (const m of marks) { const x = by.get(m.vanId!) ?? { driver: m.driver, n: 0, sum: 0 }; x.n++; x.sum += m.stars!; by.set(m.vanId!, x); }
  res.json({
    seguranca: rows.map(({ r, kid, phone, email, driver }) => ({ id: r.id, note: r.note, kid, driver, byName: r.byName, phone, email, ...brTime(r.createdAt) })),
    notas: [...by.values()].map((x) => ({ driver: x.driver, n: x.n, media: Math.round((x.sum / x.n) * 10) / 10 })).sort((a, b) => a.media - b.media),
  });
});
router.post("/admin/relatos/:id", async (req, res): Promise<void> => {
  if (!isAdmin(req)) { res.status(401).json({ error: "Chave inválida." }); return; }
  const [row] = await db.update(tripRequestsTable).set({ status: "resolvido", answeredBy: "ELO", answeredAt: new Date() }).where(and(eq(tripRequestsTable.id, Number(req.params.id) || 0), eq(tripRequestsTable.kind, "seguranca"))).returning();
  if (!row) { res.status(404).json({ error: "Relato não encontrado" }); return; }
  res.json({ ok: true });
});

export default router;
