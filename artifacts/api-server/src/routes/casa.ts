import { Router, type IRouter, type NextFunction, type Request, type Response } from "express";
import { and, desc, eq, gte, inArray, isNull, lte, or } from "drizzle-orm";
import { childrenTable, db, homeLogsTable, homeTasksTable, notificationsTable, usersTable } from "@workspace/db";
import { getSessionUserId, getUser, hashPassword, publicUser } from "../lib/auth";
import { sendPush } from "../lib/push";
import { brTime } from "./elo";

/**
 * Casa: rotina, agenda e tarefas das crianças para quem cuida dentro de casa.
 * Os pais montam; babá, avó ou cuidadora (conta com papel "caregiver") marcam o que foi feito.
 */
const router: IRouter = Router();

const CATEGORIES = ["refeicao", "banho", "sono", "remedio", "escola", "atividade", "tarefa", "consulta", "outro"] as const;
const CAREGIVER_ROLES = ["Babá", "Cuidador(a)", "Avó/Avô", "Tio/Tia", "Diarista", "Motorista particular", "Outro"] as const;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

type Me = { id: number; rootId: number; caregiver: boolean; name: string };

async function me(req: Request, res: Response): Promise<Me | null> {
  const userId = await getSessionUserId(req);
  const user = userId ? await getUser(userId) : null;
  if (!user) { res.status(401).json({ error: "Sessão necessária" }); return null; }
  return { id: user.id, rootId: user.familyOwnerId ?? user.id, caregiver: user.role === "caregiver", name: user.name };
}

async function familyChildren(rootId: number) {
  return db.select({ id: childrenTable.id, name: childrenTable.name, preferredName: childrenTable.preferredName, photoUrl: childrenTable.photoUrl })
    .from(childrenTable).where(eq(childrenTable.familyId, rootId)).orderBy(childrenTable.id);
}

const kidName = (c: { name: string; preferredName: string | null }) => c.preferredName || c.name;
const weekday = (day: string) => new Date(`${day}T12:00:00Z`).getUTCDay();
function addDays(day: string, n: number) {
  const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10);
}

/** Aviso para os pais (não para quem cuida), respeitando a preferência "routine". */
async function notifyParents(rootId: number, title: string, message: string, exceptId?: number) {
  const people = await db.select({ id: usersTable.id, role: usersTable.role, prefs: usersTable.notifyPrefs }).from(usersTable)
    .where(or(eq(usersTable.id, rootId), eq(usersTable.familyOwnerId, rootId)));
  await Promise.all(people.filter((p) => p.role !== "caregiver" && p.id !== exceptId && p.prefs?.routine !== false).map(async (p) => {
    await db.insert(notificationsTable).values({ userId: p.id, title, message, type: "routine" });
    if (p.prefs?.push !== false) sendPush(p.id, { title, body: message, url: "/casa", tag: `casa-${title}` }).catch(() => {});
  }));
}

async function notifyUser(userId: number, title: string, message: string) {
  await db.insert(notificationsTable).values({ userId, title, message, type: "routine" });
  sendPush(userId, { title, body: message, url: "/casa", tag: `casa-${title}` }).catch(() => {});
}

/** Quem cuida em casa não abre compartilhamentos, documentos nem apaga perfis. */
export async function caregiverGuard(req: Request, res: Response, next: NextFunction): Promise<void> {
  // As rotas aceitam maiúsculas e barra no fim; a conferência também.
  const path = req.path.toLowerCase().replace(/\/+$/, "");
  // Qualquer jeito de escrever o número da criança (até codificado) cai aqui.
  const blocked = /^\/(shares|access-admin)(\/|$)/.test(path)
    || /^\/children\/[^/]+\/documents/.test(path)
    || ((req.method === "DELETE" || req.method === "PATCH") && /^\/children\/[^/]+$/.test(path))
    || (req.method !== "GET" && /^\/family\/members/.test(path))
    || (req.method !== "GET" && /^\/children\/[^/]+\/(band|van|places|faltas|ficha|escola|embarque|portaria|perdido)/.test(path));
  if (!blocked) { next(); return; }
  const userId = await getSessionUserId(req);
  const user = userId ? await getUser(userId) : null;
  if (user?.role === "caregiver") { res.status(403).json({ error: "Somente os pais podem fazer isso." }); return; }
  next();
}

function parseTask(body: Record<string, unknown>, partial = false) {
  const out: Partial<typeof homeTasksTable.$inferInsert> = {};
  const errors: string[] = [];
  if (!partial || body.title !== undefined) {
    const title = String(body.title ?? "").trim();
    if (title.length < 2 || title.length > 80) errors.push("Dê um nome à tarefa (até 80 letras).");
    out.title = title;
  }
  if (body.notes !== undefined) out.notes = String(body.notes ?? "").trim().slice(0, 500);
  if (!partial || body.category !== undefined) {
    const category = String(body.category ?? "rotina");
    out.category = (CATEGORIES as readonly string[]).includes(category) ? category : "outro";
  }
  if (!partial || body.time !== undefined) {
    const time = String(body.time ?? "");
    if (!TIME.test(time)) errors.push("Horário inválido.");
    out.time = time;
  }
  if (!partial || body.days !== undefined || body.date !== undefined) {
    const days = Array.isArray(body.days) ? [...new Set(body.days.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort() : [];
    const date = body.date ? String(body.date) : null;
    if (!days.length && !(date && DAY.test(date))) errors.push("Escolha os dias da semana ou uma data.");
    out.days = days;
    out.date = days.length ? null : date;
  }
  if (body.assigneeId !== undefined) out.assigneeId = body.assigneeId ? Number(body.assigneeId) : null;
  if (body.active !== undefined) out.active = Boolean(body.active);
  return { out, errors };
}

async function taskOf(taskId: number, rootId: number) {
  const [row] = await db.select({ task: homeTasksTable, child: childrenTable }).from(homeTasksTable)
    .innerJoin(childrenTable, eq(childrenTable.id, homeTasksTable.childId))
    .where(and(eq(homeTasksTable.id, taskId), eq(childrenTable.familyId, rootId)));
  return row ?? null;
}

async function assigneeOk(assigneeId: number | null | undefined, rootId: number) {
  if (!assigneeId) return true;
  const [u] = await db.select({ id: usersTable.id }).from(usersTable)
    .where(and(eq(usersTable.id, assigneeId), or(eq(usersTable.id, rootId), eq(usersTable.familyOwnerId, rootId))));
  return Boolean(u);
}

/** Agenda de um período: cada tarefa que cai em cada dia, com o que já foi marcado. */
router.get("/casa/agenda", async (req, res): Promise<void> => {
  const user = await me(req, res); if (!user) return;
  const today = brTime().date;
  const from = DAY.test(String(req.query.from)) ? String(req.query.from) : today;
  const to = DAY.test(String(req.query.to)) ? String(req.query.to) : from;
  const span = Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
  if (span < 0 || span > 31) { res.status(400).json({ error: "Período de até 31 dias." }); return; }
  const kids = await familyChildren(user.rootId);
  const kidIds = kids.map((k) => k.id);
  if (!kidIds.length) { res.json({ today, from, to, children: [], items: [], notes: [], people: [] }); return; }
  const tasks = await db.select().from(homeTasksTable).where(and(inArray(homeTasksTable.childId, kidIds), eq(homeTasksTable.active, true)));
  const logs = await db.select().from(homeLogsTable).where(and(inArray(homeLogsTable.childId, kidIds), gte(homeLogsTable.day, from), lte(homeLogsTable.day, to)));
  const people = await db.select({ id: usersTable.id, name: usersTable.name, role: usersTable.role, relationship: usersTable.relationship })
    .from(usersTable).where(or(eq(usersTable.id, user.rootId), eq(usersTable.familyOwnerId, user.rootId)));
  const nameOf = new Map(people.map((p) => [p.id, p.name]));
  const kidOf = new Map(kids.map((k) => [k.id, kidName(k)]));
  const logOf = new Map(logs.filter((l) => l.taskId).map((l) => [`${l.taskId}:${l.day}`, l]));
  const items: unknown[] = [];
  for (let i = 0; i <= span; i++) {
    const day = addDays(from, i);
    const wd = weekday(day);
    for (const t of tasks) {
      if (!(t.days.length ? t.days.includes(wd) : t.date === day)) continue;
      const log = logOf.get(`${t.id}:${day}`);
      items.push({
        day, taskId: t.id, childId: t.childId, childName: kidOf.get(t.childId), title: t.title, notes: t.notes, category: t.category, time: t.time,
        repeats: t.days, assigneeId: t.assigneeId, assigneeName: t.assigneeId ? nameOf.get(t.assigneeId) ?? null : null,
        status: log?.status ?? "pending", note: log?.note ?? "", doneByName: log?.doneBy ? nameOf.get(log.doneBy) ?? null : null,
        doneAt: log ? brTime(log.doneAt).time : null,
      });
    }
  }
  items.sort((a, b) => { const x = a as { day: string; time: string }; const y = b as { day: string; time: string }; return `${x.day} ${x.time}`.localeCompare(`${y.day} ${y.time}`); });
  const notes = logs.filter((l) => !l.taskId).sort((a, b) => b.doneAt.getTime() - a.doneAt.getTime())
    .map((l) => ({ id: l.id, day: l.day, childId: l.childId, childName: kidOf.get(l.childId), note: l.note, byName: l.doneBy ? nameOf.get(l.doneBy) ?? null : null, time: brTime(l.doneAt).time }));
  res.json({
    today, from, to, me: { id: user.id, caregiver: user.caregiver },
    children: kids.map((k) => ({ id: k.id, name: kidName(k), photoUrl: k.photoUrl })),
    people: people.map((p) => ({ id: p.id, name: p.name, role: p.role, relationship: p.relationship })),
    items, notes,
  });
});

/** Todas as tarefas (para os pais organizarem). */
router.get("/casa/tarefas", async (req, res): Promise<void> => {
  const user = await me(req, res); if (!user) return;
  const kids = await familyChildren(user.rootId);
  if (!kids.length) { res.json([]); return; }
  const tasks = await db.select().from(homeTasksTable).where(inArray(homeTasksTable.childId, kids.map((k) => k.id))).orderBy(homeTasksTable.time);
  res.json(tasks);
});

router.post("/casa/tarefas", async (req, res): Promise<void> => {
  const user = await me(req, res); if (!user) return;
  if (user.caregiver) { res.status(403).json({ error: "Somente os pais criam tarefas." }); return; }
  const childId = Number(req.body?.childId);
  const kids = await familyChildren(user.rootId);
  const kid = kids.find((k) => k.id === childId);
  if (!kid) { res.status(404).json({ error: "Escolha a criança." }); return; }
  const { out, errors } = parseTask(req.body ?? {});
  if (errors.length) { res.status(400).json({ error: errors[0] }); return; }
  if (!(await assigneeOk(out.assigneeId, user.rootId))) { res.status(400).json({ error: "Responsável inválido." }); return; }
  const [task] = await db.insert(homeTasksTable).values({ ...(out as typeof homeTasksTable.$inferInsert), childId, createdBy: user.id }).returning();
  if (task.assigneeId && task.assigneeId !== user.id) {
    await notifyUser(task.assigneeId, `Nova tarefa: ${task.title}`, `${kidName(kid)} · ${task.time}${task.days.length ? "" : ` em ${task.date?.split("-").reverse().join("/")}`}`);
  }
  res.status(201).json(task);
});

router.patch("/casa/tarefas/:taskId", async (req, res): Promise<void> => {
  const user = await me(req, res); if (!user) return;
  if (user.caregiver) { res.status(403).json({ error: "Somente os pais mudam tarefas." }); return; }
  const row = await taskOf(Number(req.params.taskId), user.rootId);
  if (!row) { res.status(404).json({ error: "Tarefa não encontrada." }); return; }
  const { out, errors } = parseTask(req.body ?? {}, true);
  if (errors.length) { res.status(400).json({ error: errors[0] }); return; }
  if (!(await assigneeOk(out.assigneeId, user.rootId))) { res.status(400).json({ error: "Responsável inválido." }); return; }
  const [task] = await db.update(homeTasksTable).set(out).where(eq(homeTasksTable.id, row.task.id)).returning();
  res.json(task);
});

router.delete("/casa/tarefas/:taskId", async (req, res): Promise<void> => {
  const user = await me(req, res); if (!user) return;
  if (user.caregiver) { res.status(403).json({ error: "Somente os pais apagam tarefas." }); return; }
  const row = await taskOf(Number(req.params.taskId), user.rootId);
  if (!row) { res.status(404).json({ error: "Tarefa não encontrada." }); return; }
  await db.delete(homeTasksTable).where(eq(homeTasksTable.id, row.task.id));
  res.sendStatus(204);
});

/** Quem cuida marca: feito, não deu ou desfaz. Os pais recebem o aviso. */
router.post("/casa/tarefas/:taskId/marcar", async (req, res): Promise<void> => {
  const user = await me(req, res); if (!user) return;
  const row = await taskOf(Number(req.params.taskId), user.rootId);
  if (!row) { res.status(404).json({ error: "Tarefa não encontrada." }); return; }
  const today = brTime().date;
  const day = DAY.test(String(req.body?.day)) ? String(req.body.day) : today;
  if (day > today) { res.status(400).json({ error: "Não dá para marcar um dia que ainda não chegou." }); return; }
  const status = String(req.body?.status ?? "done");
  const note = String(req.body?.note ?? "").trim().slice(0, 300);
  const where = and(eq(homeLogsTable.taskId, row.task.id), eq(homeLogsTable.day, day));
  if (status === "undo") { await db.delete(homeLogsTable).where(where); res.json({ ok: true, status: "pending" }); return; }
  if (status !== "done" && status !== "skipped") { res.status(400).json({ error: "Situação inválida." }); return; }
  const values = { taskId: row.task.id, childId: row.child.id, day, status, note, doneBy: user.id, doneAt: new Date() };
  await db.insert(homeLogsTable).values(values).onConflictDoUpdate({ target: [homeLogsTable.taskId, homeLogsTable.day], set: { status, note, doneBy: user.id, doneAt: values.doneAt } });
  const name = kidName(row.child);
  const at = brTime().time;
  await notifyParents(user.rootId, status === "done" ? `${name}: ${row.task.title} ✓` : `${name}: ${row.task.title} não deu`,
    `${user.name} marcou às ${at}.${note ? ` "${note}"` : ""}`, user.id);
  res.json({ ok: true, status, doneAt: at, doneByName: user.name });
});

/** Recado solto de quem cuida (ex.: "Dormiu às 14h, acordou bem"). */
router.post("/casa/recados", async (req, res): Promise<void> => {
  const user = await me(req, res); if (!user) return;
  const kids = await familyChildren(user.rootId);
  const kid = kids.find((k) => k.id === Number(req.body?.childId));
  if (!kid) { res.status(404).json({ error: "Escolha a criança." }); return; }
  const note = String(req.body?.note ?? "").trim();
  if (note.length < 2 || note.length > 500) { res.status(400).json({ error: "Escreva o recado (até 500 letras)." }); return; }
  const [log] = await db.insert(homeLogsTable).values({ taskId: null, childId: kid.id, day: brTime().date, status: "note", note, doneBy: user.id }).returning();
  await notifyParents(user.rootId, `Recado sobre ${kidName(kid)}`, `${user.name}: ${note}`, user.id);
  res.status(201).json({ id: log.id });
});

router.delete("/casa/recados/:logId", async (req, res): Promise<void> => {
  const user = await me(req, res); if (!user) return;
  const kids = await familyChildren(user.rootId);
  const [log] = await db.select().from(homeLogsTable).where(and(eq(homeLogsTable.id, Number(req.params.logId)), isNull(homeLogsTable.taskId)));
  if (!log || !kids.some((k) => k.id === log.childId) || (user.caregiver && log.doneBy !== user.id)) { res.status(404).json({ error: "Recado não encontrado." }); return; }
  await db.delete(homeLogsTable).where(eq(homeLogsTable.id, log.id));
  res.sendStatus(204);
});

/** Últimas atualizações de quem cuida (para os pais). */
router.get("/casa/atividade", async (req, res): Promise<void> => {
  const user = await me(req, res); if (!user) return;
  const kids = await familyChildren(user.rootId);
  if (!kids.length) { res.json([]); return; }
  const rows = await db.select({ log: homeLogsTable, title: homeTasksTable.title, by: usersTable.name }).from(homeLogsTable)
    .leftJoin(homeTasksTable, eq(homeTasksTable.id, homeLogsTable.taskId))
    .leftJoin(usersTable, eq(usersTable.id, homeLogsTable.doneBy))
    .where(inArray(homeLogsTable.childId, kids.map((k) => k.id)))
    .orderBy(desc(homeLogsTable.doneAt)).limit(30);
  const kidOf = new Map(kids.map((k) => [k.id, kidName(k)]));
  res.json(rows.map((r) => ({ id: r.log.id, day: r.log.day, time: brTime(r.log.doneAt).time, status: r.log.status, title: r.title, note: r.log.note, byName: r.by, childName: kidOf.get(r.log.childId) })));
});

/** Equipe da casa: contas de quem cuida (entram com e-mail e senha e veem a rotina). */
router.get("/casa/equipe", async (req, res): Promise<void> => {
  const user = await me(req, res); if (!user) return;
  const team = await db.select().from(usersTable).where(and(eq(usersTable.familyOwnerId, user.rootId), eq(usersTable.role, "caregiver"))).orderBy(usersTable.id);
  res.json(team.map(publicUser));
});

router.post("/casa/equipe", async (req, res): Promise<void> => {
  const user = await me(req, res); if (!user) return;
  if (user.caregiver || user.id !== user.rootId) { res.status(403).json({ error: "Somente o responsável principal adiciona pessoas." }); return; }
  const name = String(req.body?.name ?? "").trim();
  const email = String(req.body?.email ?? "").trim().toLowerCase();
  const phone = String(req.body?.phone ?? "").trim();
  const password = String(req.body?.password ?? "");
  const relationship = (CAREGIVER_ROLES as readonly string[]).includes(String(req.body?.relationship)) ? String(req.body.relationship) : "Babá";
  if (name.length < 2) { res.status(400).json({ error: "Informe o nome." }); return; }
  if (!/^\S+@\S+\.\S+$/.test(email)) { res.status(400).json({ error: "Informe um e-mail válido." }); return; }
  if (phone.replace(/\D/g, "").length < 10) { res.status(400).json({ error: "Informe o celular com DDD." }); return; }
  if (password.length < 6) { res.status(400).json({ error: "A senha provisória precisa de 6 caracteres ou mais." }); return; }
  const [existing] = await db.select({ id: usersTable.id }).from(usersTable).where(eq(usersTable.email, email));
  if (existing) { res.status(409).json({ error: "Este e-mail já tem conta no ELO." }); return; }
  const [member] = await db.insert(usersTable).values({ name, email, phone, relationship, passwordHash: hashPassword(password), familyOwnerId: user.rootId, role: "caregiver" }).returning();
  res.status(201).json(publicUser(member));
});

export default router;
