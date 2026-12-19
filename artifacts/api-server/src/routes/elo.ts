import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { Router, type IRouter, type Request, type Response } from "express";
import {
  and,
  desc,
  eq,
  gt,
  inArray,
  lte,
  isNull,
  or,
} from "drizzle-orm";
import {
  accessLogsTable,
  careTable,
  childDocumentsTable,
  childrenTable,
  confirmationsTable,
  contactsTable,
  db,
  notificationsTable,
  permissionsTable,
  remindersTable,
  routinesTable,
  sessionsTable,
  sharesTable,
  usersTable,
  vansTable,
} from "@workspace/db";
import {
  ConfirmAccessBody,
  CreateCareBody,
  CreateCareParams,
  CreateChildBody,
  CreateChildDocumentBody,
  CreateChildDocumentParams,
  CreateContactBody,
  CreateContactParams,
  DeleteCareParams,
  DeleteContactParams,
  DeleteReminderParams,
  CreateReminderBody,
  CreateReminderParams,
  CreateRoutineBody,
  CreateRoutineParams,
  CreateShareBody,
  CreateFamilyMemberBody,
  UpdateFamilyMemberBody,
  DeleteChildParams,
  DeleteChildDocumentParams,
  DeleteRoutineParams,
  GetChildParams,
  GetShareParams,
  GetAccessParams,
  ListShareLogsParams,
  ListChildDocumentsParams,
  ListCareParams,
  ListContactsParams,
  ListRemindersParams,
  LoginBody,
  RegisterBody,
  RequestOtpBody,
  RequestOtpParams,
  RegenerateShareLinkParams,
  RevokeShareParams,
  UpdateChildBody,
  UpdateChildPhotoBody,
  UpdateChildPhotoParams,
  UpdateChildParams,
  UpdateCareBody,
  UpdateCareParams,
  UpdateContactBody,
  UpdateContactParams,
  UpdateProfilePhotoBody,
  UpdateRoutineBody,
  UpdateRoutineParams,
  UpdateReminderBody,
  UpdateReminderParams,
  VerifyOtpBody,
  VerifyOtpParams,
  ReportIncidentBody,
} from "@workspace/api-zod";
import {
  createSession,
  destroySession,
  getSessionUserId,
  getUser,
  hashPassword,
  publicUser,
  verifyPassword,
} from "../lib/auth";
import { objectStorage } from "./storage";

const router: IRouter = Router();
const OTP_TTL_MS = 5 * 60 * 1000;
const MAX_OTP_ATTEMPTS = 5;
const OTP_REQUEST_WINDOW_MS = 15 * 60 * 1000;
const MAX_OTP_REQUESTS_PER_WINDOW = 3;
const otpRequestWindows = new Map<string, { count: number; resetAt: number }>();
const accessCookie = (shareId: number) => `elo_access_${shareId}`;
const objectUrl = (path: string) => `/api/storage${path}`;
const isUploadPath = (path: string) => /^\/objects\/uploads\/[a-z0-9-]+$/i.test(path);

function idParam(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] : value ?? "";
}

function now(): Date {
  return new Date();
}

function otpDigest(shareId: number, code: string): string {
  return createHash("sha256")
    .update(`${shareId}:${code}:${process.env.SESSION_SECRET ?? "elo-local-development"}`)
    .digest("hex");
}

function sameDigest(actual: string, expected: string): boolean {
  const left = Buffer.from(actual, "hex");
  const right = Buffer.from(expected, "hex");
  return left.length === right.length && timingSafeEqual(left, right);
}

function otpRequestAllowed(shareId: number, ip: string): boolean {
  const key = `${shareId}:${ip}`;
  const current = otpRequestWindows.get(key);
  const timestamp = Date.now();
  if (!current || current.resetAt <= timestamp) {
    otpRequestWindows.set(key, { count: 1, resetAt: timestamp + OTP_REQUEST_WINDOW_MS });
    return true;
  }
  if (current.count >= MAX_OTP_REQUESTS_PER_WINDOW) return false;
  current.count += 1;
  return true;
}

function externalAppOrigin(req: Request): string {
  const configuredOrigin = process.env.PUBLIC_APP_URL?.replace(/\/+$/, "");
  if (configuredOrigin) return configuredOrigin;
  const forwardedHost = req.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = forwardedHost || req.get("host") || "localhost";
  const forwardedProtocol = req.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const protocol = forwardedProtocol || (process.env.NODE_ENV === "production" ? "https" : req.protocol);
  return `${protocol}://${host}`;
}

function isExpired(validUntil: Date | null): boolean {
  return validUntil !== null && validUntil.getTime() <= Date.now();
}

async function ownerId(req: Request, res: Response): Promise<number | null> {
  const userId = await getSessionUserId(req);
  if (!userId) {
    res.status(401).json({ error: "Sessão necessária" });
    return null;
  }
  return userId;
}

async function ownedChild(childId: number, userId: number) {
  const rootId = await familyOwnerId(userId);
  const [child] = await db
    .select()
    .from(childrenTable)
    .where(and(eq(childrenTable.id, childId), eq(childrenTable.familyId, rootId)));
  return child;
}

async function familyOwnerId(userId: number): Promise<number> {
  const user = await getUser(userId);
  return user?.familyOwnerId ?? userId;
}

async function familyUserIds(userId: number): Promise<number[]> {
  const rootId = await familyOwnerId(userId);
  const members = await db.select({ id: usersTable.id })
    .from(usersTable)
    .where(or(eq(usersTable.id, rootId), eq(usersTable.familyOwnerId, rootId)));
  return members.map((member) => member.id);
}

async function withResponsibleName<T extends { responsibleUserId?: number | null }>(items: T[]) {
  const ids = [...new Set(items.map((item) => item.responsibleUserId).filter((id): id is number => Boolean(id)))];
  if (!ids.length) return items.map((item) => ({ ...item, responsibleName: null }));
  const users = await db.select({ id: usersTable.id, name: usersTable.name }).from(usersTable).where(inArray(usersTable.id, ids));
  const names = new Map(users.map((user) => [user.id, user.name]));
  return items.map((item) => ({ ...item, responsibleName: item.responsibleUserId ? names.get(item.responsibleUserId) ?? null : null }));
}

async function addLog(shareId: number, eventType: string, actor: string, description: string, metadata?: unknown) {
  await db.insert(accessLogsTable).values({ shareId, eventType, actor, description, metadata });
}

async function addNotification(userId: number, title: string, message: string, type: string, eventKey?: string) {
  const recipients = await familyUserIds(userId);
  await Promise.all(recipients.map(async (recipientId) => {
    const duplicate = await db.select({ id: notificationsTable.id })
      .from(notificationsTable)
      .where(and(
        eq(notificationsTable.userId, recipientId),
        eventKey
          ? eq(notificationsTable.eventKey, eventKey)
          : and(
              eq(notificationsTable.title, title),
              eq(notificationsTable.message, message),
              gt(notificationsTable.createdAt, new Date(Date.now() - 30_000)),
            ),
      ))
      .limit(1);
    if (duplicate.length) return;
    await db.insert(notificationsTable).values({ userId: recipientId, eventKey: eventKey ?? null, title, message, type });
  }));
}

function reminderRepeatKind(value: string | null): "daily" | "weekly" | null {
  const normalized = value?.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (!normalized) return null;
  if (["daily", "diario", "every day", "todos os dias"].includes(normalized)) return "daily";
  if (["weekly", "semanal", "every week", "toda semana"].includes(normalized)) return "weekly";
  return null;
}

function nextReminderOccurrence(scheduledAt: Date, repeat: string | null, reference = new Date()): Date | null {
  if (scheduledAt > reference) return scheduledAt;
  const kind = reminderRepeatKind(repeat);
  if (!kind) return scheduledAt > reference ? scheduledAt : null;
  const interval = kind === "weekly" ? 7 * 24 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000;
  const elapsed = Math.max(0, reference.getTime() - scheduledAt.getTime());
  return new Date(scheduledAt.getTime() + (Math.floor(elapsed / interval) + 1) * interval);
}

async function materializeDueReminderNotifications(userId: number): Promise<void> {
  const rootId = await familyOwnerId(userId);
  const children = await db.select({
    id: childrenTable.id,
    name: childrenTable.name,
    preferredName: childrenTable.preferredName,
  }).from(childrenTable).where(eq(childrenTable.familyId, rootId));
  if (!children.length) return;
  const childIds = children.map((child) => child.id);
  const reminders = await db.select().from(remindersTable).where(and(
    inArray(remindersTable.childId, childIds),
    eq(remindersTable.status, "pending"),
    lte(remindersTable.scheduledAt, new Date()),
  ));
  const childById = new Map(children.map((child) => [child.id, child]));
  const currentTime = Date.now();
  for (const reminder of reminders) {
    const repeat = reminderRepeatKind(reminder.repeat);
    const elapsed = Math.max(0, currentTime - reminder.scheduledAt.getTime());
    const interval = repeat === "weekly" ? 7 * 24 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000;
    const occurrence = repeat ? new Date(reminder.scheduledAt.getTime() + Math.floor(elapsed / interval) * interval) : reminder.scheduledAt;
    const child = childById.get(reminder.childId);
    const childName = child?.preferredName || child?.name || "a criança";
    await addNotification(
      rootId,
      "Alarme de cuidado",
      `${reminder.title} para ${childName}.${reminder.description ? ` ${reminder.description}` : ""}`,
      "alarm",
      `reminder:${reminder.id}:alarm:${occurrence.toISOString()}`,
    );
  }
}

async function shareFromRow(share: typeof sharesTable.$inferSelect) {
  const [child] = await db.select({ name: childrenTable.name }).from(childrenTable).where(eq(childrenTable.id, share.childId));
  const permissions = await db
    .select({ category: permissionsTable.category })
    .from(permissionsTable)
    .where(and(eq(permissionsTable.shareId, share.id), eq(permissionsTable.allowed, true)));
  const expired = isExpired(share.validUntil);
  return {
    id: share.id,
    childId: share.childId,
    childName: child?.name ?? "Criança",
    recipientName: share.recipientName,
    recipientPhone: share.recipientPhone,
    recipientType: share.recipientType,
    purpose: share.purpose,
    permissions: permissions.map((permission) => permission.category),
    validUntil: share.validUntil,
    status: share.status === "revoked" ? "revoked" : expired ? "expired" : "active",
    lastAccess: share.lastAccess,
    createdAt: share.createdAt,
    link: null as string | null,
  };
}

async function shareByToken(token: string) {
  const tokenHash = await import("node:crypto").then(({ createHash }) =>
    createHash("sha256").update(token).digest("hex"),
  );
  const [share] = await db.select().from(sharesTable).where(eq(sharesTable.tokenHash, tokenHash));
  return share;
}

async function accessContext(token: string) {
  const share = await shareByToken(token);
  if (!share) return { share: undefined, reason: "not_found" as const };
  if (share.status === "revoked") return { share, reason: "revoked" as const };
  if (isExpired(share.validUntil)) return { share, reason: "expired" as const };
  return { share, reason: "ok" as const };
}

function accessError(res: Response, reason: "not_found" | "revoked" | "expired"): void {
  if (reason === "not_found") res.status(404).json({ error: "Acesso não encontrado" });
  else res.status(410).json({ error: reason === "expired" ? "Este acesso expirou" : "Este acesso foi encerrado pelo responsável", reason });
}

async function accessPayload(share: typeof sharesTable.$inferSelect) {
  const [child] = await db.select().from(childrenTable).where(eq(childrenTable.id, share.childId));
  const [owner] = await db.select().from(usersTable).where(eq(usersTable.id, share.ownerId));
  const allowed = await db
    .select({ category: permissionsTable.category })
    .from(permissionsTable)
    .where(and(eq(permissionsTable.shareId, share.id), eq(permissionsTable.allowed, true)));
  const categories = new Set(allowed.map((item) => item.category));
  const contacts = categories.has("contacts") || categories.has("emergency")
    ? await db.select().from(contactsTable).where(eq(contactsTable.childId, share.childId))
    : [];
  const care = categories.has("care")
    ? await db.select().from(careTable).where(eq(careTable.childId, share.childId))
    : [];
  const routines = categories.has("routine")
    ? await db.select().from(routinesTable).where(eq(routinesTable.childId, share.childId)).orderBy(routinesTable.time)
    : [];
  const authorizedPeople = categories.has("exit")
    ? contacts.map((contact) => ({ name: contact.name, role: contact.relationship, status: "authorized", validUntil: null }))
    : [];
  const [confirmation] = await db
    .select({ id: confirmationsTable.id })
    .from(confirmationsTable)
    .where(and(eq(confirmationsTable.shareId, share.id), eq(confirmationsTable.type, "reading")))
    .orderBy(desc(confirmationsTable.confirmedAt));
  return {
    status: "verified",
    childName: child?.name ?? "Criança",
    sharedBy: owner?.name ?? "Responsável",
    recipientName: share.recipientName,
    purpose: share.purpose,
    validUntil: share.validUntil,
    permissions: [...categories],
    contacts,
    care,
    routines,
    authorizedPeople,
    confirmed: Boolean(confirmation),
  };
}

router.get("/auth/me", async (req, res): Promise<void> => {
  const userId = await getSessionUserId(req);
  if (!userId) {
    res.status(401).json({ error: "Sessão necessária" });
    return;
  }
  const user = await getUser(userId);
  if (!user) {
    res.status(401).json({ error: "Usuário não encontrado" });
    return;
  }
  res.json(publicUser(user));
});

router.get("/family/members", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res);
  if (!userId) return;
  const rootId = await familyOwnerId(userId);
  const members = await db.select().from(usersTable)
    .where(or(eq(usersTable.id, rootId), eq(usersTable.familyOwnerId, rootId)))
    .orderBy(usersTable.id);
  res.json(members.map(publicUser));
});

router.post("/family/members", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res);
  if (!userId) return;
  const rootId = await familyOwnerId(userId);
  if (userId !== rootId) {
    res.status(403).json({ error: "Somente o responsável principal pode criar acessos." });
    return;
  }
  const parsed = CreateFamilyMemberBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Confira os dados e a senha do novo acesso." });
    return;
  }
  const email = parsed.data.email.toLowerCase();
  const [existing] = await db.select({ id: usersTable.id }).from(usersTable).where(eq(usersTable.email, email));
  if (existing) {
    res.status(409).json({ error: "Este e-mail já está cadastrado." });
    return;
  }
  const [member] = await db.insert(usersTable).values({
    name: parsed.data.name,
    email,
    phone: parsed.data.phone,
    relationship: parsed.data.relationship,
    passwordHash: hashPassword(parsed.data.password),
    familyOwnerId: rootId,
    role: "family",
  }).returning();
  await addNotification(rootId, "Acesso criado", `${member.name} agora faz parte do seu círculo.`, "family");
  res.status(201).json(publicUser(member));
});

router.patch("/family/members/:memberId", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res);
  if (!userId) return;
  const rootId = await familyOwnerId(userId);
  const memberId = Number(idParam(req.params.memberId));
  if (!Number.isInteger(memberId) || userId !== rootId || memberId === rootId) {
    res.status(403).json({ error: "Acesso não permitido." });
    return;
  }
  const parsed = UpdateFamilyMemberBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Dados do membro inválidos." });
    return;
  }
  const [member] = await db.select().from(usersTable)
    .where(and(eq(usersTable.id, memberId), eq(usersTable.familyOwnerId, rootId)));
  if (!member) {
    res.status(404).json({ error: "Membro não encontrado." });
    return;
  }
  const [updated] = await db.update(usersTable).set(parsed.data).where(eq(usersTable.id, memberId)).returning();
  await addNotification(rootId, "Círculo atualizado", `${updated.name} teve o acesso atualizado.`, "family");
  res.json(publicUser(updated));
});

router.delete("/family/members/:memberId", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res);
  if (!userId) return;
  const rootId = await familyOwnerId(userId);
  const memberId = Number(idParam(req.params.memberId));
  if (!Number.isInteger(memberId) || userId !== rootId || memberId === rootId) {
    res.status(403).json({ error: "Acesso não permitido." });
    return;
  }
  const [member] = await db.select().from(usersTable)
    .where(and(eq(usersTable.id, memberId), eq(usersTable.familyOwnerId, rootId)));
  if (!member) {
    res.status(404).json({ error: "Membro não encontrado." });
    return;
  }
  await db.delete(usersTable).where(eq(usersTable.id, memberId));
  await addNotification(rootId, "Acesso removido", `${member.name} foi removido do seu círculo.`, "family");
  res.sendStatus(204);
});

router.post("/auth/register", async (req, res): Promise<void> => {
  const parsed = RegisterBody.safeParse(req.body);
  if (!parsed.success || !parsed.data.termsAccepted) {
    res.status(400).json({ error: "Confira os dados e aceite os termos para continuar" });
    return;
  }
  const email = parsed.data.email.toLowerCase();
  const [existing] = await db.select().from(usersTable).where(eq(usersTable.email, email));
  if (existing) {
    res.status(409).json({ error: "Este e-mail já está cadastrado" });
    return;
  }
  const [user] = await db.insert(usersTable).values({
    name: parsed.data.name,
    email,
    phone: parsed.data.phone,
    relationship: parsed.data.relationship,
    passwordHash: hashPassword(parsed.data.password),
    role: "family",
  }).returning();
  const token = await createSession(user.id, res);
  res.status(201).json({ user: publicUser(user), token });
});

router.post("/auth/login", async (req, res): Promise<void> => {
  const parsed = LoginBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Informe e-mail e senha" });
    return;
  }
  const [user] = await db.select().from(usersTable).where(eq(usersTable.email, parsed.data.email.toLowerCase()));
  if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
    res.status(401).json({ error: "E-mail ou senha incorretos" });
    return;
  }
  const token = await createSession(user.id, res);
  res.json({ user: publicUser(user), token });
});

router.post("/auth/logout", async (req, res): Promise<void> => {
  await destroySession(req, res);
  res.sendStatus(204);
});

router.post("/auth/profile/photo", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res);
  if (!userId) return;
  const parsed = UpdateProfilePhotoBody.safeParse(req.body);
  if (!parsed.success || !isUploadPath(parsed.data.objectPath)) {
    res.status(400).json({ error: "Foto inválida" });
    return;
  }
  const [user] = await db.update(usersTable).set({ photoUrl: parsed.data.objectPath }).where(eq(usersTable.id, userId)).returning();
  await addNotification(userId, "Foto de perfil atualizada", "Sua foto de perfil foi atualizada com sucesso.", "profile");
  res.json(publicUser(user));
});

router.post("/demo/seed", async (_req, res): Promise<void> => {
  const demoEmail = "demo@elocrianca.app";
  const [existing] = await db.select().from(usersTable).where(eq(usersTable.email, demoEmail));
  if (existing) await db.delete(usersTable).where(eq(usersTable.id, existing.id));
  const [user] = await db.insert(usersTable).values({
    name: "Bruno",
    email: demoEmail,
    phone: "(11) 98888-0000",
    passwordHash: hashPassword("Demo123!"),
    role: "family",
  }).returning();
  const [gael, maria, noah] = await db.insert(childrenTable).values([
    { familyId: user.id, name: "Gael", preferredName: "Gael", birthDate: "2018-04-12", notes: "Alegre e curioso.", accent: "sage" },
    { familyId: user.id, name: "Maria", preferredName: "Maria", birthDate: "2016-09-03", notes: "Natação às quartas.", accent: "peach" },
    { familyId: user.id, name: "Noah", preferredName: "Noah", birthDate: "2021-01-20", notes: "Próximo lembrete às 14h.", accent: "lilac" },
  ]).returning();
  await db.insert(contactsTable).values([
    { childId: gael.id, name: "Tássia", relationship: "Mãe", phone: "(11) 97777-1111", notes: "Contato prioritário" },
    { childId: gael.id, name: "Bruno", relationship: "Pai", phone: "(11) 98888-0000", notes: "Responsável" },
  ]);
  await db.insert(careTable).values({
    childId: gael.id,
    title: "Alerta de cuidado",
    description: "Seguir orientação prescrita após o lanche.",
    category: "care",
    time: "15:00",
  });
  await db.insert(routinesTable).values([
    { childId: gael.id, title: "Escola", description: "Entrada confirmada", date: new Date().toISOString().slice(0, 10), time: "08:00", category: "school", status: "confirmed", place: "Escola Horizonte" },
    { childId: gael.id, title: "Lembrete de cuidado", description: "Informação enviada à escola.", date: new Date().toISOString().slice(0, 10), time: "15:00", category: "care", status: "sent", place: "Escola Horizonte" },
    { childId: gael.id, title: "Saída", description: "Tássia autorizada", date: new Date().toISOString().slice(0, 10), time: "16:30", category: "exit", status: "pending", place: "Escola Horizonte" },
    { childId: maria.id, title: "Natação", description: "Aula regular", date: new Date().toISOString().slice(0, 10), time: "18:00", category: "activity", status: "pending", place: "Clube"
    },
  ]);
  await db.insert(remindersTable).values({ childId: noah.id, title: "Próximo lembrete", description: "Separar itens da tarde", scheduledAt: new Date(Date.now() + 2 * 60 * 60 * 1000), status: "pending" });
  const token = randomBytes(32).toString("hex");
  const { createHash } = await import("node:crypto");
  const [share] = await db.insert(sharesTable).values({
    childId: gael.id,
    ownerId: user.id,
    recipientName: "Ana",
    recipientPhone: "(11) 96666-2222",
    recipientType: "Professora",
    purpose: "Cuidado durante o período escolar",
    validUntil: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000),
    tokenHash: createHash("sha256").update(token).digest("hex"),
  }).returning();
  await db.insert(permissionsTable).values([
    { shareId: share.id, category: "contacts", allowed: true },
    { shareId: share.id, category: "care", allowed: true },
    { shareId: share.id, category: "exit", allowed: true },
  ]);
  await addLog(share.id, "share_created", "Bruno", "Você criou um acesso para Ana.");
  await addNotification(user.id, "Acesso pronto para Ana", "O acesso escolar de Gael está ativo por 2 dias.", "share");
  await createSession(user.id, res);
  res.json(publicUser(user));
});

router.get("/dashboard", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res);
  if (!userId) return;
  const user = await getUser(userId);
  if (!user) {
    res.status(401).json({ error: "Usuário não encontrado" });
    return;
  }
  const rootId = await familyOwnerId(userId);
  const children = await db.select().from(childrenTable).where(eq(childrenTable.familyId, rootId)).orderBy(childrenTable.id);
  const familyMembers = await db.select().from(usersTable).where(or(eq(usersTable.id, rootId), eq(usersTable.familyOwnerId, rootId))).orderBy(usersTable.id);
  const today = new Date().toISOString().slice(0, 10);
  const routines = children.length
    ? await db.select().from(routinesTable).where(and(inArray(routinesTable.childId, children.map((child) => child.id)), eq(routinesTable.date, today))).orderBy(routinesTable.time)
    : [];
  const routinesWithNames = await withResponsibleName(routines);
  const shares = await db.select().from(sharesTable).where(eq(sharesTable.ownerId, rootId));
  const logs = shares.length
    ? await db.select().from(accessLogsTable).where(inArray(accessLogsTable.shareId, shares.map((share) => share.id))).orderBy(desc(accessLogsTable.createdAt)).limit(6)
    : [];
  const pending = routines.filter((routine) => routine.status === "pending").length;
  const childCards = children.map((child) => ({
    id: child.id, name: child.name, preferredName: child.preferredName, birthDate: child.birthDate, photoUrl: child.photoUrl, allergies: child.allergies, notes: child.notes,
    status: child.name === "Gael" ? "Na escola" : child.name === "Maria" ? "Atividade hoje" : "Em casa",
    nextEvent: routines.find((routine) => routine.childId === child.id)?.title ?? "Sem eventos hoje",
    accent: child.accent,
  }));
  const recentActivity = logs.map((log) => ({ id: log.id, eventType: log.eventType, actor: log.actor, description: log.description, createdAt: log.createdAt }));
  res.json({ user: publicUser(user), familyMembers: familyMembers.map(publicUser), children: childCards, today: routinesWithNames, activeShares: shares.filter((share) => share.status === "active" && !isExpired(share.validUntil)).length, pendingCount: pending, recentActivity });
});

router.get("/children", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res);
  if (!userId) return;
  const children = await db.select().from(childrenTable).where(eq(childrenTable.familyId, await familyOwnerId(userId))).orderBy(childrenTable.id);
  const result = await Promise.all(children.map(async (child) => {
    const [next] = await db.select().from(routinesTable).where(and(eq(routinesTable.childId, child.id), eq(routinesTable.date, new Date().toISOString().slice(0, 10)))).orderBy(routinesTable.time).limit(1);
    return { id: child.id, name: child.name, preferredName: child.preferredName, birthDate: child.birthDate, photoUrl: child.photoUrl, allergies: child.allergies, notes: child.notes, status: "Em acompanhamento", nextEvent: next?.title ?? "Sem eventos hoje", accent: child.accent };
  }));
  res.json(result);
});

router.post("/children", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res);
  if (!userId) return;
  const parsed = CreateChildBody.safeParse(req.body);
  if (!parsed.success || (parsed.data.photoUrl && !isUploadPath(parsed.data.photoUrl))) { res.status(400).json({ error: "Informe nome e data de nascimento" }); return; }
  const [child] = await db.insert(childrenTable).values({ familyId: await familyOwnerId(userId), name: parsed.data.name, preferredName: parsed.data.preferredName || null, birthDate: parsed.data.birthDate.toISOString().slice(0, 10), photoUrl: parsed.data.photoUrl || null, allergies: parsed.data.allergies || null, notes: parsed.data.notes || null, accent: "sage" }).returning();
  await addNotification(userId, "Criança adicionada", `${child.preferredName || child.name} foi adicionada ao seu círculo de cuidado.`, "child");
  res.status(201).json({ id: child.id, name: child.name, preferredName: child.preferredName, birthDate: child.birthDate, photoUrl: child.photoUrl, allergies: child.allergies, notes: child.notes, status: "Em acompanhamento", nextEvent: null, accent: child.accent });
});

router.get("/children/:childId", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res);
  if (!userId) return;
  const parsed = GetChildParams.safeParse({ childId: idParam(req.params.childId) });
  if (!parsed.success) { res.status(400).json({ error: "Criança inválida" }); return; }
  const child = await ownedChild(parsed.data.childId, userId);
  if (!child) { res.status(404).json({ error: "Criança não encontrada" }); return; }
  const [contacts, care, routines, reminders, documents] = await Promise.all([
    db.select().from(contactsTable).where(eq(contactsTable.childId, child.id)),
    db.select().from(careTable).where(eq(careTable.childId, child.id)),
    db.select().from(routinesTable).where(eq(routinesTable.childId, child.id)).orderBy(routinesTable.date, routinesTable.time),
    db.select().from(remindersTable).where(eq(remindersTable.childId, child.id)).orderBy(remindersTable.scheduledAt),
    db.select().from(childDocumentsTable).where(eq(childDocumentsTable.childId, child.id)).orderBy(desc(childDocumentsTable.createdAt)),
  ]);
  const shares = await db.select().from(sharesTable).where(and(eq(sharesTable.childId, child.id), eq(sharesTable.ownerId, await familyOwnerId(userId))));
  const authorizedPeople = shares.map((share) => ({ name: share.recipientName, role: share.recipientType, status: share.status === "active" && !isExpired(share.validUntil) ? "Ativo" : share.status === "revoked" ? "Revogado" : "Expirado", validUntil: share.validUntil }));
  res.json({ id: child.id, name: child.name, preferredName: child.preferredName, birthDate: child.birthDate, photoUrl: child.photoUrl, allergies: child.allergies, notes: child.notes, status: "Em acompanhamento", nextEvent: routines[0]?.title ?? null, accent: child.accent, contacts, care, routines: await withResponsibleName(routines), reminders, authorizedPeople, documents: documents.map((document) => ({ ...document, url: objectUrl(document.objectPath) })) });
});

router.patch("/children/:childId", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const params = UpdateChildParams.safeParse({ childId: idParam(req.params.childId) });
  const parsed = UpdateChildBody.safeParse(req.body);
  if (!params.success || !parsed.success) { res.status(400).json({ error: "Dados inválidos" }); return; }
  const child = await ownedChild(params.data.childId, userId);
  if (!child) { res.status(404).json({ error: "Criança não encontrada" }); return; }
  const [updated] = await db.update(childrenTable).set({ ...parsed.data, birthDate: parsed.data.birthDate ? parsed.data.birthDate.toISOString().slice(0, 10) : undefined, preferredName: parsed.data.preferredName || null, allergies: parsed.data.allergies || null, notes: parsed.data.notes || null }).where(eq(childrenTable.id, child.id)).returning();
  await addNotification(userId, "Perfil atualizado", `As informações de ${updated.preferredName || updated.name} foram atualizadas.`, "child");
  res.json({ id: updated.id, name: updated.name, preferredName: updated.preferredName, birthDate: updated.birthDate, photoUrl: updated.photoUrl, allergies: updated.allergies, notes: updated.notes, status: "Em acompanhamento", nextEvent: null, accent: updated.accent });
});

router.delete("/children/:childId", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const params = DeleteChildParams.safeParse({ childId: idParam(req.params.childId) });
  if (!params.success || !(await ownedChild(params.data.childId, userId))) { res.status(404).json({ error: "Criança não encontrada" }); return; }
  const child = await ownedChild(params.data.childId, userId);
  await db.delete(childrenTable).where(eq(childrenTable.id, params.data.childId));
  await addNotification(userId, "Perfil removido", `${child?.preferredName || child?.name || "A criança"} foi removida do seu círculo de cuidado.`, "child");
  res.sendStatus(204);
});

router.post("/children/:childId/photo", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res);
  if (!userId) return;
  const params = UpdateChildPhotoParams.safeParse({ childId: idParam(req.params.childId) });
  const parsed = UpdateChildPhotoBody.safeParse(req.body);
  if (!params.success || !parsed.success || !isUploadPath(parsed.data.objectPath)) {
    res.status(400).json({ error: "Foto inválida" });
    return;
  }
  const child = await ownedChild(params.data.childId, userId);
  if (!child) {
    res.status(404).json({ error: "Criança não encontrada" });
    return;
  }
  const [updated] = await db.update(childrenTable).set({ photoUrl: parsed.data.objectPath }).where(eq(childrenTable.id, child.id)).returning();
  await addNotification(userId, "Foto da criança atualizada", `A foto de ${updated.preferredName || updated.name} foi atualizada.`, "child");
  res.json({ id: updated.id, name: updated.name, preferredName: updated.preferredName, birthDate: updated.birthDate, photoUrl: updated.photoUrl, allergies: updated.allergies, notes: updated.notes, status: "Em acompanhamento", nextEvent: null, accent: updated.accent });
});

router.get("/children/:childId/documents", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res);
  if (!userId) return;
  const params = ListChildDocumentsParams.safeParse({ childId: idParam(req.params.childId) });
  if (!params.success || !(await ownedChild(params.data.childId, userId))) {
    res.status(404).json({ error: "Criança não encontrada" });
    return;
  }
  const documents = await db.select().from(childDocumentsTable).where(eq(childDocumentsTable.childId, params.data.childId)).orderBy(desc(childDocumentsTable.createdAt));
  res.json(documents.map((document) => ({ ...document, url: objectUrl(document.objectPath) })));
});

router.post("/children/:childId/documents", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res);
  if (!userId) return;
  const params = CreateChildDocumentParams.safeParse({ childId: idParam(req.params.childId) });
  const parsed = CreateChildDocumentBody.safeParse(req.body);
  if (!params.success || !parsed.success || !isUploadPath(parsed.data.objectPath) || parsed.data.size > 15 * 1024 * 1024) {
    res.status(400).json({ error: "Documento inválido" });
    return;
  }
  if (!(await ownedChild(params.data.childId, userId))) {
    res.status(404).json({ error: "Criança não encontrada" });
    return;
  }
  const [document] = await db.insert(childDocumentsTable).values({ childId: params.data.childId, ...parsed.data }).returning();
  const child = await ownedChild(params.data.childId, userId);
  await addNotification(userId, "Documento adicionado", `${document.name} foi salvo nos documentos de ${child?.preferredName || child?.name || "a criança"}.`, "document");
  res.status(201).json({ ...document, url: objectUrl(document.objectPath) });
});

router.delete("/children/:childId/documents/:documentId", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res);
  if (!userId) return;
  const params = DeleteChildDocumentParams.safeParse({ childId: idParam(req.params.childId), documentId: idParam(req.params.documentId) });
  if (!params.success || !(await ownedChild(params.data.childId, userId))) {
    res.status(404).json({ error: "Documento não encontrado" });
    return;
  }
  const [document] = await db.select().from(childDocumentsTable).where(and(eq(childDocumentsTable.id, params.data.documentId), eq(childDocumentsTable.childId, params.data.childId)));
  if (!document) {
    res.status(404).json({ error: "Documento não encontrado" });
    return;
  }
  await db.delete(childDocumentsTable).where(eq(childDocumentsTable.id, document.id));
  try {
    await objectStorage.deleteObjectEntity(document.objectPath);
  } catch (error) {
    req.log.warn({ err: error, documentId: document.id }, "Documento removido do banco, mas o objeto não pôde ser excluído");
  }
  const child = await ownedChild(params.data.childId, userId);
  await addNotification(userId, "Documento removido", `${document.name} foi removido dos documentos de ${child?.preferredName || child?.name || "a criança"}.`, "document");
  res.sendStatus(204);
});

router.post("/children/:childId/contacts", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const params = CreateContactParams.safeParse({ childId: idParam(req.params.childId) });
  const parsed = CreateContactBody.safeParse(req.body);
  if (!params.success || !parsed.success || !(await ownedChild(params.data.childId, userId))) { res.status(400).json({ error: "Dados inválidos" }); return; }
  const [contact] = await db.insert(contactsTable).values({ childId: params.data.childId, ...parsed.data, notes: parsed.data.notes || null }).returning();
  const child = await ownedChild(params.data.childId, userId);
  await addNotification(userId, "Contato adicionado", `${contact.name} foi adicionado aos contatos de ${child?.preferredName || child?.name || "a criança"}.`, "contact");
  res.status(201).json(contact);
});

router.get("/children/:childId/contacts", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const params = ListContactsParams.safeParse({ childId: idParam(req.params.childId) });
  if (!params.success || !(await ownedChild(params.data.childId, userId))) { res.status(404).json({ error: "Criança não encontrada" }); return; }
  res.json(await db.select().from(contactsTable).where(eq(contactsTable.childId, params.data.childId)));
});

router.patch("/contacts/:contactId", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const params = UpdateContactParams.safeParse({ contactId: idParam(req.params.contactId) });
  const parsed = UpdateContactBody.safeParse(req.body);
  if (!params.success || !parsed.success) { res.status(400).json({ error: "Dados inválidos" }); return; }
  const [contact] = await db.select().from(contactsTable).where(eq(contactsTable.id, params.data.contactId));
  if (!contact || !(await ownedChild(contact.childId, userId))) { res.status(404).json({ error: "Contato não encontrado" }); return; }
  const [updated] = await db.update(contactsTable).set({ ...parsed.data, notes: parsed.data.notes === undefined ? undefined : parsed.data.notes || null }).where(eq(contactsTable.id, contact.id)).returning();
  await addNotification(userId, "Contato atualizado", `${updated.name} teve as informações atualizadas.`, "contact");
  res.json(updated);
});

router.delete("/contacts/:contactId", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const params = DeleteContactParams.safeParse({ contactId: idParam(req.params.contactId) });
  if (!params.success) { res.status(400).json({ error: "Contato inválido" }); return; }
  const [contact] = await db.select().from(contactsTable).where(eq(contactsTable.id, params.data.contactId));
  if (!contact || !(await ownedChild(contact.childId, userId))) { res.status(404).json({ error: "Contato não encontrado" }); return; }
  await db.delete(contactsTable).where(eq(contactsTable.id, contact.id));
  await addNotification(userId, "Contato removido", `${contact.name} foi removido dos contatos.`, "contact");
  res.sendStatus(204);
});

router.post("/children/:childId/care", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const params = CreateCareParams.safeParse({ childId: idParam(req.params.childId) });
  const parsed = CreateCareBody.safeParse(req.body);
  if (!params.success || !parsed.success || !(await ownedChild(params.data.childId, userId))) { res.status(400).json({ error: "Dados inválidos" }); return; }
  const [care] = await db.insert(careTable).values({ childId: params.data.childId, ...parsed.data, time: parsed.data.time || null }).returning();
  const child = await ownedChild(params.data.childId, userId);
  await addNotification(userId, "Cuidado adicionado", `${care.title} foi adicionado aos cuidados de ${child?.preferredName || child?.name || "a criança"}.`, "care");
  res.status(201).json(care);
});

router.get("/children/:childId/care", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const params = ListCareParams.safeParse({ childId: idParam(req.params.childId) });
  if (!params.success || !(await ownedChild(params.data.childId, userId))) { res.status(404).json({ error: "Criança não encontrada" }); return; }
  res.json(await db.select().from(careTable).where(eq(careTable.childId, params.data.childId)));
});

router.patch("/care/:careId", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const params = UpdateCareParams.safeParse({ careId: idParam(req.params.careId) });
  const parsed = UpdateCareBody.safeParse(req.body);
  if (!params.success || !parsed.success) { res.status(400).json({ error: "Dados inválidos" }); return; }
  const [care] = await db.select().from(careTable).where(eq(careTable.id, params.data.careId));
  if (!care || !(await ownedChild(care.childId, userId))) { res.status(404).json({ error: "Cuidado não encontrado" }); return; }
  const [updated] = await db.update(careTable).set({ ...parsed.data, time: parsed.data.time === undefined ? undefined : parsed.data.time || null }).where(eq(careTable.id, care.id)).returning();
  await addNotification(userId, "Cuidado atualizado", `${updated.title} teve as informações atualizadas.`, "care");
  res.json(updated);
});

router.delete("/care/:careId", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const params = DeleteCareParams.safeParse({ careId: idParam(req.params.careId) });
  if (!params.success) { res.status(400).json({ error: "Cuidado inválido" }); return; }
  const [care] = await db.select().from(careTable).where(eq(careTable.id, params.data.careId));
  if (!care || !(await ownedChild(care.childId, userId))) { res.status(404).json({ error: "Cuidado não encontrado" }); return; }
  await db.delete(careTable).where(eq(careTable.id, care.id));
  await addNotification(userId, "Cuidado removido", `${care.title} foi removido dos cuidados.`, "care");
  res.sendStatus(204);
});

router.get("/children/:childId/routines", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const params = GetChildParams.safeParse({ childId: idParam(req.params.childId) });
  if (!params.success || !(await ownedChild(params.data.childId, userId))) { res.status(404).json({ error: "Criança não encontrada" }); return; }
  const routines = await db.select().from(routinesTable).where(eq(routinesTable.childId, params.data.childId)).orderBy(routinesTable.date, routinesTable.time);
  res.json(await withResponsibleName(routines));
});

router.post("/children/:childId/routines", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const params = CreateRoutineParams.safeParse({ childId: idParam(req.params.childId) });
  const parsed = CreateRoutineBody.safeParse(req.body);
  if (!params.success || !parsed.success || !(await ownedChild(params.data.childId, userId))) { res.status(400).json({ error: "Dados inválidos" }); return; }
  if (parsed.data.responsibleUserId !== undefined) {
    const ids = await familyUserIds(userId);
    if (!ids.includes(parsed.data.responsibleUserId)) {
      res.status(400).json({ error: "Responsável inválido." });
      return;
    }
  }
  const [routine] = await db.insert(routinesTable).values({ childId: params.data.childId, ...parsed.data, date: parsed.data.date.toISOString().slice(0, 10), description: parsed.data.description || "", place: parsed.data.place || null }).returning();
  const child = await ownedChild(params.data.childId, userId);
  await addNotification(userId, "Tarefa adicionada", `${routine.title} foi adicionada à rotina de ${child?.preferredName || child?.name || "a criança"}.`, "routine");
  res.status(201).json((await withResponsibleName([routine]))[0]);
});

router.post("/children/:childId/reminders", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const params = CreateReminderParams.safeParse({ childId: idParam(req.params.childId) });
  const parsed = CreateReminderBody.safeParse(req.body);
  if (!params.success || !parsed.success || !(await ownedChild(params.data.childId, userId))) { res.status(400).json({ error: "Dados inválidos" }); return; }
  const [reminder] = await db.insert(remindersTable).values({ childId: params.data.childId, ...parsed.data, description: parsed.data.description || "", repeat: parsed.data.repeat || null }).returning();
  const child = await ownedChild(params.data.childId, userId);
  await addNotification(userId, "Lembrete criado", `${reminder.title} foi criado para ${child?.preferredName || child?.name || "a criança"}.`, "reminder");
  res.status(201).json(reminder);
});

router.get("/children/:childId/reminders", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const params = ListRemindersParams.safeParse({ childId: idParam(req.params.childId) });
  if (!params.success || !(await ownedChild(params.data.childId, userId))) { res.status(404).json({ error: "Criança não encontrada" }); return; }
  res.json(await db.select().from(remindersTable).where(eq(remindersTable.childId, params.data.childId)).orderBy(remindersTable.scheduledAt));
});

router.get("/reminders", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const rootId = await familyOwnerId(userId);
  const children = await db.select({
    id: childrenTable.id,
    name: childrenTable.name,
    preferredName: childrenTable.preferredName,
  }).from(childrenTable).where(eq(childrenTable.familyId, rootId));
  if (!children.length) { res.json([]); return; }
  const childById = new Map(children.map((child) => [child.id, child]));
  const reminders = await db.select().from(remindersTable)
    .where(and(inArray(remindersTable.childId, children.map((child) => child.id)), eq(remindersTable.status, "pending")))
    .orderBy(remindersTable.scheduledAt);
  const now = new Date();
  res.json(reminders.flatMap((reminder) => {
    const occurrence = nextReminderOccurrence(reminder.scheduledAt, reminder.repeat, now);
    const child = childById.get(reminder.childId);
    if (!occurrence || !child) return [];
    return [{
      id: reminder.id,
      childId: reminder.childId,
      childName: child.preferredName || child.name,
      title: reminder.title,
      description: reminder.description,
      scheduledAt: occurrence,
      repeat: reminder.repeat,
      status: reminder.status,
    }];
  }));
});

router.patch("/reminders/:reminderId", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const params = UpdateReminderParams.safeParse({ reminderId: idParam(req.params.reminderId) });
  const parsed = UpdateReminderBody.safeParse(req.body);
  if (!params.success || !parsed.success) { res.status(400).json({ error: "Dados inválidos" }); return; }
  const [reminder] = await db.select().from(remindersTable).where(eq(remindersTable.id, params.data.reminderId));
  if (!reminder || !(await ownedChild(reminder.childId, userId))) { res.status(404).json({ error: "Lembrete não encontrado" }); return; }
  const [updated] = await db.update(remindersTable).set({ ...parsed.data, repeat: parsed.data.repeat === undefined ? undefined : parsed.data.repeat || null }).where(eq(remindersTable.id, reminder.id)).returning();
  await addNotification(userId, "Lembrete atualizado", `${updated.title} teve as informações atualizadas.`, "reminder");
  res.json(updated);
});

router.delete("/reminders/:reminderId", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const params = DeleteReminderParams.safeParse({ reminderId: idParam(req.params.reminderId) });
  if (!params.success) { res.status(400).json({ error: "Lembrete inválido" }); return; }
  const [reminder] = await db.select().from(remindersTable).where(eq(remindersTable.id, params.data.reminderId));
  if (!reminder || !(await ownedChild(reminder.childId, userId))) { res.status(404).json({ error: "Lembrete não encontrado" }); return; }
  await db.delete(remindersTable).where(eq(remindersTable.id, reminder.id));
  await addNotification(userId, "Lembrete removido", `${reminder.title} foi removido dos lembretes.`, "reminder");
  res.sendStatus(204);
});

router.patch("/routines/:routineId", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const params = UpdateRoutineParams.safeParse({ routineId: idParam(req.params.routineId) });
  const parsed = UpdateRoutineBody.safeParse(req.body);
  if (!params.success || !parsed.success) { res.status(400).json({ error: "Dados inválidos" }); return; }
  const [routine] = await db.select().from(routinesTable).where(eq(routinesTable.id, params.data.routineId));
  if (!routine || !(await ownedChild(routine.childId, userId))) { res.status(404).json({ error: "Rotina não encontrada" }); return; }
  if (parsed.data.responsibleUserId !== undefined) {
    const ids = await familyUserIds(userId);
    if (parsed.data.responsibleUserId !== null && !ids.includes(parsed.data.responsibleUserId)) {
      res.status(400).json({ error: "Responsável inválido." });
      return;
    }
  }
  const [updated] = await db.update(routinesTable).set({ ...parsed.data, date: parsed.data.date ? parsed.data.date.toISOString().slice(0, 10) : undefined, description: parsed.data.description || "", place: parsed.data.place || null }).where(eq(routinesTable.id, routine.id)).returning();
  await addNotification(userId, "Tarefa atualizada", `${updated.title} teve as informações atualizadas.`, "routine");
  res.json((await withResponsibleName([updated]))[0]);
});

router.delete("/routines/:routineId", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const params = DeleteRoutineParams.safeParse({ routineId: idParam(req.params.routineId) });
  if (!params.success) { res.status(400).json({ error: "Rotina inválida" }); return; }
  const [routine] = await db.select().from(routinesTable).where(eq(routinesTable.id, params.data.routineId));
  if (!routine || !(await ownedChild(routine.childId, userId))) { res.status(404).json({ error: "Rotina não encontrada" }); return; }
  await db.delete(routinesTable).where(eq(routinesTable.id, routine.id));
  await addNotification(userId, "Tarefa removida", `${routine.title} foi removida da rotina.`, "routine");
  res.sendStatus(204);
});

router.get("/shares", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const shares = await db.select().from(sharesTable).where(eq(sharesTable.ownerId, await familyOwnerId(userId))).orderBy(desc(sharesTable.createdAt));
  res.json(await Promise.all(shares.map(shareFromRow)));
});

router.post("/shares", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const parsed = CreateShareBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Revise os dados do acesso" }); return; }
  if (!(await ownedChild(parsed.data.childId, userId))) { res.status(404).json({ error: "Criança não encontrada" }); return; }
  const token = randomBytes(32).toString("hex");
  const { createHash } = await import("node:crypto");
  const rootId = await familyOwnerId(userId);
  const [share] = await db.insert(sharesTable).values({
    childId: parsed.data.childId, ownerId: rootId, recipientName: parsed.data.recipientName, recipientPhone: parsed.data.recipientPhone,
    recipientType: parsed.data.recipientType, purpose: parsed.data.purpose, validUntil: parsed.data.validUntil ?? null,
    tokenHash: createHash("sha256").update(token).digest("hex"),
  }).returning();
  await db.insert(permissionsTable).values(parsed.data.permissions.map((category) => ({ shareId: share.id, category, allowed: true })));
  const user = await getUser(userId);
  await addLog(share.id, "share_created", user?.name ?? "Responsável", `Você criou um acesso para ${share.recipientName}.`);
  await addNotification(userId, "Acesso criado", `${share.recipientName} recebeu acesso às informações selecionadas.`, "share");
  const result = await shareFromRow(share);
  result.link = `${externalAppOrigin(req)}/access/${token}`;
  res.status(201).json(result);
});

router.get("/shares/:shareId", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const params = GetShareParams.safeParse({ shareId: idParam(req.params.shareId) });
  if (!params.success) { res.status(400).json({ error: "Acesso inválido" }); return; }
  const [share] = await db.select().from(sharesTable).where(and(eq(sharesTable.id, params.data.shareId), eq(sharesTable.ownerId, await familyOwnerId(userId))));
  if (!share) { res.status(404).json({ error: "Acesso não encontrado" }); return; }
  res.json(await shareFromRow(share));
});

router.post("/shares/:shareId/revoke", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const params = RevokeShareParams.safeParse({ shareId: idParam(req.params.shareId) });
  if (!params.success) { res.status(400).json({ error: "Acesso inválido" }); return; }
  const [share] = await db.select().from(sharesTable).where(and(eq(sharesTable.id, params.data.shareId), eq(sharesTable.ownerId, await familyOwnerId(userId))));
  if (!share) { res.status(404).json({ error: "Acesso não encontrado" }); return; }
  const [revoked] = await db.update(sharesTable).set({ status: "revoked", revokedAt: now() }).where(eq(sharesTable.id, share.id)).returning();
  const user = await getUser(userId);
  await addLog(share.id, "access_revoked", user?.name ?? "Responsável", `Você encerrou o acesso de ${share.recipientName}.`);
  await addNotification(userId, "Acesso revogado", `O acesso de ${share.recipientName} foi encerrado.`, "security");
  res.json(await shareFromRow(revoked));
});

router.post("/shares/:shareId/regenerate-link", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const params = RegenerateShareLinkParams.safeParse({ shareId: idParam(req.params.shareId) });
  if (!params.success) { res.status(400).json({ error: "Acesso inválido" }); return; }
  const [share] = await db.select().from(sharesTable).where(and(eq(sharesTable.id, params.data.shareId), eq(sharesTable.ownerId, await familyOwnerId(userId))));
  if (!share) { res.status(404).json({ error: "Acesso não encontrado" }); return; }
  if (share.status === "revoked") { res.status(409).json({ error: "Não é possível regenerar um acesso revogado" }); return; }

  const token = randomBytes(32).toString("hex");
  const { createHash } = await import("node:crypto");
  const [rotated] = await db.update(sharesTable)
    .set({ tokenHash: createHash("sha256").update(token).digest("hex"), otpCode: null, otpExpiresAt: null, otpAttempts: 0, verifiedPhone: null })
    .where(eq(sharesTable.id, share.id))
    .returning();
  res.clearCookie(accessCookie(share.id));
  const user = await getUser(userId);
  await addLog(share.id, "share_link_regenerated", user?.name ?? "Responsável", `Você regenerou o link de acesso para ${share.recipientName}.`);
  await addNotification(userId, "Link de acesso regenerado", `O link anterior de ${share.recipientName} foi invalidado.`, "security");
  const result = await shareFromRow(rotated);
  result.link = `${externalAppOrigin(req)}/access/${token}`;
  res.json(result);
});

router.get("/shares/:shareId/logs", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const params = ListShareLogsParams.safeParse({ shareId: idParam(req.params.shareId) });
  if (!params.success) { res.status(400).json({ error: "Acesso inválido" }); return; }
  const [share] = await db.select().from(sharesTable).where(and(eq(sharesTable.id, params.data.shareId), eq(sharesTable.ownerId, await familyOwnerId(userId))));
  if (!share) { res.status(404).json({ error: "Acesso não encontrado" }); return; }
  const logs = await db.select().from(accessLogsTable).where(eq(accessLogsTable.shareId, share.id)).orderBy(desc(accessLogsTable.createdAt));
  res.json(logs.map((log) => ({ id: log.id, eventType: log.eventType, actor: log.actor, description: log.description, createdAt: log.createdAt })));
});

router.get("/access/:token", async (req, res): Promise<void> => {
  const params = GetAccessParams.safeParse({ token: idParam(req.params.token) });
  if (!params.success) { res.status(400).json({ error: "Link inválido" }); return; }
  const context = await accessContext(params.data.token);
  if (context.reason !== "ok" || !context.share) { accessError(res, context.reason); return; }
  const share = context.share;
  const [child] = await db.select({ name: childrenTable.name }).from(childrenTable).where(eq(childrenTable.id, share.childId));
  const [owner] = await db.select({ name: usersTable.name }).from(usersTable).where(eq(usersTable.id, share.ownerId));
  await db.update(sharesTable).set({ lastAccess: now() }).where(eq(sharesTable.id, share.id));
  await addLog(share.id, "share_accessed", share.recipientName, `${share.recipientName} acessou as informações de ${child?.name ?? "criança"}.`);
  await addNotification(share.ownerId, "Novo acesso", `${share.recipientName} acessou as informações de ${child?.name ?? "criança"}.`, "access");
  res.json({ status: "pending_phone", recipientName: share.recipientName, childName: child?.name ?? "Criança", sharedBy: owner?.name ?? "Responsável", purpose: share.purpose, validUntil: share.validUntil, phoneRequired: true });
});

router.post("/access/:token/request-otp", async (req, res): Promise<void> => {
  const params = RequestOtpParams.safeParse({ token: idParam(req.params.token) });
  const parsed = RequestOtpBody.safeParse(req.body);
  if (!params.success || !parsed.success) { res.status(400).json({ error: "Telefone inválido" }); return; }
  const context = await accessContext(params.data.token);
  if (context.reason !== "ok" || !context.share) { accessError(res, context.reason); return; }
  if (parsed.data.phone.replace(/\D/g, "") !== context.share.recipientPhone.replace(/\D/g, "")) { res.status(403).json({ error: "Este telefone não corresponde ao acesso" }); return; }
  if (!otpRequestAllowed(context.share.id, req.ip || req.socket.remoteAddress || "unknown")) {
    res.status(429).json({ error: "Muitas solicitações. Aguarde alguns minutos antes de pedir outro código." });
    return;
  }
  const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
  await db.update(sharesTable).set({
    otpCode: otpDigest(context.share.id, code),
    otpExpiresAt: new Date(Date.now() + OTP_TTL_MS),
    otpAttempts: 0,
  }).where(eq(sharesTable.id, context.share.id));
  if (process.env.NODE_ENV === "development") {
    res.json({ message: "Código temporário gerado no modo de desenvolvimento.", developmentCode: code });
    return;
  }
  await db.update(sharesTable).set({ otpCode: null, otpExpiresAt: null, otpAttempts: 0 }).where(eq(sharesTable.id, context.share.id));
  res.status(503).json({ error: "O envio seguro por SMS ainda não está configurado." });
});

router.post("/access/:token/verify-otp", async (req, res): Promise<void> => {
  const params = VerifyOtpParams.safeParse({ token: idParam(req.params.token) });
  const parsed = VerifyOtpBody.safeParse(req.body);
  if (!params.success || !parsed.success) { res.status(400).json({ error: "Código inválido" }); return; }
  const context = await accessContext(params.data.token);
  if (context.reason !== "ok" || !context.share) { accessError(res, context.reason); return; }
  const share = context.share;
  if (share.otpAttempts >= MAX_OTP_ATTEMPTS) {
    await db.update(sharesTable).set({ otpCode: null, otpExpiresAt: null }).where(eq(sharesTable.id, share.id));
    res.status(429).json({ error: "Limite de tentativas atingido. Solicite um novo código." });
    return;
  }
  const phoneMatches = parsed.data.phone.replace(/\D/g, "") === share.recipientPhone.replace(/\D/g, "");
  const codeMatches = Boolean(share.otpCode) && sameDigest(otpDigest(share.id, parsed.data.code), share.otpCode ?? "");
  const codeActive = Boolean(share.otpExpiresAt) && share.otpExpiresAt!.getTime() >= Date.now();
  if (!phoneMatches || !codeMatches || !codeActive) {
    const nextAttempts = share.otpAttempts + 1;
    await db.update(sharesTable).set({
      otpAttempts: nextAttempts,
      ...(nextAttempts >= MAX_OTP_ATTEMPTS ? { otpCode: null, otpExpiresAt: null } : {}),
    }).where(eq(sharesTable.id, share.id));
    res.status(401).json({ error: "Código inválido ou expirado" });
    return;
  }
  await db.update(sharesTable).set({ verifiedPhone: parsed.data.phone, otpCode: null, otpExpiresAt: null, otpAttempts: 0 }).where(eq(sharesTable.id, share.id));
  res.cookie(accessCookie(share.id), parsed.data.phone, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 60 * 60 * 1000 });
  await addLog(share.id, "phone_verified", share.recipientName, "Telefone confirmado para este acesso.");
  res.json(await accessPayload({ ...share, verifiedPhone: parsed.data.phone }));
});

router.post("/access/:token/confirm", async (req, res): Promise<void> => {
  const params = GetAccessParams.safeParse({ token: idParam(req.params.token) });
  const parsed = ConfirmAccessBody.safeParse(req.body);
  if (!params.success || !parsed.success) { res.status(400).json({ error: "Confirmação inválida" }); return; }
  const context = await accessContext(params.data.token);
  if (context.reason !== "ok" || !context.share) { accessError(res, context.reason); return; }
  const share = context.share;
  const phone = req.cookies?.[accessCookie(share.id)];
  if (!phone) { res.status(401).json({ error: "Confirme o telefone antes de continuar" }); return; }
  const [confirmation] = await db.insert(confirmationsTable).values({ shareId: share.id, relatedItemId: parsed.data.relatedItemId ?? null, recipientPhone: phone, type: "reading" }).returning();
  await addLog(share.id, "reading_confirmed", share.recipientName, `${share.recipientName} confirmou a leitura.`);
  await addNotification(share.ownerId, "Leitura confirmada", `${share.recipientName} confirmou a leitura das informações compartilhadas.`, "confirmation");
  res.json({ id: confirmation.id, message: "Confirmado. A família foi avisada.", confirmedAt: confirmation.confirmedAt });
});

router.post("/access/:token/incident", async (req, res): Promise<void> => {
  const params = GetAccessParams.safeParse({ token: idParam(req.params.token) });
  const parsed = ReportIncidentBody.safeParse(req.body);
  if (!params.success || !parsed.success) { res.status(400).json({ error: "Descreva a ocorrência" }); return; }
  const context = await accessContext(params.data.token);
  if (context.reason !== "ok" || !context.share) { accessError(res, context.reason); return; }
  const share = context.share;
  if (!req.cookies?.[accessCookie(share.id)]) { res.status(401).json({ error: "Confirme o telefone antes de continuar" }); return; }
  const [incident] = await db.insert(confirmationsTable).values({ shareId: share.id, relatedItemId: null, recipientPhone: req.cookies[accessCookie(share.id)], type: "incident" }).returning();
  await addLog(share.id, "incident_reported", share.recipientName, `Ocorrência comunicada: ${parsed.data.message}`);
  await addNotification(share.ownerId, "Ocorrência comunicada", `${share.recipientName} comunicou uma ocorrência.`, "incident");
  res.status(201).json({ id: incident.id, message: "Ocorrência enviada à família.", confirmedAt: incident.confirmedAt });
});

router.get("/notifications", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  await materializeDueReminderNotifications(userId);
  const items = await db.select().from(notificationsTable).where(inArray(notificationsTable.userId, await familyUserIds(userId))).orderBy(desc(notificationsTable.createdAt));
  res.json(items);
});

router.post("/notifications/:notificationId/read", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const notificationId = Number(idParam(req.params.notificationId));
  if (!Number.isFinite(notificationId)) { res.status(400).json({ error: "Notificação inválida" }); return; }
  await db.update(notificationsTable).set({ read: true }).where(and(eq(notificationsTable.id, notificationId), inArray(notificationsTable.userId, await familyUserIds(userId))));
  res.sendStatus(204);
});

router.post("/notifications/read-all", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res);
  if (!userId) return;
  await db.update(notificationsTable).set({ read: true }).where(inArray(notificationsTable.userId, await familyUserIds(userId)));
  res.sendStatus(204);
});

// ---------------------------------------------------------------------------
// Vans: trajeto em tempo real (app dos pais) e app do motorista (sem login)
// ---------------------------------------------------------------------------
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function newVanCode(): string {
  return Array.from({ length: 6 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");
}
function publicVan(van: typeof vansTable.$inferSelect) {
  return {
    code: van.code,
    driverName: van.driverName,
    lat: van.lat,
    lng: van.lng,
    heading: van.heading,
    speed: van.speed,
    locationAt: van.locationAt,
    trail: Array.isArray(van.trail) ? van.trail : [],
  };
}
function brTime(date = new Date()): { date: string; time: string } {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bahia", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "00";
  return { date: `${get("year")}-${get("month")}-${get("day")}`, time: `${get("hour")}:${get("minute")}` };
}
async function vanByCode(raw: unknown) {
  const code = String(raw ?? "").trim().toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(code)) return undefined;
  const [van] = await db.select().from(vansTable).where(eq(vansTable.code, code));
  return van;
}

router.post("/vans", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res);
  if (!userId) return;
  const driverName = String(req.body?.driverName ?? "").trim().slice(0, 80);
  if (!driverName) {
    res.status(400).json({ error: "Informe o nome do motorista" });
    return;
  }
  const [van] = await db.insert(vansTable).values({ code: newVanCode(), driverName, createdBy: userId }).returning();
  res.status(201).json(publicVan(van));
});

router.get("/children/:childId/van", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res);
  if (!userId) return;
  const child = await ownedChild(Number(idParam(req.params.childId)), userId);
  if (!child) {
    res.status(404).json({ error: "Criança não encontrada" });
    return;
  }
  const [van] = child.vanId ? await db.select().from(vansTable).where(eq(vansTable.id, child.vanId)) : [];
  res.json({ van: van ? publicVan(van) : null });
});

router.put("/children/:childId/van", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res);
  if (!userId) return;
  const child = await ownedChild(Number(idParam(req.params.childId)), userId);
  if (!child) {
    res.status(404).json({ error: "Criança não encontrada" });
    return;
  }
  if (req.body?.code === null) {
    await db.update(childrenTable).set({ vanId: null }).where(eq(childrenTable.id, child.id));
    res.json({ van: null });
    return;
  }
  const van = await vanByCode(req.body?.code);
  if (!van) {
    res.status(404).json({ error: "Código de van não encontrado" });
    return;
  }
  await db.update(childrenTable).set({ vanId: van.id }).where(eq(childrenTable.id, child.id));
  res.json({ van: publicVan(van) });
});

router.get("/driver/:code", async (req, res): Promise<void> => {
  const van = await vanByCode(req.params.code);
  if (!van) {
    res.status(404).json({ error: "Van não encontrada" });
    return;
  }
  const kids = await db.select({ id: childrenTable.id, name: childrenTable.name, preferredName: childrenTable.preferredName })
    .from(childrenTable).where(eq(childrenTable.vanId, van.id)).orderBy(childrenTable.name);
  res.json({ van: publicVan(van), children: kids.map((kid) => ({ id: kid.id, name: kid.preferredName || kid.name })) });
});

router.post("/driver/:code/location", async (req, res): Promise<void> => {
  const van = await vanByCode(req.params.code);
  if (!van) {
    res.status(404).json({ error: "Van não encontrada" });
    return;
  }
  const num = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : null);
  const lat = num(req.body?.lat);
  const lng = num(req.body?.lng);
  if (lat === null || lng === null || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    res.status(400).json({ error: "Localização inválida" });
    return;
  }
  // Rota percorrida: reinicia quando a van ficou mais de 30 min sem enviar posição (novo trajeto).
  const stale = !van.locationAt || Date.now() - van.locationAt.getTime() > 30 * 60 * 1000;
  const previous = stale || !Array.isArray(van.trail) ? [] : van.trail;
  const trail = [...previous, [lat, lng] as [number, number]].slice(-400);
  await db.update(vansTable).set({ lat, lng, heading: num(req.body?.heading), speed: num(req.body?.speed), locationAt: new Date(), trail }).where(eq(vansTable.id, van.id));
  res.json({ ok: true });
});

router.post("/driver/:code/events", async (req, res): Promise<void> => {
  const van = await vanByCode(req.params.code);
  if (!van) {
    res.status(404).json({ error: "Van não encontrada" });
    return;
  }
  const type = req.body?.type === "alight" ? "alight" : req.body?.type === "board" ? "board" : null;
  const childId = Number(req.body?.childId);
  if (!type || !Number.isInteger(childId)) {
    res.status(400).json({ error: "Evento inválido" });
    return;
  }
  const [child] = await db.select().from(childrenTable).where(and(eq(childrenTable.id, childId), eq(childrenTable.vanId, van.id)));
  if (!child) {
    res.status(404).json({ error: "Criança não vinculada a esta van" });
    return;
  }
  const { date, time } = brTime();
  const label = child.preferredName || child.name;
  const title = type === "board" ? "Embarcou no transporte" : "Desembarcou do transporte";
  await db.insert(routinesTable).values({ childId: child.id, title, description: "Registrado pela pulseira", date, time, category: "transport", status: "confirmed", place: "Transporte escolar" });
  await addNotification(child.familyId, `${label} ${type === "board" ? "embarcou no transporte" : "desembarcou do transporte"}`, `Registrado às ${time}.`, "trip");
  res.status(201).json({ ok: true, time });
});

export default router;