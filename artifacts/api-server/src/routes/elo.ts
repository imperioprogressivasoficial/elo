import { emConferencia, liberacaoRapida, motoristaPreso, oQueFalta } from "../lib/liberado";
import { falaVeiculo, pintura } from "../lib/veiculo";
import { logger } from "../lib/logger";
import { aprendeChip } from "../lib/porta";
import { acordaWidget, anotaCartao, avisaIphone, cartaoVivo, encerraCartao, soltaCartao, type Pessoa } from "../lib/cartao";
import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { Router, type IRouter, type Request, type Response } from "express";
import { randomUUID } from "node:crypto";
import path from "node:path";
import {
  and,
  desc,
  eq,
  gt,
  gte,
  inArray,
  like,
  lt,
  lte,
  ne,
  isNotNull,
  isNull,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import {
  accessLogsTable,
  careTable,
  absencesTable,
  childDocumentsTable,
  childrenTable,
  confirmationsTable,
  contactsTable,
  db,
  leadsTable,
  ordersTable,
  orgsTable,
  trajetosTable,
  vanArrivalsTable,
  vanHelpersTable,
  notificationsTable,
  permissionsTable,
  remindersTable,
  routinesTable,
  sessionsTable,
  sharesTable,
  usersTable,
  pushSubscriptionsTable,
  vansTable,
} from "@workspace/db";
import { buscaHoje } from "../lib/busca";
import { buscarEndereco, enderecoDoPonto } from "../lib/enderecos";
import { cortaAvisos, resumoSessao } from "../lib/acessos";
import { emailConfig, sendEmail } from "../lib/email";
import { enviadoPor } from "../lib/objectStorage";
import { ligarSocialPendente } from "../lib/social";
import { DEMO_ROUTE } from "./demo-route";
import { gateNear } from "./portaria";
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
  sessionIdOf,
  temSenha,
  verifyPassword,
} from "../lib/auth";
import { allowed, cheio, ipOf } from "./achados";
import { canalDe } from "../lib/canal";
import { objectStorage, tipoSeguro } from "./storage";
import { avisoDaViagem, sendPush, vapidPublicKey } from "../lib/push";
import { mudouTurma, previsoes } from "../lib/previsao";
import { emiteMudanca, emitePosicao } from "../lib/vivo";
import { SO_TRANSPORTE } from "../lib/foco";
import { absencesOn, isAbsent, markAbsencesSeen } from "../lib/faltas";
import { apagaIdentidade } from "./identidade";
import { naGaragem, ruaDe, saida } from "../lib/garagem";
import { vanDoConvite } from "./convite";
import { guardaEmbarques } from "./parceiros";
import { notaPublica } from "../lib/nota";
import { comTrajeto, escolaDe, listaTrajetos, mostra, tiraDosTrajetos, vaiAgora, type VanViva } from "../lib/trajetos";
import { applePass, googleSaveUrl, walletStatus, type CardData } from "../lib/wallet";

const router: IRouter = Router();
const OTP_TTL_MS = 5 * 60 * 1000;
const MAX_OTP_ATTEMPTS = 5;
const OTP_REQUEST_WINDOW_MS = 15 * 60 * 1000;
const MAX_OTP_REQUESTS_PER_WINDOW = 3;
const otpRequestWindows = new Map<string, { count: number; resetAt: number }>();
const accessCookie = (shareId: number) => `elo_access_${shareId}`;
const objectUrl = (path: string) => `/api/storage${path}`;
/** Caminho devolvido pelo envio de arquivo: em disco é /objects/<uuid>. */
/** O arquivo antigo sai do disco quando a foto troca ou o cadastro é apagado. */
const apagaArquivos = async (...paths: (string | null | undefined)[]) => { for (const p of paths) if (p?.startsWith("/objects/")) await objectStorage.deleteObjectEntity(p).catch(() => {}); };

export function idParam(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] : value ?? "";
}

function now(): Date {
  return new Date();
}

/** Prova de que este aparelho confirmou o telefone. Vale só para este acesso e para o link de agora: link novo, prova nova. */
const provaDoTelefone = (share: { id: number; tokenHash: string }, phone: string) => otpDigest(share.id, `${share.tokenHash}:${phone}`);
function telefoneConfirmado(req: Request, share: { id: number; tokenHash: string; verifiedPhone: string | null }): string | null {
  return share.verifiedPhone && sameDigest(provaDoTelefone(share, share.verifiedPhone), String(req.cookies?.[accessCookie(share.id)] ?? "")) ? share.verifiedPhone : null;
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

export async function ownerId(req: Request, res: Response): Promise<number | null> {
  const userId = await getSessionUserId(req);
  if (!userId) {
    res.status(401).json({ error: "Sessão necessária" });
    return null;
  }
  return userId;
}

export async function ownedChild(childId: number, userId: number) {
  const rootId = await familyOwnerId(userId);
  const [child] = await db
    .select()
    .from(childrenTable)
    .where(and(eq(childrenTable.id, childId), eq(childrenTable.familyId, rootId)));
  return child;
}

export async function familyOwnerId(userId: number): Promise<number> {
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

/** Quem recebe o cartão da viagem: a família toda, menos quem desligou os avisos do transporte. */
const quemAcompanha = (familyId: number) => async (): Promise<Pessoa[]> => {
  const people = await db.select({ id: usersTable.id, prefs: usersTable.notifyPrefs }).from(usersTable).where(inArray(usersTable.id, await familyUserIds(familyId)));
  return people.filter((p) => p.prefs?.van !== false && p.prefs?.push !== false).map((p) => ({ userId: p.id }));
};
/** Quem dirige e em qual veículo: o pai confere a placa antes de a criança subir. */
const quemLeva = (van: typeof vansTable.$inferSelect) => ({ tipo: van.tipo, pintura: pintura(van), motorista: van.driverName, fotoMotorista: driverPhotoUrl(van), placa: van.plate ?? "", modelo: van.model ?? "" });
const cartaoDaVan = (vanId: number) => `viagem-van:${vanId}`;

async function withResponsibleName<T extends { responsibleUserId?: number | null; path?: unknown; lat?: unknown; lng?: unknown }>(all: T[]) {
  // O caminho e o lugar da viagem saem só em /viagens, para a família. A lista fica leve.
  const rows = all.map(({ path: _p, lat: _a, lng: _o, ...r }) => r);
  // Leituras antigas foram gravadas com o texto anterior; para quem vê, o nome é um só.
  const items = rows.map((r) => ((r as { description?: string }).description === BAND_READS[1] ? { ...r, description: BAND_READ } : r));
  const ids = [...new Set(items.map((item) => item.responsibleUserId).filter((id): id is number => Boolean(id)))];
  if (!ids.length) return items.map((item) => ({ ...item, responsibleName: null }));
  const users = await db.select({ id: usersTable.id, name: usersTable.name }).from(usersTable).where(inArray(usersTable.id, ids));
  const names = new Map(users.map((user) => [user.id, user.name]));
  return items.map((item) => ({ ...item, responsibleName: item.responsibleUserId ? names.get(item.responsibleUserId) ?? null : null }));
}

async function addLog(shareId: number, eventType: string, actor: string, description: string, metadata?: unknown) {
  await db.insert(accessLogsTable).values({ shareId, eventType, actor, description, metadata });
}

/** Grupo de preferência de cada tipo de aviso. "security" e conta sempre chegam. */
const NOTIFY_GROUP: Record<string, string> = {
  van: "van", trip: "band", tap: "band", missed: "missed",
  access: "access", share: "access", confirmation: "access", incident: "access", document: "access",
  reminder: "routine", routine: "routine",
};
export const NOTIFY_KEYS = ["van", "band", "missed", "access", "routine", "push"] as const;

const gravandoAviso = new Set<string>();
export async function addNotification(userId: number, title: string, message: string, type: string, eventKey?: string, link?: string) {
  const family = await familyUserIds(userId);
  const group = NOTIFY_GROUP[type];
  const people = await db.select({ id: usersTable.id, prefs: usersTable.notifyPrefs }).from(usersTable).where(inArray(usersTable.id, family));
  const prefsOf = new Map(people.map((person) => [person.id, person.prefs ?? {}]));
  const recipients = family.filter((id) => !group || prefsOf.get(id)?.[group] !== false);
  // Avisos da mesma viagem ocupam um cartão só no celular, com a foto da criança.
  let viagem: { tag?: string; viagem?: boolean; foto?: string; vivo?: object } = {};
  if (avisoDaViagem(title)) {
    const kids = await db.select({ id: childrenTable.id, name: childrenTable.name, nick: childrenTable.preferredName, photo: childrenTable.photoUrl }).from(childrenTable).where(inArray(childrenTable.familyId, family));
    const kid = kids.sort((a, b) => (b.nick || b.name).length - (a.nick || a.name).length).find((k) => `${title} ${message}`.includes(k.nick || k.name));
    const vivo = kid && !/embarcou/.test(title) ? cartaoVivo(`viagem:${kid.id}`) : null;
    viagem = { viagem: true, ...(vivo && { vivo }), ...(kid && { tag: `viagem:${kid.id}` }), ...(kid?.photo && { foto: kid.photo.startsWith("/objects/") ? `/api/storage${kid.photo}` : kid.photo }) };
  }
  await Promise.all(recipients.map(async (recipientId) => {
    // Duas contas do trajeto ao mesmo tempo não viram dois avisos iguais. (A API roda em um processo só.)
    const vez = eventKey ? `${recipientId}|${eventKey}` : "";
    if (vez) { if (gravandoAviso.has(vez)) return; gravandoAviso.add(vez); }
    try {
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
    await db.insert(notificationsTable).values({ userId: recipientId, eventKey: eventKey ?? null, title, message, type, link: link ?? null });
    emiteMudanca(recipientId);
    if (prefsOf.get(recipientId)?.push !== false) {
      const url = link ?? (type === "van" || type === "trip" || type === "missed" || type === "onboard" ? "/trajeto" : "/notificacoes");
      sendPush(recipientId, { title, body: message, url, tag: eventKey ?? type, ...viagem }).catch(() => {});
      avisaIphone(recipientId, { title, body: message, url, tag: viagem.tag }).catch(() => {});
    }
    } finally { gravandoAviso.delete(vez); }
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
  if (SO_TRANSPORTE) return;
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
  const allContacts = categories.has("contacts") || categories.has("emergency") || categories.has("exit")
    ? await db.select().from(contactsTable).where(eq(contactsTable.childId, share.childId))
    : [];
  // A saída pela pulseira mostra só os nomes de quem pode buscar; telefones só com a permissão de contatos.
  const contacts = categories.has("contacts") || categories.has("emergency") ? allContacts : [];
  const care = categories.has("care")
    ? await db.select().from(careTable).where(eq(careTable.childId, share.childId))
    : [];
  const routines = categories.has("routine")
    ? await db.select().from(routinesTable).where(eq(routinesTable.childId, share.childId)).orderBy(routinesTable.time)
    : [];
  const authorizedPeople = categories.has("exit")
    ? allContacts.map((contact) => ({ name: contact.name, role: contact.relationship, status: "authorized", validUntil: null }))
    : [];
  const documents = categories.has("documents")
    ? await db.select().from(childDocumentsTable).where(and(eq(childDocumentsTable.childId, share.childId), eq(childDocumentsTable.forSchool, true))).orderBy(desc(childDocumentsTable.createdAt))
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
    routines: routines.map(({ lat: _a, lng: _o, path: _p, vanId: _v, ...r }) => r),
    authorizedPeople,
    documents: documents.map((doc) => ({ id: doc.id, name: doc.name, contentType: doc.contentType, createdAt: doc.createdAt })),
    confirmed: Boolean(confirmation),
    canExit: categories.has("exit"),
    photoUrl: categories.has("exit") ? child?.photoUrl ?? null : null,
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
  if (!Number.isInteger(memberId) || userId !== rootId) {
    res.status(403).json({ error: "Acesso não permitido." });
    return;
  }
  const parsed = UpdateFamilyMemberBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Dados do membro inválidos." });
    return;
  }
  const [member] = await db.select().from(usersTable)
    .where(and(eq(usersTable.id, memberId), memberId === rootId ? undefined : eq(usersTable.familyOwnerId, rootId)));
  if (!member) {
    res.status(404).json({ error: "Membro não encontrado." });
    return;
  }
  const [updated] = await db.update(usersTable).set(parsed.data).where(eq(usersTable.id, memberId)).returning();
  if (memberId !== rootId) await addNotification(rootId, "Círculo atualizado", `${updated.name} teve o acesso atualizado.`, "family");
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
  await apagaIdentidade({ userId: memberId });
  await db.delete(usersTable).where(eq(usersTable.id, memberId));
  await apagaArquivos(member.photoUrl);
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
    origem: canalDe(req.body?.origem), convite: /^[A-Z0-9]{6}$/.test(String(req.body?.convite ?? "")) ? String(req.body.convite) : null,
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
  const conta = `login:${parsed.data.email.toLowerCase()}`, ip = `login-ip:${ipOf(req)}`, janela = 15 * 60_000;
  if (cheio(conta, 10, janela) || cheio(ip, 40, janela)) { res.status(429).json({ error: "Muitas tentativas. Aguarde alguns minutos ou crie uma senha nova." }); return; }
  const [user] = await db.select().from(usersTable).where(eq(usersTable.email, parsed.data.email.toLowerCase()));
  if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
    allowed(conta, 10, janela); allowed(ip, 40, janela);
    res.status(401).json({ error: "E-mail ou senha incorretos" });
    return;
  }
  await ligarSocialPendente(req, res, user);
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
  if (!parsed.success || !enviadoPor(parsed.data.objectPath, userId)) {
    res.status(400).json({ error: "Foto inválida" });
    return;
  }
  const antiga = (await getUser(userId))?.photoUrl;
  const [user] = await db.update(usersTable).set({ photoUrl: parsed.data.objectPath }).where(eq(usersTable.id, userId)).returning();
  if (antiga !== parsed.data.objectPath) await apagaArquivos(antiga);
  await addNotification(userId, "Foto de perfil atualizada", "Sua foto de perfil foi atualizada com sucesso.", "profile");
  res.json(publicUser(user));
});

export const DEMO_DOMAIN = "@demo.elocrianca.app";
/** Família e frota fictícias existem só para gerar as telas das páginas de venda, na máquina de desenvolvimento. No ar, só conta real. */
export const DEMO_ON = process.env.ELO_DEMO === "1";
export async function clearDemo() {
  if (DEMO_ON) return;
  await db.delete(orgsTable).where(eq(orgsTable.isDemo, true));
  await db.delete(usersTable).where(like(usersTable.email, `%${DEMO_DOMAIN}`));
  await db.delete(vansTable).where(eq(vansTable.isDemo, true));
}
const demoSeeds = new Map<string, number[]>();

/**
 * Demonstração aberta pela página de vendas: cada visitante ganha a própria família de teste
 * (Rafael, com Lucas, Helena e Sofia), com o transporte andando de verdade pelas ruas de Salvador.
 * Famílias de demonstração com mais de 6 horas são apagadas.
 */
router.post("/demo/seed", async (req, res): Promise<void> => {
  if (!DEMO_ON) { res.status(404).json({ error: "Não encontrado" }); return; }
  const ip = req.ip ?? "?";
  const recent = (demoSeeds.get(ip) ?? []).filter((at) => Date.now() - at < 60 * 60 * 1000);
  if (recent.length >= 30) {
    res.status(429).json({ error: "Muitas demonstrações seguidas. Tente de novo em alguns minutos." });
    return;
  }
  demoSeeds.set(ip, [...recent, Date.now()]);
  if (demoSeeds.size > 5000) demoSeeds.clear();

  const stale = new Date(Date.now() - 6 * 60 * 60 * 1000);
  await db.delete(usersTable).where(and(like(usersTable.email, `%${DEMO_DOMAIN}`), lt(usersTable.createdAt, stale)));
  await db.delete(vansTable).where(and(eq(vansTable.isDemo, true), isNull(vansTable.createdBy)));

  const [user] = await db.insert(usersTable).values({
    name: "Rafael",
    email: `demo-${randomBytes(6).toString("hex")}${DEMO_DOMAIN}`,
    phone: "(71) 99999-0000",
    passwordHash: hashPassword(randomBytes(18).toString("hex")),
    role: "family",
  }).returning();
  const [van] = await db.insert(vansTable).values({ code: newVanCode(), driverName: "Seu João", driverPhotoUrl: "/demo/motorista.jpg", isDemo: true, createdBy: user.id }).returning();
  const school = DEMO_ROUTE[0];
  const home = DEMO_ROUTE[DEMO_ROUTE.length - 1];
  const places = { homeLat: home[0], homeLng: home[1], homeLabel: "Engenho Velho de Brotas", schoolLat: school[0], schoolLng: school[1], schoolLabel: "Escola · Graça" };
  const [lucas, helena, sofia] = await db.insert(childrenTable).values([
    { familyId: user.id, name: "Lucas", preferredName: "Lucas", bandCode: newBandCode(), birthDate: "2017-05-14", photoUrl: "/demo/lucas.jpg", accent: "sage", vanId: van.id, ...places },
    { familyId: user.id, name: "Helena", preferredName: "Helena", bandCode: newBandCode(), birthDate: "2019-02-02", photoUrl: "/demo/helena.jpg", accent: "peach", vanId: van.id, allergies: "Amendoim", notes: "Usa bombinha para asma. Fica no bolso da frente da mochila.", fichaTransport: true, fichaPhone: "71999990000", ...places },
    { familyId: user.id, name: "Sofia", preferredName: "Sofia", bandCode: newBandCode(), birthDate: "2015-08-21", photoUrl: "/demo/sofia.jpg", accent: "lilac", vanId: van.id, ...places },
  ]).returning();

  // Documento de exemplo: a liberação do colégio da Helena, liberada para o transporte e a escola.
  try {
    const id = randomUUID();
    await objectStorage.saveUpload(id, demoReleasePdf(helena.name), "application/pdf");
    await db.insert(childDocumentsTable).values({ childId: helena.id, name: "Liberação do colégio", objectPath: `/objects/${id}`, contentType: "application/pdf", size: demoReleasePdf(helena.name).length, forTransport: true, forSchool: true });
  } catch (error) {
    req.log.warn({ err: error }, "Documento de exemplo não pôde ser criado");
  }

  const { date } = brTime();
  const realMin = (() => { const [h, m] = brTime().time.split(":").map(Number); return h * 60 + m; })();
  // Fora do horário escolar a demonstração mostra uma manhã (07:20) ou uma tarde (17:40) típica.
  const nowMin = realMin >= 6 * 60 + 50 && realMin <= 19 * 60 + 30 ? realMin : realMin < 12 * 60 ? 7 * 60 + 20 : 17 * 60 + 40;
  const at = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
  const morning = nowMin < 12 * 60;
  const reads: { childId: number; title: string; description: string; min: number }[] = [];
  for (const [kid, lag] of [[lucas, 9], [helena, 8]] as const) {
    if (!morning) {
      reads.push({ childId: kid.id, title: "Embarcou no transporte", description: "Pulseira lida em casa · Engenho Velho de Brotas", min: 6 * 60 + 38 + (lag - 8) });
      reads.push({ childId: kid.id, title: "Desembarcou do transporte", description: "Pulseira lida na escola · Graça", min: 7 * 60 + 2 + (lag - 8) });
    }
    reads.push({ childId: kid.id, title: "Embarcou no transporte", description: morning ? "Pulseira lida em casa · Engenho Velho de Brotas" : "Pulseira lida na saída da escola", min: nowMin - lag });
  }
  // Sofia vai com a van, mas hoje não usa este trajeto: mostra o "Hoje não vai" como o pai e o motorista veem.
  if (!morning) {
    reads.push({ childId: sofia.id, title: "Embarcou no transporte", description: "Pulseira lida em casa · Engenho Velho de Brotas", min: 6 * 60 + 41 });
    reads.push({ childId: sofia.id, title: "Desembarcou do transporte", description: "Pulseira lida na escola · Graça", min: 7 * 60 + 4 });
  }
  await db.insert(absencesTable).values({ childId: sofia.id, date, period: morning ? "dia" : "volta", note: "Consulta médica", byName: "Rafael", seenAt: new Date() });
  const valid = reads.filter((r) => r.min >= 0).sort((a, b) => a.min - b.min);
  if (valid.length) {
    await db.insert(routinesTable).values(valid.map((r, i) => ({ childId: r.childId, title: r.title, description: r.description, date, time: at(r.min), category: "transport", status: "confirmed", place: "Pulseira ELO", createdAt: new Date(Date.now() - (valid.length - i) * 1000) })));
  }
  for (const r of valid.filter((item) => item.min >= nowMin - 40).sort((a, b) => a.min - b.min)) {
    const kid = [lucas, helena, sofia].find((k) => k.id === r.childId)!;
    await addNotification(user.id, `${kid.name} ${r.title.charAt(0).toLowerCase()}${r.title.slice(1)}`, `${r.description} · ${at(r.min)}.`, "trip");
  }
  await createSession(user.id, res);
  res.json(publicUser(user));
});

/* ------------- Transporte de demonstração: anda sozinho pelo trajeto real ------------- */
const DEMO_LOOP = 10 * 60 * 1000;
const demoSteps = (() => {
  const acc = [0];
  for (let i = 1; i < DEMO_ROUTE.length; i++) acc.push(acc[i - 1] + meters(DEMO_ROUTE[i - 1], DEMO_ROUTE[i]));
  return acc;
})();

export function demoLive(van: typeof vansTable.$inferSelect) {
  const morning = Number(brTime().time.slice(0, 2)) < 12;
  const total = demoSteps[demoSteps.length - 1];
  // Frota de demonstração: cada veículo num ponto do caminho.
  const t = ((Date.now() + (van.orgId ? (van.id % 3) * (DEMO_LOOP / 3) : 0)) % DEMO_LOOP) / DEMO_LOOP;
  const d = (0.04 + t * 0.9) * total;
  // De manhã o caminho é de casa para a escola (o trajeto ao contrário).
  const along = morning ? total - d : d;
  let i = 0;
  while (i < demoSteps.length - 2 && demoSteps[i + 1] < along) i++;
  const f = (along - demoSteps[i]) / Math.max(1, demoSteps[i + 1] - demoSteps[i]);
  const a = DEMO_ROUTE[i];
  const b = DEMO_ROUTE[i + 1];
  const here: Point = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
  const behind = morning ? [...DEMO_ROUTE.slice(i + 1)].reverse() : DEMO_ROUTE.slice(0, i + 1);
  const ahead = morning ? [...DEMO_ROUTE.slice(0, i + 1)].reverse() : DEMO_ROUTE.slice(i + 1);
  const next = ahead[0] ?? here;
  const heading = (Math.atan2((next[1] - here[1]) * Math.cos((here[0] * Math.PI) / 180), next[0] - here[0]) * 180) / Math.PI;
  const trail = [...behind, here] as Point[];
  const coords = [here, ...ahead] as Point[];
  const distance = Math.round(total - d);
  return {
    van: { ...van, lat: here[0], lng: here[1], heading: (heading + 360) % 360, speed: 8.5 + 2.5 * Math.sin(t * 60), locationAt: new Date(), trail },
    route: { kind: "live" as const, to: morning ? ("school" as const) : ("home" as const), pickup: false, coords, distance },
  };
}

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

/** A conta nasceu pelo convite do motorista ou da escola: a criança já entra ligada a quem convidou. */
async function ligaConvite(child: typeof childrenTable.$inferSelect) {
  const [dono] = await db.select({ convite: usersTable.convite }).from(usersTable).where(eq(usersTable.id, child.familyId));
  if (!dono?.convite) return;
  const irmaos = await db.select({ van: childrenTable.vanId, escola: childrenTable.schoolId }).from(childrenTable).where(and(eq(childrenTable.familyId, child.familyId), ne(childrenTable.id, child.id)));
  const van = await vanDoConvite(dono.convite);
  // Irmão cadastrado depois só segue o convite se a família ainda está com quem convidou.
  if (van) { if (irmaos.length && !irmaos.some((k) => k.van === van.id)) return; await db.update(childrenTable).set({ vanId: van.id }).where(eq(childrenTable.id, child.id)); return; }
  const [org] = await db.select().from(orgsTable).where(and(eq(orgsTable.code, dono.convite), eq(orgsTable.kind, "escola"), eq(orgsTable.active, true)));
  if (org && (!irmaos.length || irmaos.some((k) => k.escola === org.id))) await db.update(childrenTable).set({ schoolId: org.id, ...(org.lat != null ? { schoolLat: org.lat, schoolLng: org.lng, schoolLabel: org.name } : {}) }).where(eq(childrenTable.id, child.id));
}
router.post("/children", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res);
  if (!userId) return;
  const parsed = CreateChildBody.safeParse(req.body);
  if (!parsed.success || (parsed.data.photoUrl && !enviadoPor(parsed.data.photoUrl, userId))) { res.status(400).json({ error: "Informe nome e data de nascimento" }); return; }
  const [child] = await db.insert(childrenTable).values({ familyId: await familyOwnerId(userId), name: parsed.data.name, preferredName: parsed.data.preferredName || null, birthDate: parsed.data.birthDate.toISOString().slice(0, 10), photoUrl: parsed.data.photoUrl || null, allergies: parsed.data.allergies || null, notes: parsed.data.notes || null, accent: "sage", bandCode: newBandCode() }).returning();
  await ligaConvite(child);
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
  res.json({ id: child.id, name: child.name, preferredName: child.preferredName, birthDate: child.birthDate, photoUrl: child.photoUrl, allergies: child.allergies, notes: child.notes, status: "Em acompanhamento", nextEvent: routines[0]?.title ?? null, accent: child.accent, contacts, care, routines: await withResponsibleName(routines), reminders, authorizedPeople, documents: (await getUser(userId))?.role === "caregiver" ? [] : documents.map((document) => ({ ...document, url: objectUrl(document.objectPath) })) });
});

router.patch("/children/:childId", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const params = UpdateChildParams.safeParse({ childId: idParam(req.params.childId) });
  const parsed = UpdateChildBody.safeParse(req.body);
  if (!params.success || !parsed.success) { res.status(400).json({ error: "Dados inválidos" }); return; }
  const child = await ownedChild(params.data.childId, userId);
  if (!child) { res.status(404).json({ error: "Criança não encontrada" }); return; }
  const [updated] = await db.update(childrenTable).set({ ...parsed.data, birthDate: parsed.data.birthDate ? parsed.data.birthDate.toISOString().slice(0, 10) : undefined, ...(["preferredName", "allergies", "notes"] as const).reduce((so, k) => (parsed.data[k] === undefined ? so : { ...so, [k]: parsed.data[k] || null }), {}) }).where(eq(childrenTable.id, child.id)).returning();
  await addNotification(userId, "Perfil atualizado", `As informações de ${updated.preferredName || updated.name} foram atualizadas.`, "child");
  res.json({ id: updated.id, name: updated.name, preferredName: updated.preferredName, birthDate: updated.birthDate, photoUrl: updated.photoUrl, allergies: updated.allergies, notes: updated.notes, status: "Em acompanhamento", nextEvent: null, accent: updated.accent });
});

router.delete("/children/:childId", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const params = DeleteChildParams.safeParse({ childId: idParam(req.params.childId) });
  if (!params.success || !(await ownedChild(params.data.childId, userId))) { res.status(404).json({ error: "Criança não encontrada" }); return; }
  const child = await ownedChild(params.data.childId, userId);
  const papeis = await db.select({ p: childDocumentsTable.objectPath }).from(childDocumentsTable).where(eq(childDocumentsTable.childId, params.data.childId));
  await guardaEmbarques([params.data.childId]);
  await db.delete(childrenTable).where(eq(childrenTable.id, params.data.childId));
  await apagaArquivos(child?.photoUrl, ...papeis.map((d) => d.p));
  await addNotification(userId, "Perfil removido", `${child?.preferredName || child?.name || "A criança"} foi removida do seu círculo de cuidado.`, "child");
  res.sendStatus(204);
});

router.post("/children/:childId/photo", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res);
  if (!userId) return;
  const params = UpdateChildPhotoParams.safeParse({ childId: idParam(req.params.childId) });
  const parsed = UpdateChildPhotoBody.safeParse(req.body);
  if (!params.success || !parsed.success || !enviadoPor(parsed.data.objectPath, userId)) {
    res.status(400).json({ error: "Foto inválida" });
    return;
  }
  const child = await ownedChild(params.data.childId, userId);
  if (!child) {
    res.status(404).json({ error: "Criança não encontrada" });
    return;
  }
  const [updated] = await db.update(childrenTable).set({ photoUrl: parsed.data.objectPath }).where(eq(childrenTable.id, child.id)).returning();
  if (child.photoUrl !== parsed.data.objectPath) await apagaArquivos(child.photoUrl);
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
  if (!params.success || !parsed.success || !enviadoPor(parsed.data.objectPath, userId) || parsed.data.size > 15 * 1024 * 1024) {
    res.status(400).json({ error: "Documento inválido" });
    return;
  }
  if (!(await ownedChild(params.data.childId, userId))) {
    res.status(404).json({ error: "Criança não encontrada" });
    return;
  }
  const [document] = await db.insert(childDocumentsTable).values({ childId: params.data.childId, ...parsed.data, forTransport: req.body?.forTransport === true, forSchool: req.body?.forSchool === true, onCard: req.body?.onCard === true }).returning();
  const child = await ownedChild(params.data.childId, userId);
  await addNotification(userId, "Documento adicionado", `${document.name} foi salvo nos documentos de ${child?.preferredName || child?.name || "a criança"}.`, "document");
  res.status(201).json({ ...document, url: objectUrl(document.objectPath) });
});

/** Os pais escolhem quem mais pode abrir o documento: o transporte e/ou a escola. */
router.patch("/children/:childId/documents/:documentId", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res);
  if (!userId) return;
  const childId = Number(idParam(req.params.childId));
  const documentId = Number(idParam(req.params.documentId));
  if (!Number.isInteger(childId) || !Number.isInteger(documentId) || !(await ownedChild(childId, userId))) {
    res.status(404).json({ error: "Documento não encontrado" });
    return;
  }
  const set: { forTransport?: boolean; forSchool?: boolean; onCard?: boolean } = {};
  if (typeof req.body?.forTransport === "boolean") set.forTransport = req.body.forTransport;
  if (typeof req.body?.forSchool === "boolean") set.forSchool = req.body.forSchool;
  if (typeof req.body?.onCard === "boolean") set.onCard = req.body.onCard;
  if (!Object.keys(set).length) {
    res.status(400).json({ error: "Nada para alterar" });
    return;
  }
  const [document] = await db.update(childDocumentsTable).set(set).where(and(eq(childDocumentsTable.id, documentId), eq(childDocumentsTable.childId, childId))).returning();
  if (!document) {
    res.status(404).json({ error: "Documento não encontrado" });
    return;
  }
  res.json({ ...document, url: objectUrl(document.objectPath) });
});

export async function sendDocument(req: Request, res: Response, document: typeof childDocumentsTable.$inferSelect): Promise<void> {
  try {
    const object = await objectStorage.openObjectEntity(document.objectPath);
    const abre = tipoSeguro(res, object.contentType);
    res.setHeader("Content-Length", object.size);
    res.setHeader("Content-Disposition", `${abre ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(document.name)}`);
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    object.stream.pipe(res);
  } catch (error) {
    req.log.warn({ err: error, documentId: document.id }, "Documento não pôde ser aberto");
    res.status(404).json({ error: "Arquivo não encontrado" });
  }
}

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
  res.cookie(accessCookie(share.id), provaDoTelefone(share, parsed.data.phone), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 60 * 60 * 1000 });
  await addLog(share.id, "phone_verified", share.recipientName, "Telefone confirmado para este acesso.");
  res.json(await accessPayload({ ...share, verifiedPhone: parsed.data.phone }));
});

/** A escola (ou quem recebeu o acesso) abre os documentos que os pais marcaram, depois de confirmar o telefone. */
router.get("/access/:token/documents/:documentId", async (req, res): Promise<void> => {
  const params = GetAccessParams.safeParse({ token: idParam(req.params.token) });
  const documentId = Number(idParam(req.params.documentId));
  if (!params.success || !Number.isInteger(documentId)) { res.status(404).json({ error: "Documento não encontrado" }); return; }
  const context = await accessContext(params.data.token);
  if (context.reason !== "ok" || !context.share) { accessError(res, context.reason); return; }
  const share = context.share;
  if (!telefoneConfirmado(req, share)) { res.status(401).json({ error: "Confirme o telefone antes de continuar" }); return; }
  const [allowed] = await db.select({ id: permissionsTable.id }).from(permissionsTable).where(and(eq(permissionsTable.shareId, share.id), eq(permissionsTable.category, "documents"), eq(permissionsTable.allowed, true)));
  const [document] = allowed
    ? await db.select().from(childDocumentsTable).where(and(eq(childDocumentsTable.id, documentId), eq(childDocumentsTable.childId, share.childId), eq(childDocumentsTable.forSchool, true)))
    : [];
  if (!document) { res.status(404).json({ error: "Documento não encontrado" }); return; }
  await addLog(share.id, "document_opened", share.recipientName, `${share.recipientName} abriu ${document.name}.`);
  await sendDocument(req, res, document);
});

/**
 * Saída da escola pela pulseira: quem recebeu o acesso (com a permissão "exit") encosta o celular
 * na pulseira, o código precisa ser o desta criança, e os pais são avisados na hora.
 */
router.post("/access/:token/exit", async (req, res): Promise<void> => {
  const params = GetAccessParams.safeParse({ token: idParam(req.params.token) });
  if (!params.success) { res.status(400).json({ error: "Link inválido" }); return; }
  const context = await accessContext(params.data.token);
  if (context.reason !== "ok" || !context.share) { accessError(res, context.reason); return; }
  const share = context.share;
  if (!telefoneConfirmado(req, share)) { res.status(401).json({ error: "Confirme o telefone antes de continuar" }); return; }
  const [allowed] = await db.select({ id: permissionsTable.id }).from(permissionsTable).where(and(eq(permissionsTable.shareId, share.id), eq(permissionsTable.category, "exit"), eq(permissionsTable.allowed, true)));
  if (!allowed) { res.status(403).json({ error: "Os pais não liberaram o registro de saída neste acesso" }); return; }
  const code = parseBandCode(req.body?.code);
  const [child] = await db.select().from(childrenTable).where(eq(childrenTable.id, share.childId));
  if (!child) { res.status(404).json({ error: "Criança não encontrada" }); return; }
  if (!code || code !== child.bandCode) { res.status(409).json({ error: `Esta pulseira não é de ${child.preferredName || child.name}` }); return; }
  const pickedUpBy = typeof req.body?.pickedUpBy === "string" ? req.body.pickedUpBy.trim().slice(0, 80) : "";
  const { date, time } = brTime();
  const label = child.preferredName || child.name;
  await db.insert(routinesTable).values({ childId: child.id, title: "Saiu da escola", description: `Pulseira lida por ${share.recipientName}${pickedUpBy ? ` · com ${pickedUpBy}` : ""}`, date, time, category: "school", status: "confirmed", place: "Escola" });
  await addLog(share.id, "school_exit", share.recipientName, `${share.recipientName} registrou a saída de ${label} às ${time}${pickedUpBy ? `, com ${pickedUpBy}` : ""}.`);
  await addNotification(child.familyId, `${label} saiu da escola`, `Registrado às ${time} por ${share.recipientName}${pickedUpBy ? `. Saiu com ${pickedUpBy}.` : "."}`, "trip");
  res.json({ ok: true, name: label, time, photoUrl: child.photoUrl, pickedUpBy: pickedUpBy || null });
});

router.post("/access/:token/confirm", async (req, res): Promise<void> => {
  const params = GetAccessParams.safeParse({ token: idParam(req.params.token) });
  const parsed = ConfirmAccessBody.safeParse(req.body);
  if (!params.success || !parsed.success) { res.status(400).json({ error: "Confirmação inválida" }); return; }
  const context = await accessContext(params.data.token);
  if (context.reason !== "ok" || !context.share) { accessError(res, context.reason); return; }
  const share = context.share;
  const phone = telefoneConfirmado(req, share);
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
  if (!telefoneConfirmado(req, share)) { res.status(401).json({ error: "Confirme o telefone antes de continuar" }); return; }
  const [incident] = await db.insert(confirmationsTable).values({ shareId: share.id, relatedItemId: null, recipientPhone: share.verifiedPhone ?? share.recipientPhone, type: "incident" }).returning();
  await addLog(share.id, "incident_reported", share.recipientName, `Ocorrência comunicada: ${parsed.data.message}`);
  await addNotification(share.ownerId, "Ocorrência comunicada", `${share.recipientName} comunicou uma ocorrência.`, "incident");
  res.status(201).json({ id: incident.id, message: "Ocorrência enviada à família.", confirmedAt: incident.confirmedAt });
});

router.get("/notifications", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  await materializeDueReminderNotifications(userId);
  const items = await db.select().from(notificationsTable).where(eq(notificationsTable.userId, userId)).orderBy(desc(notificationsTable.createdAt)).limit(100);
  res.json(items);
});

router.post("/notifications/:notificationId/read", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const notificationId = Number(idParam(req.params.notificationId));
  if (!Number.isFinite(notificationId)) { res.status(400).json({ error: "Notificação inválida" }); return; }
  await db.update(notificationsTable).set({ read: true }).where(and(eq(notificationsTable.id, notificationId), eq(notificationsTable.userId, userId)));
  res.sendStatus(204);
});

router.post("/notifications/read-all", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res);
  if (!userId) return;
  await db.update(notificationsTable).set({ read: true }).where(eq(notificationsTable.userId, userId));
  res.sendStatus(204);
});

// ---------------------------------------------------------------------------
// Vans: trajeto em tempo real (app dos pais) e app do motorista (sem login)
// ---------------------------------------------------------------------------
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function newVanCode(): string {
  return Array.from({ length: 6 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");
}
export function newBandCode(): string {
  return Array.from({ length: 8 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");
}
/** Lê o código da pulseira em qualquer texto de QR ("ELO-AB12CD34", um link que termina no código ou só o código). */
/** PDF simples (uma página) para a demonstração: liberação do colégio. */
function demoReleasePdf(childName: string): Buffer {
  const esc = (t: string) => t.replace(/[\\()]/g, (c) => `\\${c}`);
  const lines: [number, number, number, string][] = [
    [72, 760, 20, "Liberação do colégio"],
    [72, 728, 12, "Documento de exemplo · ELO Criança"],
    [72, 680, 12, `Autorizo ${childName} a sair do colégio com o transporte escolar`],
    [72, 662, 12, "cadastrado no app ELO, nos dias letivos deste ano."],
    [72, 610, 12, "Responsável: Família Demonstração"],
    [72, 592, 12, "Assinatura: ______________________________"],
  ];
  const content = lines.map(([x, y, size, text]) => `BT /F1 ${size} Tf ${x} ${y} Td (${esc(text)}) Tj ET`).join("\n");
  const body = Buffer.from(content, "latin1");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
    `<< /Length ${body.length} >>\nstream\n${content}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((obj, i) => { offsets.push(Buffer.byteLength(pdf, "latin1")); pdf += `${i + 1} 0 obj\n${obj}\nendobj\n`; });
  const xref = Buffer.byteLength(pdf, "latin1");
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(pdf, "latin1");
}

export function parseBandCode(raw: unknown): string | null {
  const text = String(raw ?? "").toUpperCase();
  const hits = text.match(/[A-Z0-9]{8}/g);
  return hits ? hits[hits.length - 1] : null;
}
/** Foto enviada pelo motorista: sai pelo endereço do crachá (só a foto dele). */
export const driverPhotoUrl = (van: typeof vansTable.$inferSelect) => van.driverPhotoUrl?.startsWith("/objects/") ? (van.badgeCode ? `/api/cracha/${van.badgeCode}/foto?v=${van.driverPhotoUrl.slice(-8)}` : null) : van.driverPhotoUrl;
/** Conta verificada: o rosto do motorista e o veículo foram conferidos pelo ELO. */
export const contaVerificada = (van: { verifiedAt: Date | null; veiculoVerificadoEm: Date | null }) => !!van.verifiedAt && !!van.veiculoVerificadoEm;
/** O veículo sem dizer onde está nem por onde passou. */
export const semLugar = <T extends typeof vansTable.$inferSelect>(van: T): T => ({ ...van, lat: null, lng: null, heading: null, speed: null, locationAt: null, trail: [] });
function publicVan(van: typeof vansTable.$inferSelect) {
  return {
    code: van.code,
    driverName: van.driverName,
    driverPhotoUrl: driverPhotoUrl(van),
    tipo: van.tipo, cor: van.cor, plate: van.plate, model: van.model,
    verified: contaVerificada(van), cracha: van.badgeCode,
    lat: van.lat,
    lng: van.lng,
    heading: van.heading,
    speed: van.speed,
    locationAt: van.locationAt,
    trail: Array.isArray(van.trail) ? van.trail : [],
    /** Trajeto ligado e ainda na garagem: a família sabe disso, sem o lugar. */
    naGaragem: naGaragem(van), saiuEm: van.locationAt && !naGaragem(van) ? van.saiuEm : null,
  };
}
/** Como a família vê o veículo: na garagem, a posição fica de fora (é a casa do motorista) e a hora do sinal continua. */
export const paraFamilia = <T extends typeof vansTable.$inferSelect>(van: T): T => (naGaragem(van) ? { ...semLugar(van), locationAt: van.locationAt } : van);
export function brTime(date = new Date()): { date: string; time: string } {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bahia", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "00";
  return { date: `${get("year")}-${get("month")}-${get("day")}`, time: `${get("hour")}:${get("minute")}` };
}
export async function vanByCode(raw: unknown) {
  const code = String(raw ?? "").trim().toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(code)) return undefined;
  const [van] = await db.select().from(vansTable).where(eq(vansTable.code, code));
  return van && comTrajeto(van);
}

export const newDriverKey = () => randomBytes(9).toString("base64url");
/** O celular é mesmo o do motorista? (chave que veio no link ou no QR Code do painel) */
export function driverKeyOk(req: Request, van: typeof vansTable.$inferSelect) {
  if (van.isDemo) return true;
  const given = String(req.get("x-driver-key") ?? req.query.k ?? "");
  return !!van.driverKey && given.length === van.driverKey.length && timingSafeEqual(Buffer.from(given), Buffer.from(van.driverKey));
}
export type DriverAccess = { role: "driver" | "helper"; name: string };
/** Quem está usando o app do transporte: o motorista ou um auxiliar ativo. Só o código da van não dá acesso. */
export async function driverAccess(req: Request, van: typeof vansTable.$inferSelect): Promise<DriverAccess | null> {
  const given = String(req.get("x-driver-key") ?? req.query.k ?? "");
  const [helper] = !given ? [] : await db.select().from(vanHelpersTable).where(and(eq(vanHelpersTable.key, given), eq(vanHelpersTable.vanId, van.id), eq(vanHelpersTable.active, true)));
  // Na demonstração qualquer um entra como motorista; o auxiliar continua entrando como auxiliar.
  if (!helper) return van.isDemo || driverKeyOk(req, van) ? { role: "driver", name: van.driverName } : null;
  if (!helper.lastSeenAt || Date.now() - helper.lastSeenAt.getTime() > 60_000) await db.update(vanHelpersTable).set({ lastSeenAt: new Date() }).where(eq(vanHelpersTable.id, helper.id));
  return { role: "helper", name: helper.name };
}
/** O que o auxiliar pode fazer. O resto (ganhos, kit, auxiliares, GPS, encerrar) é do motorista. */
const HELPER_PATHS = /^\/(scan|events|rota|ocorrencias|guardados|pedidos|documents|criancas)(\/|$)/;
router.use("/driver/:code", async (req, res, next) => {
  if (req.path === "/") { next(); return; }
  const van = await vanByCode(req.params.code);
  if (!van) { res.status(404).json({ error: "Van não encontrada" }); return; }
  const access = await driverAccess(req, van);
  if (!access) { res.status(403).json({ error: "Abra o app do transporte pelo QR Code ou pelo link do motorista" }); return; }
  if (access.role === "helper" && !HELPER_PATHS.test(req.path)) { res.status(403).json({ error: "Só o motorista pode fazer isso" }); return; }
  res.locals.access = access;
  next();
});

/** Escola com endereço no painel: vale o endereço dela, que é o oficial. */
export async function withSchool<T extends typeof childrenTable.$inferSelect>(kids: T[]): Promise<(T & { escolaKey?: string })[]> {
  const ids = [...new Set(kids.map((kid) => kid.schoolId).filter((id): id is number => id !== null))], soltas = kids.filter((k) => !k.schoolId && k.schoolLat != null && k.schoolLng != null);
  if (!ids.length && !soltas.length) return kids;
  const orgs = ids.length ? await db.select().from(orgsTable).where(inArray(orgsTable.id, ids)) : [], por = new Map(orgs.map((org) => [org.id, org]));
  // Família que marcou o endereço sem o código da escola: é a mesma escola para a rota e para o horário. Os dados dela continuam só com ela.
  const lat = soltas.map((k) => k.schoolLat!), lng = soltas.map((k) => k.schoolLng!), m = 0.001;
  const perto = soltas.length ? await db.select().from(orgsTable).where(and(eq(orgsTable.kind, "escola"), eq(orgsTable.active, true), eq(orgsTable.isDemo, false), gte(orgsTable.lat, Math.min(...lat) - m), lte(orgsTable.lat, Math.max(...lat) + m), gte(orgsTable.lng, Math.min(...lng) - m), lte(orgsTable.lng, Math.max(...lng) + m))) : [];
  return kids.map((kid) => {
    const org = kid.schoolId ? por.get(kid.schoolId) : undefined;
    if (org?.lat != null && org.lng != null) return { ...kid, schoolLat: org.lat, schoolLng: org.lng, schoolLabel: org.name };
    if (kid.schoolId || kid.schoolLat == null || kid.schoolLng == null) return kid;
    const [ela] = perto.map((o) => ({ o, d: meters([kid.schoolLat!, kid.schoolLng!], [o.lat!, o.lng!]) })).filter((x) => x.d <= 90).sort((a, b) => a.d - b.d);
    return ela ? { ...kid, schoolLabel: ela.o.name, escolaKey: `o${ela.o.id}` } : kid;
  });
}

router.post("/vans", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res);
  if (!userId) return;
  const driverName = String(req.body?.driverName ?? "").trim().slice(0, 80);
  if (!driverName) {
    res.status(400).json({ error: "Informe o nome do motorista" });
    return;
  }
  const [van] = await db.insert(vansTable).values({ code: newVanCode(), driverName, createdBy: userId, driverKey: newDriverKey(), badgeCode: newBandCode() }).returning();
  // Quem cria o veículo recebe a chave para mandar ao motorista; os outros pais só têm o código.
  res.status(201).json({ ...publicVan(van), driverKey: van.driverKey });
});

router.get("/children/:childId/van", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res);
  if (!userId) return;
  const child = await ownedChild(Number(idParam(req.params.childId)), userId);
  if (!child) {
    res.status(404).json({ error: "Criança não encontrada" });
    return;
  }
  const [row] = child.vanId ? await db.select().from(vansTable).where(eq(vansTable.id, child.vanId)) : [], van = row && await comTrajeto(row);
  // A van está em outro trajeto, com outras crianças: a posição não é assunto desta família.
  const leitura = (await lastBandEvents([child.id])).get(child.id), comEla = aBordoAgora(leitura);
  if (van && !vaiAgora(van, child.id, comEla)) Object.assign(van, semLugar(van));
  // O caminho já feito passa na porta das outras famílias: aparece só a partir de onde esta criança embarcou.
  if (van && !van.isDemo) van.trail = comEla && Array.isArray(van.trail) ? desdeAli(van.trail as Point[], leitura!) : [];
  const [placed] = await withSchool([child]);
  const places = childPlaces(placed);
  if (van && naGaragem(van)) Object.assign(van, paraFamilia(van));
  // Conta nova: sem identidade conferida e pulseira paga, a família vê quem é o motorista, mas não onde ele está.
  const falta = van && !van.isDemo ? oQueFalta(await liberacaoRapida(child.familyId, [child]), child.id) : null;
  if (van && falta) Object.assign(van, semLugar(van));
  if (van?.isDemo) {
    const demo = demoLive(van);
    res.json({ van: publicVan(demo.van), places, route: demo.route });
    return;
  }
  // Trajeto aberto e nenhuma posição há mais de um minuto: a internet dele caiu. Mostra a rua do último sinal.
  const calado = !!van?.locationAt && van.lat != null && van.lng != null && Date.now() - van.locationAt.getTime() > 60_000;
  res.json({ van: van ? { ...publicVan(van), analise: await emConferencia(van), ultimaRua: calado ? await ruaDe(van.lat!, van.lng!) : null, nota: await notaPublica(van.id) } : null, falta, places, route: falta ? null : await tripRoute(child, van ?? null, places) });
});

/** O trecho do caminho a partir do embarque. Sem o lugar da leitura, não mostra nada. */
function desdeAli(trail: Point[], ev: { lat: number | null; lng: number | null }): Point[] {
  if (ev.lat == null || ev.lng == null || !trail.length) return [];
  const aqui: Point = [ev.lat, ev.lng]; let i = 0;
  for (let n = 1; n < trail.length; n++) if (meters(trail[n], aqui) <= meters(trail[i], aqui)) i = n;
  return meters(trail[i], aqui) > 400 ? [] : trail.slice(i);
}
type Place = { lat: number; lng: number; label: string };

function childPlaces(child: typeof childrenTable.$inferSelect) {
  const place = (lat: number | null, lng: number | null, label: string | null, fallback: string): Place | null =>
    lat == null || lng == null ? null : { lat, lng, label: label || fallback };
  return {
    home: place(child.homeLat, child.homeLng, child.homeLabel, "Casa"),
    school: place(child.schoolLat, child.schoolLng, child.schoolLabel, "Escola"),
  };
}

const routeCache = new Map<string, { at: number; value: { coords: Point[]; distance: number } | null }>();

/** Caminho pelas ruas entre dois pontos (OSRM), guardado por 1 min para não repetir a consulta. */
async function streetRoute(from: Point, to: Point) {
  const key = `${from[0].toFixed(4)},${from[1].toFixed(4)}>${to[0].toFixed(5)},${to[1].toFixed(5)}`;
  const hit = routeCache.get(key);
  if (hit && Date.now() - hit.at < 60_000) return hit.value;
  const result = await osrm(`/route/v1/driving/${from[1]},${from[0]};${to[1]},${to[0]}?overview=full&geometries=geojson`);
  const route = result?.code === "Ok" ? result.routes?.[0] : undefined;
  const value = route ? { coords: route.geometry.coordinates.map(([x, y]) => [y, x] as Point), distance: Math.round(route.distance) } : null;
  if (routeCache.size > 500) routeCache.clear();
  routeCache.set(key, { at: Date.now(), value });
  return value;
}

/**
 * Para onde o transporte vai agora: de manhã busca em casa e leva à escola; à tarde busca na escola e leva para casa.
 * Sem transporte ao vivo, mostra o caminho casa → escola.
 */
async function tripRoute(child: typeof childrenTable.$inferSelect, van: typeof vansTable.$inferSelect | null, places: { home: Place | null; school: Place | null }) {
  if (!places.home && !places.school) return null;
  const live = !!van?.locationAt && Date.now() - van.locationAt.getTime() < 10 * 60 * 1000 && van.lat != null && van.lng != null;
  if (!live) {
    if (!places.home || !places.school) return null;
    const plan = await streetRoute([places.home.lat, places.home.lng], [places.school.lat, places.school.lng]);
    return plan ? { kind: "plan" as const, to: "school" as const, ...plan } : null;
  }
  const ev = (await lastBandEvents([child.id])).get(child.id), last = ev && destaViagem(ev, van!) ? ev : undefined;
  const { ida } = sentidoDe(van!), onboard = last?.type === "board";
  const to: "home" | "school" | null = onboard ? (ida ? "school" : "home") : last ? null : (ida ? "home" : "school");
  const target = to ? places[to] : null;
  if (!to || !target) return null;
  const end = Array.isArray(van!.trail) && van!.trail.length ? van!.trail[van!.trail.length - 1] : [van!.lat!, van!.lng!] as Point;
  const ahead = await streetRoute(end, [target.lat, target.lng]);
  return ahead ? { kind: "live" as const, to, pickup: !onboard, ...ahead } : null;
}

router.put("/children/:childId/places", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res);
  if (!userId) return;
  const child = await ownedChild(Number(idParam(req.params.childId)), userId);
  if (!child) {
    res.status(404).json({ error: "Criança não encontrada" });
    return;
  }
  const kind = req.body?.kind;
  if (kind !== "home" && kind !== "school") {
    res.status(400).json({ error: "Escolha casa ou escola" });
    return;
  }
  const lat = typeof req.body?.lat === "number" ? req.body.lat : null;
  const lng = typeof req.body?.lng === "number" ? req.body.lng : null;
  const clear = req.body?.clear === true;
  if (!clear && (lat === null || lng === null || Math.abs(lat) > 90 || Math.abs(lng) > 180)) {
    res.status(400).json({ error: "Endereço inválido" });
    return;
  }
  const label = clear ? null : (typeof req.body?.label === "string" ? req.body.label.trim().slice(0, 160) : "") || null;
  const values = kind === "home"
    ? { homeLat: clear ? null : lat, homeLng: clear ? null : lng, homeLabel: label }
    : { schoolLat: clear ? null : lat, schoolLng: clear ? null : lng, schoolLabel: label };
  const [updated] = await db.update(childrenTable).set(values).where(eq(childrenTable.id, child.id)).returning();
  res.json({ places: childPlaces(updated) });
});

/** Busca de endereço enquanto a pessoa digita. `perto=lat,lng` traz primeiro o que está por ali. */
router.get("/geocode", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res);
  if (!userId) return;
  await geocode(req, res);
});
/** Endereço de um ponto do mapa ("usar minha localização"). */
router.get("/geocode/ponto", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res);
  if (!userId) return;
  const lat = Number(req.query.lat), lng = Number(req.query.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) { res.status(400).json({ error: "Ponto inválido" }); return; }
  res.json(await enderecoDoPonto(lat, lng));
});
/** Usada também no painel da escola. */
export async function geocode(req: Request, res: Response): Promise<void> {
  const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 200) : "";
  if (q.length < 3) { res.json([]); return; }
  const [lat, lng] = String(req.query.perto ?? "").split(",").map(Number);
  try { res.json(await buscarEndereco(q, Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : undefined)); }
  catch { res.status(502).json({ error: "Busca de endereço indisponível agora" }); }
}

router.put("/children/:childId/van", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res);
  if (!userId) return;
  const child = await ownedChild(Number(idParam(req.params.childId)), userId);
  if (!child) {
    res.status(404).json({ error: "Criança não encontrada" });
    return;
  }
  // Com a criança na van, quem está com ela não pode sumir da lista: troca só depois que descer.
  if (child.vanId && aBordoAgora((await lastBandEvents([child.id])).get(child.id))) {
    res.status(409).json({ error: `${child.preferredName || child.name} está a bordo agora. Troque depois que descer.` });
    return;
  }
  if (req.body?.code === null) {
    await db.update(childrenTable).set({ vanId: null }).where(eq(childrenTable.id, child.id));
    if (child.vanId) await tiraDosTrajetos(child.vanId, child.id);
    res.json({ van: null });
    return;
  }
  const van = await vanDoConvite(req.body?.code);
  if (!van) {
    res.status(404).json({ error: "Código do transporte não encontrado" });
    return;
  }
  await db.update(childrenTable).set({ vanId: van.id }).where(eq(childrenTable.id, child.id));
  if (child.vanId && child.vanId !== van.id) await tiraDosTrajetos(child.vanId, child.id);
  res.json({ van: publicVan(semLugar(van)) });
});

/** Leitura da pulseira (NFC ou QR). As antigas foram gravadas como "Pulseira bipada pelo motorista". */
export const BAND_READ = "Pulseira lida pelo motorista";
export const BAND_READS = [BAND_READ, "Pulseira bipada pelo motorista"];

type Kid = typeof childrenTable.$inferSelect & { escolaKey?: string };
/** Último embarque/desembarque de hoje de cada criança (para o motorista ver quem está a bordo). */
type VanRow = typeof vansTable.$inferSelect;
/**
 * Ida ou volta: vale o que o motorista escolheu (ou o que o primeiro embarque mostrou) enquanto o trajeto é o mesmo.
 * Turno que entra ou sai no meio do dia não combina com "manhã é ida". Sem escolha recente, vale a hora.
 */
export function sentidoDe(van: VanViva) {
  if (van.trajeto) { const ida = van.trajeto.sentido === "ida"; return { ida, desde: van.trajetoDesde ?? null, periodo: ida ? "manha" as const : "tarde" as const }; }
  const morning = Number(brTime().time.slice(0, 2)) < 12, at = van.sentidoAt;
  const live = !!van.locationAt && Date.now() - van.locationAt.getTime() < 30 * 60_000;
  const holds = !van.isDemo && !!van.sentido && !!at && Date.now() - at.getTime() < 4 * 3600_000 && (live || (Number(brTime(at).time.slice(0, 2)) < 12) === morning);
  const ida = holds ? van.sentido === "ida" : morning;
  return { ida, desde: holds ? at : null, periodo: ida ? "manha" as const : "tarde" as const };
}
/** Guarda o sentido. Repetir o mesmo não recomeça a viagem: quem já desceu continua fora da rota. */
export async function guardaSentido(van: VanViva, sentido: "ida" | "volta", at = new Date()) {
  const now = sentidoDe(van);
  if (van.isDemo || van.trajeto || (now.desde && van.sentido === sentido)) return;
  van.sentido = sentido; van.sentidoAt = at;
  await db.update(vansTable).set({ sentido, sentidoAt: at }).where(eq(vansTable.id, van.id));
}
/** A leitura é da viagem de agora? */
export function destaViagem(ev: { type: "board" | "alight"; time: string; at: Date }, van: VanViva) {
  const { desde } = sentidoDe(van);
  // Embarque esquecido, sem descida, é da viagem que já acabou: não vale para a volta.
  return ev.type === "board" && aBordoAgora(ev) || (desde ? ev.at >= desde : (Number(ev.time.slice(0, 2)) < 12) === (Number(brTime().time.slice(0, 2)) < 12));
}
/** Primeira criança a embarcar mostra o sentido: na porta da escola é volta, na porta de casa é ida. */
async function sentidoPeloEmbarque(van: VanViva, child: Kid) {
  if (van.isDemo || van.lat == null || van.lng == null || !van.locationAt || Date.now() - van.locationAt.getTime() > 3 * 60_000) return;
  const [kid] = await withSchool([child]);
  if (kid.homeLat == null || kid.homeLng == null || kid.schoolLat == null || kid.schoolLng == null || (await stillOnboard(van.id)).length) return;
  const here: Point = [van.lat, van.lng], home = meters(here, [kid.homeLat, kid.homeLng]), school = meters(here, [kid.schoolLat, kid.schoolLng]);
  if (school <= 250 && home > 500) await guardaSentido(van, "volta"); else if (home <= 150 && school > 500) await guardaSentido(van, "ida");
}

/** Aula à noite: o embarque sem descida continua valendo depois da meia-noite, por até 6 horas. */
const VIRA_MS = 6 * 3600_000;
type Leitura = { id: number; type: "board" | "alight"; time: string; at: Date; lat: number | null; lng: number | null };
export async function lastBandEvents(ids: number[]) {
  const out = new Map<number, Leitura>();
  if (!ids.length) return out;
  const hoje = brTime().date, vistas = new Set<number>();
  for (const row of await leiturasDe(ids, or(eq(routinesTable.date, hoje), gt(routinesTable.createdAt, new Date(Date.now() - VIRA_MS)))!)) {
    if (vistas.has(row.childId)) continue;
    vistas.add(row.childId);
    if (row.date === hoje || row.title.startsWith("Embarcou")) out.set(row.childId, comoLeitura(row));
  }
  return out;
}
const comoLeitura = (row: typeof routinesTable.$inferSelect): Leitura => ({ id: row.id, type: row.title.startsWith("Embarcou") ? "board" : "alight", time: row.time, at: row.createdAt, lat: row.lat, lng: row.lng });
/** Embarques e descidas, da mais nova para a mais antiga. */
const leiturasDe = (ids: number[], quando: SQL) => db.select().from(routinesTable)
  .where(and(inArray(routinesTable.childId, ids), eq(routinesTable.category, "transport"), or(like(routinesTable.title, "Embarcou%"), like(routinesTable.title, "Desembarcou%")), quando))
  .orderBy(desc(routinesTable.createdAt), desc(routinesTable.id));
/**
 * Leitura feita sem internet que chegou depois de outra mais nova (motorista sem sinal e auxiliar com sinal).
 * Entra no lugar dela na ordem do dia; se a mais nova tinha virado "embarcou" por falta desta, ela passa a ser a descida.
 */
async function encaixaAtrasada(child: Kid, van: VanViva, at: Date, pedido: "board" | "alight" | null, source: "band" | "manual", byName: string) {
  const todas = (await leiturasDe([child.id], gt(routinesTable.createdAt, new Date(at.getTime() - ESQUECIDO_MS)))).map(comoLeitura).reverse(), t = at.getTime();
  const igual = todas.find((x) => Math.abs(x.at.getTime() - t) < 90_000);
  if (igual) return { type: igual.type, time: igual.time, repeated: true };
  const antes = todas.filter((x) => x.at.getTime() < t).at(-1), depois = todas.find((x) => x.at.getTime() > t)!;
  const type = pedido ?? (aBordoAgora(antes, t) ? "alight" : "board");
  if (antes?.type === type && aBordoAgora(antes, t) === (type === "board")) return { type: antes.type, time: antes.time, repeated: true };
  if (type === "alight" && depois.type === "alight") return { type: depois.type, time: depois.time, repeated: true };
  const vira = type === "board" && depois.type === "board" && depois.at.getTime() - t < ESQUECIDO_MS;
  const time = await recordBandEvent(child, type, source, byName, van, at);
  if (vira) {
    await db.update(routinesTable).set({ title: "Desembarcou do transporte" }).where(eq(routinesTable.id, depois.id));
    mudouTurma(van.id);
    const label = child.preferredName || child.name;
    encerraCartao(`viagem:${child.id}`, quemAcompanha(child.familyId), `${label} desembarcou`, `Às ${depois.time}, com ${van.driverName}.`, false).catch(() => {});
    await addNotification(child.familyId, `${label} desembarcou do transporte`, `Registrado às ${depois.time}.`, "trip");
  }
  return { type, time, repeated: false };
}

/** Só fotos públicas (as do demo) vão para a tela do motorista; as fotos enviadas pelos pais são privadas. */
/** O motorista vê a foto de quem ele leva, para reconhecer a criança. O link usa a chave dele e só vale para as crianças da van. */
const driverPhoto = (req: Request, kid: Kid) => (kid.photoUrl?.startsWith("/objects/") ? `/api/driver/${encodeURIComponent(String(req.params.code))}/criancas/${kid.id}/foto?k=${encodeURIComponent(String(req.get("x-driver-key") ?? req.query.k ?? ""))}` : kid.photoUrl);

/** O pedaço do caminho entre o embarque e o desembarque, com no máximo 400 pontos. */
function tripPath(trail: Point[], from: Point, to: Point): Point[] | null {
  let i = 0; for (let n = 1; n < trail.length; n++) if (meters(trail[n], from) < meters(trail[i], from)) i = n;
  if (meters(trail[i], from) > 400) return null;
  const part = [from, ...trail.slice(i + 1), to], step = Math.max(1, Math.ceil(part.length / 400));
  return part.length > 2 ? part.filter((_, n) => n % step === 0 || n === part.length - 1).map(([a, b]) => [Number(a.toFixed(5)), Number(b.toFixed(5))]) : null;
}

async function recordBandEvent(child: Kid, type: "board" | "alight", source: "band" | "manual", byName: string, van: typeof vansTable.$inferSelect, at?: Date) {
  const { date, time } = brTime(at);
  if (type === "board" && !at) await sentidoPeloEmbarque(van, child);
  // Só guarda o lugar quando a posição do veículo é do momento da leitura.
  const when = at?.getTime() ?? Date.now(), here = van.lat != null && van.lng != null && van.locationAt && Math.abs(when - van.locationAt.getTime()) < 3 * 60_000 ? { lat: van.lat, lng: van.lng } : null;
  let path: Point[] | null = null;
  if (here && type === "alight" && Array.isArray(van.trail) && van.trail.length > 1) {
    const [start] = await db.select({ title: routinesTable.title, lat: routinesTable.lat, lng: routinesTable.lng, vanId: routinesTable.vanId }).from(routinesTable)
      .where(and(eq(routinesTable.childId, child.id), eq(routinesTable.category, "transport"), eq(routinesTable.date, date))).orderBy(desc(routinesTable.id)).limit(1);
    if (start?.title.startsWith("Embarcou") && start.vanId === van.id && start.lat != null && start.lng != null) path = tripPath(van.trail, [start.lat, start.lng], [here.lat, here.lng]);
  }
  const label = child.preferredName || child.name;
  const title = type === "board" ? "Embarcou no transporte" : "Desembarcou do transporte";
  // A família lê onde a criança desceu, quando a leitura foi na porta da escola ou de casa.
  const [k] = type === "alight" && here ? await withSchool([child]) : [], perto = (a: number | null, b: number | null) => !!here && a != null && b != null && meters([here.lat, here.lng], [a, b]) < 220;
  const lugar = !k ? null : perto(k.schoolLat, k.schoolLng) ? "na escola" : perto(k.homeLat, k.homeLng) ? "em casa" : null;
  await db.insert(routinesTable).values({ childId: child.id, title, description: source === "band" ? BAND_READ : "Registrado pelo motorista", date, time, category: "transport", status: "confirmed", place: lugar === "na escola" ? "Na escola" : lugar ? "Em casa" : "Transporte escolar", byName, vanId: van.id, ...here, path, createdAt: at ?? new Date() });
  // Embarcou alguém: ele já não está mais parado na garagem, mesmo que ela fique na mesma rua.
  if (type === "board" && !at && naGaragem(van)) { van.saiuEm = new Date(); await db.update(vansTable).set({ saiuEm: van.saiuEm }).where(eq(vansTable.id, van.id)); }
  mudouTurma(van.id);
  if (type === "alight") encerraCartao(`viagem:${child.id}`, quemAcompanha(child.familyId), `${label} desembarcou${lugar ? ` ${lugar}` : ""}`, `Às ${time}, com ${van.driverName}.`, false).catch(() => {});
  await addNotification(child.familyId, `${label} ${type === "board" ? "embarcou no transporte" : lugar ? `desembarcou ${lugar}` : "desembarcou do transporte"}`, `Registrado às ${time}, com ${van.driverName}.`, "trip");
  return time;
}

/** Leituras da mesma criança andam uma por vez: motorista e auxiliar aproximando juntos não registram dois embarques. (A API roda em um processo só.) */
const filaDaCrianca = new Map<number, Promise<unknown>>();
export function umaPorVez<T>(id: number, fn: () => Promise<T>): Promise<T> {
  const antes = filaDaCrianca.get(id) ?? Promise.resolve(), agora = antes.then(fn, fn), fim = agora.catch(() => undefined).finally(() => { if (filaDaCrianca.get(id) === fim) filaDaCrianca.delete(id); });
  filaDaCrianca.set(id, fim);
  return agora;
}
/**
 * Hora de um registro guardado no celular. O celular manda a hora da leitura e a hora dele agora: vale a diferença, então
 * relógio errado não muda nada. Enviado na hora é leitura normal; com mais de 12 h não entra, porque viraria um embarque falso.
 */
export function horaGuardada(body: { at?: unknown; agora?: unknown } | undefined): Date | "antiga" | undefined {
  if (typeof body?.at !== "string") return undefined;
  const at = Date.parse(body.at), agora = typeof body.agora === "string" ? Date.parse(body.agora) : Date.now();
  if (Number.isNaN(at) || Number.isNaN(agora)) return undefined;
  const idade = agora - at;
  if (idade >= 12 * 3600_000) return "antiga";
  return idade < 8000 ? undefined : new Date(Date.now() - idade);
}
export const ANTIGA = { motivo: "antiga", error: "Leitura de mais de 12 horas atrás. Ela não foi registrada." };
/** Embarque de mais de 3 h atrás sem desembarque: esqueceram de registrar a descida. A próxima leitura é um novo embarque. */
const ESQUECIDO_MS = 3 * 3600_000;
export const aBordoAgora = (ev?: { type: "board" | "alight"; at: Date }, agora = Date.now()) => ev?.type === "board" && agora - ev.at.getTime() < ESQUECIDO_MS;

router.get("/driver/:code", async (req, res): Promise<void> => {
  const van = await vanByCode(req.params.code);
  if (!van) {
    res.status(404).json({ error: "Van não encontrada" });
    return;
  }
  const access = await driverAccess(req, van);
  // Só com o código da van (que os pais também têm) não aparece nenhuma criança.
  // Só com o código da van ninguém acompanha onde ela está.
  if (!access) { res.json({ van: publicVan(semLugar(van)), trusted: false, role: null, children: [] }); return; }
  if (!van.badgeCode) { van.badgeCode = newBandCode(); await db.update(vansTable).set({ badgeCode: van.badgeCode }).where(eq(vansTable.id, van.id)); }
  const kids = await db.select().from(childrenTable).where(eq(childrenTable.vanId, van.id)).orderBy(childrenTable.name);
  // Crianças cadastradas antes da pulseira com código ganham o seu agora.
  for (const kid of kids.filter((k) => !k.bandCode)) {
    const [updated] = await db.update(childrenTable).set({ bandCode: newBandCode() }).where(eq(childrenTable.id, kid.id)).returning();
    kid.bandCode = updated.bandCode;
  }
  const last = await lastBandEvents(kids.map((kid) => kid.id));
  const comEscola = await withSchool(kids), trajetos = van.isDemo ? [] : mostra(await listaTrajetos([van.id]), comEscola), escolas = new Map(comEscola.map((k) => [k.id, { key: escolaDe(k), label: k.schoolLabel || "Escola não informada" }]));
  const absent = await absencesOn(kids.map((kid) => kid.id), brTime().date);
  const tomorrow = await absencesOn(kids.map((kid) => kid.id), brTime(new Date(Date.now() + 86_400_000)).date);
  await markAbsencesSeen([...absent.values(), ...tomorrow.values()]);
  const trusted = true;
  // Selo do responsável: a família em que o titular teve a identidade conferida.
  const familias = new Set(kids.length ? (await db.select({ id: usersTable.id }).from(usersTable).where(and(inArray(usersTable.id, [...new Set(kids.map((kid) => kid.familyId))]), isNotNull(usersTable.verifiedAt)))).map((u) => u.id) : []);
  const given = String(req.get("x-driver-key") ?? req.query.k ?? "");
  const k = given ? `?k=${encodeURIComponent(given)}` : "";
  const docs = kids.length
    ? await db.select({ childId: childDocumentsTable.childId, id: childDocumentsTable.id, name: childDocumentsTable.name, contentType: childDocumentsTable.contentType, createdAt: childDocumentsTable.createdAt })
      .from(childDocumentsTable)
      .where(and(inArray(childDocumentsTable.childId, kids.map((kid) => kid.id)), eq(childDocumentsTable.forTransport, true)))
      .orderBy(desc(childDocumentsTable.createdAt))
    : [];
  res.json({
    trajetos, trajeto: van.trajeto?.id ?? null, trajetoDia: van.trajetoDia ?? null,
    van: publicVan(van), sentido: sentidoDe(van).ida ? "ida" : "volta", trusted, role: access.role, name: access.name, badge: van.badgeCode, isDemo: van.isDemo, plate: van.plate, model: van.model, company: !!van.orgId, preso: motoristaPreso(van), conta: { rosto: !!van.verifiedAt, veiculo: !!van.veiculoVerificadoEm, analise: !van.isDemo && await emConferencia(van) },
    garagem: access.role === "driver" && van.garagemLat != null ? { lat: van.garagemLat, lng: van.garagemLng, label: van.garagemLabel ?? "Garagem" } : null,
    loginEmail: access.role === "driver" ? van.loginEmail : null, fone: access.role === "driver" ? van.driverPhone : null,
    children: kids.map((kid) => ({
      busca: trusted ? buscaHoje(kid.busca) : [],
      ficha: trusted && kid.fichaTransport ? { allergies: kid.allergies, notes: kid.notes, phone: kid.fichaPhone } : null,
      id: kid.id, name: kid.preferredName || kid.name, photoUrl: driverPhoto(req, kid),
      verified: familias.has(kid.familyId), escola: escolas.get(kid.id),
      fora: !vaiAgora(van, kid.id, aBordoAgora(last.get(kid.id))),
      last: last.get(kid.id) ? { type: last.get(kid.id)!.type, time: last.get(kid.id)!.time } : null,
      absent: absent.has(kid.id) ? { period: absent.get(kid.id)!.period, note: absent.get(kid.id)!.note, byName: absent.get(kid.id)!.byName } : null,
      absentTomorrow: tomorrow.get(kid.id)?.period ?? null,
      documents: docs.filter((doc) => doc.childId === kid.id).map((doc) => ({ id: doc.id, name: doc.name, contentType: doc.contentType, createdAt: doc.createdAt, url: `/api/driver/${van.code}/documents/${doc.id}${k}` })),
    })),
  });
});

/** O motorista abre só o que os pais liberaram para o transporte, e só de crianças deste transporte. */
router.get("/driver/:code/documents/:documentId", async (req, res): Promise<void> => {
  const van = await vanByCode(req.params.code);
  const documentId = Number(idParam(req.params.documentId));
  if (!van || !Number.isInteger(documentId)) {
    res.status(404).json({ error: "Documento não encontrado" });
    return;
  }
  const [row] = await db.select({ document: childDocumentsTable })
    .from(childDocumentsTable)
    .innerJoin(childrenTable, eq(childDocumentsTable.childId, childrenTable.id))
    .where(and(eq(childDocumentsTable.id, documentId), eq(childDocumentsTable.forTransport, true), eq(childrenTable.vanId, van.id)));
  if (!row) {
    res.status(404).json({ error: "Documento não encontrado" });
    return;
  }
  await sendDocument(req, res, row.document);
});

router.post("/driver/:code/scan", async (req, res): Promise<void> => {
  const van = await vanByCode(req.params.code);
  if (!van) {
    res.status(404).json({ error: "Van não encontrada" });
    return;
  }
  const code = parseBandCode(req.body?.code);
  if (!code) {
    res.status(400).json({ error: "QR Code não é de uma pulseira ELO" });
    return;
  }
  const [child] = await db.select().from(childrenTable).where(eq(childrenTable.bandCode, code));
  if (!child) {
    res.status(404).json({ error: "Pulseira não cadastrada" });
    return;
  }
  if (child.vanId !== van.id) {
    // Outro transporte leu a pulseira: não registra embarque e avisa os pais (no máximo um aviso a cada 10 min).
    const who = child.preferredName || child.name;
    await addNotification(child.familyId, `Outro transporte leu a pulseira de ${who}`, `${van.driverName} tentou registrar ${who} às ${brTime().time}, mas não é o transporte conectado. Nada foi registrado.`, "tap", `outra-van:${child.id}:${van.id}:${Math.floor(Date.now() / 600_000)}`);
    res.status(403).json({ motivo: "outra-van", error: "Esta pulseira não é deste transporte" });
    return;
  }
  // O celular do motorista ensina o número de fábrica do chip: assim o leitor USB da escola já conhece a pulseira.
  if (typeof req.body?.chip === "string") await aprendeChip(req.body.chip.slice(0, 60), code).catch(() => {});
  const name = child.preferredName || child.name;
  // Leitura feita sem internet: o app do motorista guarda o horário e envia depois.
  const at = horaGuardada(req.body);
  if (at === "antiga") { res.status(410).json(ANTIGA); return; }
  await umaPorVez(child.id, async () => {
  const previous = (await lastBandEvents([child.id])).get(child.id), quando = at?.getTime() ?? Date.now();
  if (at && previous && quando < previous.at.getTime()) {
    const r = await encaixaAtrasada(child, van, at, null, "band", (res.locals.access as DriverAccess).name);
    res.status(r.repeated ? 200 : 201).json({ ok: true, ...r, childId: child.id, name, photoUrl: driverPhoto(req, child) });
    return;
  }
  // Aproximou de novo logo em seguida: é a mesma leitura, não um desembarque.
  // Se o veículo já andou desde então, é outra leitura (trajeto curto).
  const andou = !at && !!previous && previous.lat != null && previous.lng != null && van.lat != null && van.lng != null && !!van.locationAt && Date.now() - van.locationAt.getTime() < 60_000 && meters([previous.lat, previous.lng], [van.lat, van.lng]) > 200;
  if (previous && !andou && quando - previous.at.getTime() < 90_000) {
    res.json({ ok: true, repeated: true, type: previous.type, time: previous.time, childId: child.id, name, photoUrl: driverPhoto(req, child) });
    return;
  }
  const type = aBordoAgora(previous, quando) ? "alight" : "board";
  const time = await recordBandEvent(child, type, "band", (res.locals.access as DriverAccess).name, van, at);
  res.status(201).json({ ok: true, repeated: false, type, time, childId: child.id, name, photoUrl: driverPhoto(req, child) });
  });
});

const OSRM_URL = (process.env.OSRM_URL || "https://router.project-osrm.org").replace(/\/$/, "");
const TRAIL_MAX = 2500;
export type Point = [number, number];

export function meters(a: Point, b: Point) {
  const rad = Math.PI / 180;
  const x = (b[1] - a[1]) * rad * Math.cos(((a[0] + b[0]) / 2) * rad);
  const y = (b[0] - a[0]) * rad;
  return Math.sqrt(x * x + y * y) * 6371000;
}

export async function osrm<T = { code?: string; routes?: { distance: number; geometry: { coordinates: [number, number][] } }[]; waypoints?: { location: [number, number] }[] }>(path: string, timeout = 2500): Promise<T | null> {
  try {
    const response = await fetch(`${OSRM_URL}${path}`, { signal: AbortSignal.timeout(timeout), headers: { "user-agent": "elo-crianca" } });
    if (!response.ok) return null;
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

/** Pontos a acrescentar à rota: o caminho pelas ruas do último ponto até o novo; sem rede, o próprio ponto. */
async function roadSegment(from: Point | null, to: Point): Promise<Point[]> {
  if (!from) {
    const near = await osrm(`/nearest/v1/driving/${to[1]},${to[0]}?number=1`);
    const loc = near?.waypoints?.[0]?.location;
    return [loc && meters([loc[1], loc[0]], to) < 60 ? [loc[1], loc[0]] : to];
  }
  const gap = meters(from, to);
  if (gap < 8) return [];
  if (gap > 4000) return [to];
  const result = await osrm(`/route/v1/driving/${from[1]},${from[0]};${to[1]},${to[0]}?overview=full&geometries=geojson`);
  const route = result?.code === "Ok" ? result.routes?.[0] : undefined;
  // Desvio grande demais (GPS ruim, contramão) não é rota real: fica o ponto em linha reta.
  if (!route || route.distance > Math.max(gap * 2.5, gap + 400)) return [to];
  const points = route.geometry.coordinates.map(([x, y]) => [y, x] as Point);
  const out: Point[] = [];
  let last = from;
  for (const point of points.slice(1)) {
    if (meters(last, point) < 3) continue;
    out.push(point);
    last = point;
  }
  return out.length ? out : [to];
}

/** Quando cada van teve o traçado e os avisos refeitos pela última vez. */
const pesado = new Map<number, number>();

/** Quando cada van encerrou o último trajeto. */
const encerrou = new Map<number, number>();
/** Pontos guardados no celular enquanto não havia internet. */
const lePontos = (v: unknown): Point[] => (Array.isArray(v) ? v.slice(-400) : []).filter((p): p is Point => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180).map((p) => [Number(p[0].toFixed(6)), Number(p[1].toFixed(6))]);
/** O app aberto das famílias deste veículo busca de novo agora. */
async function avisaTurma(vanId: number) {
  const donas = await db.selectDistinct({ f: childrenTable.familyId }).from(childrenTable).where(eq(childrenTable.vanId, vanId));
  for (const { f } of donas) for (const p of await quemAcompanha(f)()) if ("userId" in p) emiteMudanca(p.userId);
}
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
  // Posição que ainda estava a caminho quando o trajeto foi encerrado: não abre outro trajeto.
  if (Date.now() - (encerrou.get(van.id) ?? 0) < 5000) { res.json({ ok: true, fim: true }); return; }
  // App da loja com a tela bloqueada: ele segue uma viagem aberta, mas nunca abre uma sozinho. Encerrou, o cartão some do celular.
  const doApp = !!req.get("x-elo-app");
  if (doApp && !van.locationAt) { res.json({ ok: true, fim: true }); return; }
  // Outra aba (ou outro aparelho) que ainda seguia o trajeto já encerrado: só quem tocou em iniciar abre um trajeto.
  // Aba antiga, aberta antes de uma atualização, não diz se foi ela que iniciou: por 10 min depois de encerrar, não abre nada.
  if (!van.locationAt && (req.body?.abre === false || (req.body?.abre !== true && Date.now() - (encerrou.get(van.id) ?? 0) < 10 * 60_000))) { res.json({ ok: true, fim: true }); return; }
  // Rota percorrida: reinicia quando a van ficou mais de 30 min sem enviar posição (novo trajeto).
  // Cada trecho novo é encaixado nas ruas (OSRM) para a linha seguir a rota real, sem cortar quarteirões.
  const stale = !van.locationAt || Date.now() - van.locationAt.getTime() > 30 * 60 * 1000;
  const heading = num(req.body?.heading), locationAt = new Date();
  // Muito celular não informa a velocidade: ela sai da distância entre as duas últimas posições.
  const dt = van.locationAt ? (locationAt.getTime() - van.locationAt.getTime()) / 1000 : 0, andou = dt >= 0.5 && dt <= 20 && van.lat != null && van.lng != null ? meters([van.lat, van.lng], [lat, lng]) : null;
  const speed = num(req.body?.speed) ?? (andou === null ? null : andou < 3 ? 0 : Math.min(35, andou / dt));
  if (stale && motoristaPreso(van)) { res.status(403).json({ error: "Sua conta ainda não foi liberada. O ELO confere seu rosto e seu veículo em até 2 dias.", motivo: "verificacao" }); return; }
  const saiuEm = saida(van, lat, lng, stale, locationAt), partiu = !!saiuEm && (stale || !van.saiuEm);
  emitePosicao({ vanId: van.id, code: van.code, lat, lng, heading, speed, locationAt: locationAt.toISOString(), garagem: !saiuEm });
  await db.update(vansTable).set({ lat, lng, heading, speed, locationAt, saiuEm, ...(stale && { trail: [] }) }).where(eq(vansTable.id, van.id));
  // As famílias veem na hora que o trajeto começou e que o veículo saiu, sem esperar a próxima consulta.
  if (stale || partiu) avisaTurma(van.id).catch(() => undefined);
  res.json({ ok: true, ...(doApp && { cartao: cartaoVivo(cartaoDaVan(van.id)) }) });
  // A posição chega a cada segundo. O traçado nas ruas e os avisos, que consultam mais coisas, andam a cada 4 s.
  const antes = pesado.get(van.id) ?? 0;
  const guardados = lePontos(req.body?.guardados);
  if (!stale && !partiu && !guardados.length && Date.now() - antes < 4000) return;
  pesado.set(van.id, Date.now());
  // O caminho feito começa na rua: dentro da garagem não se desenha nada.
  if (saiuEm) try {
    let previous = stale || !Array.isArray(van.trail) ? [] : van.trail;
    // O celular guardou por onde passou enquanto a internet estava fora: o caminho é completado sem buraco.
    if (guardados.length) previous = [...previous, ...guardados.filter((g) => !van.garagemLat || meters([van.garagemLat, van.garagemLng!], g) > 220)];
    const trecho = await roadSegment(previous.at(-1) ?? null, [lat, lng]);
    if (trecho.length || guardados.length) await db.update(vansTable).set({ trail: [...previous, ...trecho].slice(-TRAIL_MAX) }).where(eq(vansTable.id, van.id));
  } catch (error) { req.log.warn({ err: error }, "Traçado da van falhou"); }
  if (saiuEm) gateNear(van, [lat, lng]).catch((error) => req.log.warn({ err: error }, "Aviso da portaria falhou"));
  tripAlerts({ ...van, lat, lng, locationAt, saiuEm }, [lat, lng], speed, stale || partiu).catch((error) => req.log.warn({ err: error }, "Avisos do trajeto falharam"));
});

router.post("/leads", async (req, res): Promise<void> => {
  const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");
  const name = text(req.body?.nome, 120);
  const phone = text(req.body?.telefone, 20).replace(/\D/g, "");
  if (!name || phone.length < 10) {
    res.status(400).json({ error: "Informe nome e WhatsApp" });
    return;
  }
  await db.insert(leadsTable).values({
    name,
    phone,
    profile: text(req.body?.perfil, 80) || "Pai, mãe ou responsável",
    company: text(req.body?.empresa, 160) || null,
    vehicles: text(req.body?.veiculos, 40) || null,
    source: text(req.body?.origem, 40) || "vendas",
  });
  res.status(201).json({ ok: true });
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
  const at = horaGuardada(req.body);
  if (at === "antiga") { res.status(410).json(ANTIGA); return; }
  const time = await umaPorVez(child.id, async () => {
    // Dois toques, ou motorista e auxiliar ao mesmo tempo: é o mesmo registro.
    const antes = (await lastBandEvents([child.id])).get(child.id);
    if (at && antes && at < antes.at) return (await encaixaAtrasada(child, van, at, type, "manual", (res.locals.access as DriverAccess).name)).time;
    if (antes && antes.type === type && (at?.getTime() ?? Date.now()) - antes.at.getTime() < ESQUECIDO_MS) return antes.time;
    return recordBandEvent(child, type, "manual", (res.locals.access as DriverAccess).name, van, at);
  });
  res.status(201).json({ ok: true, time });
});

/** Toque errado em "Embarcou" ou "Desceu": o motorista desfaz em até 2 minutos e a família recebe a correção. */
router.post("/driver/:code/desfaz", async (req, res): Promise<void> => {
  const van = await vanByCode(req.params.code), childId = Number(req.body?.childId);
  const [child] = van && Number.isInteger(childId) ? await db.select().from(childrenTable).where(and(eq(childrenTable.id, childId), eq(childrenTable.vanId, van.id))) : [];
  if (!van || !child) { res.status(404).json({ error: "Criança não vinculada a esta van" }); return; }
  const last = await umaPorVez(child.id, async () => {
    const [r] = await leiturasDe([child.id], gt(routinesTable.createdAt, new Date(Date.now() - 2 * 60_000))).limit(1);
    if (!r || r.vanId !== van.id || r.description !== "Registrado pelo motorista") return null;
    await db.delete(routinesTable).where(eq(routinesTable.id, r.id)); return r;
  });
  if (!last) { res.status(409).json({ error: "Passou o tempo de desfazer. Marque de novo na lista de alunos." }); return; }
  const label = child.preferredName || child.name; mudouTurma(van.id);
  await addNotification(child.familyId, `Correção: ${label} não ${last.title.startsWith("Embarcou") ? "embarcou" : "desceu"}`, `${(res.locals.access as DriverAccess).name} tocou sem querer às ${last.time} e desfez.`, "trip");
  res.json({ ok: true, last: (await lastBandEvents([child.id])).get(child.id) ?? null });
});

/* ---------- Ninguém fica esquecido na van ---------- */
/** Crianças desta van que embarcaram hoje e ainda não desembarcaram. */
export async function stillOnboard(vanId: number) {
  const kids = await db.select().from(childrenTable).where(eq(childrenTable.vanId, vanId));
  const last = await lastBandEvents(kids.map((kid) => kid.id));
  return kids.filter((kid) => last.get(kid.id)?.type === "board").map((kid) => ({ kid, since: last.get(kid.id)!.time, at: last.get(kid.id)!.at }));
}

/** Aviso que não pode ser desligado nas preferências: criança que pode ter ficado na van. */
async function warnOnboard(kid: Kid, title: string, message: string, key: string) {
  await addNotification(kid.familyId, title, message, "onboard", key);
}

// Encerrar o trajeto: o app confere quem ainda está a bordo antes de deixar o motorista fechar a van.
router.post("/driver/:code/sentido", async (req, res): Promise<void> => {
  const van = await vanByCode(req.params.code);
  if (!van) { res.status(404).json({ error: "Van não encontrada" }); return; }
  const sentido = req.body?.sentido;
  if (sentido !== "ida" && sentido !== "volta") { res.status(400).json({ error: "Escolha ida ou volta" }); return; }
  await guardaSentido(van, sentido);
  res.json({ sentido: sentidoDe(van).ida ? "ida" : "volta" });
});

router.post("/driver/:code/finish", async (req, res): Promise<void> => {
  const van = await vanByCode(req.params.code);
  if (!van) {
    res.status(404).json({ error: "Van não encontrada" });
    return;
  }
  const onboard = await stillOnboard(van.id);
  const list = onboard.map(({ kid, since }) => ({ id: kid.id, name: kid.preferredName || kid.name, since }));
  if (onboard.length && req.body?.confirm !== true) {
    res.status(409).json({ error: onboard.length === 1 ? `${list[0].name} ainda está a bordo` : `${onboard.length} crianças ainda estão a bordo`, onboard: list });
    return;
  }
  const { date, time } = brTime();
  if (!van.isDemo) {
    for (const { kid, since } of onboard) {
      const label = kid.preferredName || kid.name;
      await warnOnboard(kid, `Atenção: ${label} não desembarcou`, `${van.driverName} encerrou o trajeto às ${time} e ${label} consta a bordo desde ${since}. Ligue para o motorista agora.`, `encerrou:${kid.id}:${date}:${since}`);
    }
  }
  // Encerrar duas vezes não pode dar o trajeto seguinte do dia como feito.
  if (van.trajeto && van.trajetoDia === date && (van.locationAt || van.trajetoId === van.trajeto.id)) await db.update(trajetosTable).set({ feitoEm: date }).where(eq(trajetosTable.id, van.trajeto.id));
  encerrou.set(van.id, Date.now());
  const donas = await db.select({ id: childrenTable.id, familyId: childrenTable.familyId }).from(childrenTable).where(eq(childrenTable.vanId, van.id));
  Promise.all([...donas.map((k) => encerraCartao(`viagem:${k.id}`, quemAcompanha(k.familyId), "Trajeto encerrado", `Às ${time}, com ${van.driverName}.`)), encerraCartao(cartaoDaVan(van.id), async () => [{ vanId: van.id }], "Trajeto encerrado", `Às ${time}.`, false)]).catch(() => {});
  await db.update(vansTable).set({ locationAt: null, trajetoId: null }).where(eq(vansTable.id, van.id));
  res.json({ ok: true, onboard: list });
});

/** Vigia: a bordo há mais de 90 minutos sem desembarque registrado avisa a família. */
const ONBOARD_LIMIT_MIN = 90;
async function onboardWatch() {
  const vans = await db.select().from(vansTable);
  for (const van of vans.filter((v) => !v.isDemo)) try {
    for (const { kid, since, at } of await stillOnboard(van.id)) {
      const minutes = Math.floor((Date.now() - at.getTime()) / 60_000);
      if (minutes < ONBOARD_LIMIT_MIN) continue;
      const label = kid.preferredName || kid.name;
      await warnOnboard(kid, `${label} está a bordo há ${Math.floor(minutes / 60)}h${String(minutes % 60).padStart(2, "0")}`, `Embarcou às ${since} com ${van.driverName} e não há desembarque registrado. Confirme com o motorista.`, `abordo:${kid.id}:${brTime(at).date}:${since}`);
    }
  } catch (err) { logger.error({ err, van: van.id }, "Vigia de quem está a bordo falhou"); }
}
if (process.env.NODE_ENV !== "test") {
  setInterval(() => { onboardWatch().catch(() => {}); }, 5 * 60_000).unref();
}

/* ---------- Avisos inteligentes do trajeto ---------- */
/** Criança em que a van chegou perto do ponto de busca sem embarcar: chave → quando passou. */
const nearStop = new Map<string, number>();

/** Entrou no raio da escola: a chegada fica marcada sozinha, sem o motorista tocar em nada. */
const ARRIVAL_M = 120;
async function schoolArrival(van: VanViva, pos: Point, speed: number | null, kids: Kid[], date: string, period: string, time: string) {
  const near = kids.filter((kid) => kid.schoolLat != null && kid.schoolLng != null && meters(pos, [kid.schoolLat, kid.schoolLng]) <= ARRIVAL_M);
  // Só passou na frente: ainda não chegou.
  if (!near.length || (speed ?? 0) > 3) return;
  const last = await lastBandEvents(near.map((kid) => kid.id));
  const groups = new Map<string, Kid[]>();
  for (const kid of near) { const key = escolaDe(kid); groups.set(key, [...(groups.get(key) ?? []), kid]); }
  for (const [placeKey, group] of groups) {
    const onboard = group.filter((kid) => aBordoAgora(last.get(kid.id)));
    // Na ida, sem ninguém a bordo é a van saindo da escola para buscar a turma. Marcar agora calaria o aviso da chegada de verdade.
    if (period === "manha" && !onboard.length) continue;
    // Duas idas à mesma escola no dia são duas chegadas.
    const [row] = await db.insert(vanArrivalsTable).values({ vanId: van.id, schoolId: group.find((k) => k.schoolId)?.schoolId ?? (Number(/^o(\d+)$/.exec(placeKey)?.[1]) || null), placeKey: van.trajeto ? `${placeKey}#t${van.trajeto.id}` : placeKey, label: group[0].schoolLabel || "Escola", date, period, onboard: onboard.length }).onConflictDoNothing().returning();
    if (!row) continue;
    if (row.schoolId) void acordaWidget(row.schoolId).catch(() => undefined);
    if (period === "manha") for (const kid of onboard) await addNotification(kid.familyId, `${falaVeiculo(van).O} de ${kid.preferredName || kid.name} chegou na escola`, `${van.driverName} chegou às ${time}. O desembarque aparece quando a pulseira for lida.`, "van", `chegou:${kid.id}:${date}:${van.trajeto ? `t${van.trajeto.id}` : period}`);
  }
}

/** Trajetos de que a família já soube que a van saiu, para avisar também quem entra no trajeto seguinte sem a van parar. */
const saiu = new Set<string>();
/** Crianças que ainda tinham paradas na frente delas nesta viagem: quando chega a vez, a família é avisada. */
const naFila = new Map<string, number>();
/** Uma conta por vez para cada van: a rota pode demorar mais que os 4 segundos entre uma e outra. */
const contando = new Set<number>();
async function tripAlerts(van: VanViva, pos: Point, speed: number | null, newTrip: boolean) {
  if (van.isDemo || (contando.has(van.id) && !newTrip)) return;
  contando.add(van.id);
  try { await avisosDaViagem(van, pos, speed, newTrip); } finally { contando.delete(van.id); }
}
/** O motorista abriu o trajeto errado e trocou: os avisos dele não contam, para saírem de novo na hora certa. */
export async function esqueceAvisos(vanId: number, trajeto: { id: number; kids: number[] }) {
  const { date } = brTime(), vez = `t${trajeto.id}`; saiu.delete(`${vanId}:${date}:${vez}`);
  for (const id of trajeto.kids) {
    for (const fim of ["", ":busca", ":entrega"]) naFila.delete(`${id}:${date}:${vez}${fim}`);
    nearStop.delete(`${id}:${date}:${vez}`);
    await db.delete(notificationsTable).where(or(like(notificationsTable.eventKey, `%:${id}:${date}:${vez}`), like(notificationsTable.eventKey, `%:${id}:${date}:${vez}:%`)));
  }
}
/** Depois de o servidor reiniciar, a memória de "chegou na porta" volta do aviso que foi enviado. */
const conferidas = new Set<string>();
async function avisosDaViagem(van: VanViva, pos: Point, speed: number | null, newTrip: boolean) {
  const { date, time } = brTime();
  // Os trajetos de hoje acabaram e o próximo é de outro dia: ninguém recebe aviso dele agora.
  if (van.trajeto && van.trajetoDia && van.trajetoDia !== date) return;
  const period = sentidoDe(van).periodo;
  const todos = await withSchool(await db.select().from(childrenTable).where(eq(childrenTable.vanId, van.id)));
  // Com trajetos montados, só as famílias do trajeto de agora recebem aviso.
  const leituras = van.trajeto ? await lastBandEvents(todos.map((kid) => kid.id)) : null, kids = leituras ? todos.filter((kid) => vaiAgora(van, kid.id, aBordoAgora(leituras.get(kid.id)))) : todos;
  if (!kids.length) return;
  const vez = van.trajeto ? `t${van.trajeto.id}` : period;
  // Ainda na garagem: ninguém é avisado de que saiu, nem recebe previsão. O aviso sai na hora em que ele passa do portão.
  if (naGaragem(van)) return;
  if (van.trajeto) { const k = `${van.id}:${date}:${vez}`; if (!saiu.has(k)) { newTrip = true; if (saiu.size > 5000) saiu.clear(); saiu.add(k); } }
  await schoolArrival(van, pos, speed, kids, date, period, time);
  for (const [key, at] of naFila) if (Date.now() - at > 6 * 3600_000) naFila.delete(key);
  for (const [key, at] of nearStop) if (Date.now() - at > 6 * 3600_000) nearStop.delete(key);
  const last = await lastBandEvents(kids.map((kid) => kid.id));
  const kmh = Math.min(70, Math.max(12, speed && speed > 0 ? speed * 3.6 : 25));
  const [absent, rota] = await Promise.all([absencesOn(kids.map((kid) => kid.id), date), previsoes(van)]);
  const as = (segundos: number) => brTime(new Date(Date.now() + segundos * 1000)).time;
  const soltas: (() => Promise<void>)[] = [];
  // O motorista vê a próxima parada e quanto falta do trajeto inteiro.
  const proxima = [...rota.values()].filter((p) => p.antes === 0).sort((a, b) => a.segundos - b.segundos)[0];
  if (proxima) {
    anotaCartao({
      id: cartaoDaVan(van.id), viagem: `${date}:${vez}`, para: "motorista", destino: proxima.escola || period === "manha" ? "escola" : "casa", nome: van.driverName, foto: null, url: `/motorista/${van.code}`, selo: `${Math.min(proxima.vez, proxima.total)} de ${proxima.total}`, antes: Math.max(0, proxima.total - Math.min(proxima.vez, proxima.total)), ...quemLeva(van),
      titulo: `${proxima.escola ? "Escola" : "Próxima parada"} às ${as(proxima.segundos)}`, texto: `${proxima.parada.length > 34 ? `${proxima.parada.slice(0, 33).trimEnd()}…` : proxima.parada} · termina às ${as(proxima.fim)}`,
    }, vez, proxima.fim);
    soltas.push(() => soltaCartao(cartaoDaVan(van.id), async () => [{ vanId: van.id }]));
  }
  for (const kid of kids) {
    // "Hoje não vai": sem "a van saiu", "está chegando" nem "não embarcou". Se embarcar mesmo assim, os avisos voltam.
    if (isAbsent(absent.get(kid.id), period) && !aBordoAgora(last.get(kid.id))) continue;
    const label = kid.preferredName || kid.name;
    const ev = last.get(kid.id);
    const now = ev && destaViagem(ev, van) ? ev.type : null;
    const pickup = now !== "board";
    const dest = pickup ? (period === "manha" ? "home" : "school") : (period === "manha" ? "school" : "home");
    const lat = dest === "home" ? kid.homeLat : kid.schoolLat;
    const lng = dest === "home" ? kid.homeLng : kid.schoolLng;
    // A rota guardada pode ser de antes da leitura e ainda apontar a parada que passou. Só vale se leva ao destino de agora.
    const prev = rota.get(kid.id), p = prev && prev.escola === (dest === "school") ? prev : undefined;
    const d = lat != null && lng != null ? meters(pos, [lat, lng]) : null;
    // Cartão da tela bloqueada: a mesma conta do mapa. Fica pronto antes dos avisos, que levam a barra junto.
    const cartao = now !== "alight" && (p || d != null) ? anotaCartao({
      id: `viagem:${kid.id}`, viagem: `${date}:${vez}`, para: "pais", destino: dest === "home" ? "casa" : "escola", nome: label, url: "/trajeto", selo: pickup ? "A caminho" : "A bordo", antes: p?.antes ?? 0, ...quemLeva(van),
      foto: kid.photoUrl?.startsWith("/objects/") ? `/api/storage${kid.photoUrl}` : kid.photoUrl,
      titulo: `Chega ${dest === "home" ? (pickup ? "" : "em casa ") : "na escola "}às ${as(p ? p.segundos : ((d! * 1.3) / 1000 / kmh) * 3600)}`,
      texto: `${pickup ? `Vai buscar ${label}` : `${label} está a bordo`}${!p ? ` · ${van.driverName}` : p.antes === 0 ? " · próxima parada" : p.antes === 1 ? " · 1 parada antes" : ` · ${p.antes} paradas antes`}`,
    }, `${vez}:${pickup ? "busca" : "entrega"}`, p ? p.segundos : ((d! * 1.3) / 1000 / kmh) * 3600) : null;
    if (cartao) soltas.push(() => soltaCartao(cartao.id, quemAcompanha(kid.familyId)));
    if (newTrip) {
      const conta = !p ? "Acompanhe ao vivo." : period === "manha" ? `${label} é a ${p.vez}ª parada, por volta das ${as(p.segundos)}.` : `Passa na escola por volta das ${as(p.segundos)}.`;
      await addNotification(kid.familyId, `${falaVeiculo(van).O} de ${label} saiu`, `${van.driverName} começou o trajeto às ${time}. ${conta}`, "van", `saiu:${van.id}:${kid.id}:${date}:${vez}`);
    }
    if (now === "alight") continue;
    if (d == null) continue;
    // Pela rota de verdade, com as paradas que vêm antes. Sem a rota, vale a distância.
    const eta = Math.max(1, Math.round(p ? p.segundos / 60 : ((d * 1.3) / 1000 / kmh) * 60));
    const fila = `${kid.id}:${date}:${vez}:${pickup ? "busca" : "entrega"}`;
    if (p && p.antes > 0) naFila.set(fila, Date.now());
    else if (p && dest === "home" && naFila.delete(fila) && p.segundos > 330) {
      await addNotification(kid.familyId, `${label} é a próxima parada`, `${van.driverName} chega por volta das ${as(p.segundos)}, em cerca de ${eta} min.`, "van", `proxima:${fila}`);
    }
    // "Está chegando" só na vez dela: com outra parada antes, ainda não é. Acabou de embarcar e a rota guardada é a de antes: espera a nova em vez de medir em linha reta.
    if (d > 250 && (p ? p.antes === 0 && p.segundos <= 330 : !prev && (eta <= 5 || d <= 1200))) {
      const [title, message] = pickup
        ? dest === "home"
          ? [`${falaVeiculo(van).O} está chegando para buscar ${label}`, `${van.driverName} chega em cerca de ${eta} min. Deixe ${label} pronto.`]
          : [`${falaVeiculo(van).O} está chegando na escola`, `${van.driverName} chega em cerca de ${eta} min para buscar ${label}.`]
        : [`${label} está chegando ${dest === "home" ? "em casa" : "na escola"}`, `Cerca de ${eta} min, com ${van.driverName}.`];
      await addNotification(kid.familyId, title, message, "van", `chegando:${kid.id}:${date}:${vez}:${pickup ? "busca" : "entrega"}`);
    }
    // A van passou pelo ponto e a pulseira não foi lida: avisa a família.
    const key = `${kid.id}:${date}:${vez}`;
    if (!pickup) { nearStop.delete(key); continue; }
    if (process.uptime() < 3600 && !nearStop.has(key) && !conferidas.has(key)) {
      conferidas.add(key);
      const [foi] = await db.select({ at: notificationsTable.createdAt }).from(notificationsTable).where(eq(notificationsTable.eventKey, `naporta:${key}`)).limit(1);
      if (foi) nearStop.set(key, foi.at.getTime());
    }
    // Passou na rua a caminho de outra parada: ainda não é a vez desta casa.
    if (p && p.antes > 0 && !nearStop.has(key) && (d > 60 || (speed ?? 0) > 2)) continue;
    if (d <= 150) {
      if (!nearStop.has(key)) await addNotification(kid.familyId, dest === "home" ? `${falaVeiculo(van).O} chegou para buscar ${label}` : `${falaVeiculo(van).O} chegou para buscar ${label} na escola`, `${van.driverName} está ${dest === "home" ? "na porta" : "na porta da escola"} desde ${time}.`, "van", `naporta:${key}`);
      nearStop.set(key, Date.now());
    }
    else if (nearStop.has(key) && d >= 500) {
      nearStop.delete(key);
      await addNotification(kid.familyId, `${falaVeiculo(van).O} passou e ${label} não embarcou`, `${van.driverName} passou pelo ponto${dest === "school" ? " na escola" : ""} às ${time} sem leitura da pulseira.`, "missed", `naoembarcou:${key}`);
    }
  }
  // Depois dos avisos com som, para o cartão silencioso não passar na frente deles.
  await Promise.all(soltas.map((f) => f()));
}

/* ---------- Configurações de conta ---------- */
const prefsWithDefaults = (prefs: Record<string, boolean> | null | undefined) =>
  Object.fromEntries(NOTIFY_KEYS.map((key) => [key, prefs?.[key] !== false])) as Record<(typeof NOTIFY_KEYS)[number], boolean>;

router.patch("/auth/profile", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : undefined);
  const name = text(req.body?.name, 80);
  const phone = text(req.body?.phone, 30);
  const email = text(req.body?.email, 160)?.toLowerCase();
  const set: Partial<typeof usersTable.$inferInsert> = {}; let saiDe = "";
  if (name !== undefined) { if (name.length < 2) { res.status(400).json({ error: "Informe seu nome" }); return; } set.name = name; if (name !== (await getUser(userId))?.name) set.verifiedAt = null; }
  if (phone !== undefined) { if (phone.replace(/\D/g, "").length < 10) { res.status(400).json({ error: "Telefone inválido" }); return; } set.phone = phone; }
  if (email !== undefined) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { res.status(400).json({ error: "E-mail inválido" }); return; }
    const [other] = await db.select({ id: usersTable.id }).from(usersTable).where(eq(usersTable.email, email));
    if (other && other.id !== userId) { res.status(409).json({ error: "Este e-mail já está em uso" }); return; }
    // É com o e-mail que se cria senha nova: trocar pede a senha, e o endereço antigo fica sabendo.
    const eu = await getUser(userId);
    if (eu && eu.email !== email) {
      if (!allowed(`troca-email:${userId}`, 10, 15 * 60_000)) { res.status(429).json({ error: "Muitas tentativas. Aguarde alguns minutos." }); return; }
      if (temSenha(eu) && !verifyPassword(String(req.body?.password ?? ""), eu.passwordHash)) { res.status(400).json({ error: "Senha incorreta" }); return; }
      set.email = email; saiDe = eu.email;
    }
  }
  const bond = text(req.body?.relationship, 40);
  if (bond !== undefined) { if (!["Mãe", "Pai", "Avó/Avô", "Tutor(a)", "Outro responsável"].includes(bond)) { res.status(400).json({ error: "Vínculo inválido" }); return; } set.relationship = bond; }
  if (!Object.keys(set).length) { res.status(400).json({ error: "Nada para alterar" }); return; }
  const [user] = await db.update(usersTable).set(set).where(eq(usersTable.id, userId)).returning();
  if (saiDe) {
    await addNotification(userId, "E-mail alterado", "O e-mail da sua conta foi trocado. Se não foi você, fale com o ELO.", "security");
    void emailConfig().then((c) => c && sendEmail(saiDe, "O e-mail da sua conta ELO mudou", "O e-mail de entrada da sua conta foi trocado. Se foi você, está tudo certo.\n\nSe não foi, responda esta mensagem para o ELO bloquear a conta.", undefined, c)).catch((err) => logger.warn({ err }, "Aviso de troca de e-mail falhou"));
  }
  res.json(publicUser(user));
});

router.post("/auth/password", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const current = String(req.body?.current ?? "");
  const next = String(req.body?.next ?? "");
  const user = await getUser(userId);
  if (!user || (temSenha(user) && !verifyPassword(current, user.passwordHash))) { res.status(400).json({ error: "Senha atual incorreta" }); return; }
  if (next.length < 6) { res.status(400).json({ error: "A nova senha precisa ter ao menos 6 caracteres" }); return; }
  await db.update(usersTable).set({ passwordHash: hashPassword(next) }).where(eq(usersTable.id, userId));
  // Senha nova: os outros aparelhos saem da conta. Este continua.
  await db.delete(sessionsTable).where(and(eq(sessionsTable.userId, userId), ne(sessionsTable.id, sessionIdOf(req) ?? "")));
  await cortaAvisos({ userId }, { menos: resumoSessao(sessionIdOf(req) ?? "") });
  await addNotification(userId, "Senha alterada", "A senha da sua conta foi alterada.", "security");
  res.json({ ok: true });
});

router.get("/auth/notify-prefs", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const user = await getUser(userId);
  const [{ count: devices }] = await db.select({ count: sql<number>`count(*)::int` }).from(pushSubscriptionsTable).where(eq(pushSubscriptionsTable.userId, userId));
  res.json({ prefs: prefsWithDefaults(user?.notifyPrefs), devices, pushKey: await vapidPublicKey().catch(() => null) });
});

router.put("/auth/notify-prefs", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const user = await getUser(userId);
  const next = { ...(user?.notifyPrefs ?? {}) };
  for (const key of NOTIFY_KEYS) if (typeof req.body?.[key] === "boolean") next[key] = req.body[key];
  await db.update(usersTable).set({ notifyPrefs: next }).where(eq(usersTable.id, userId));
  res.json({ prefs: prefsWithDefaults(next) });
});

router.post("/push/subscribe", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const endpoint = typeof req.body?.endpoint === "string" ? req.body.endpoint : "";
  const p256dh = typeof req.body?.keys?.p256dh === "string" ? req.body.keys.p256dh : "";
  const auth = typeof req.body?.keys?.auth === "string" ? req.body.keys.auth : "";
  if (!/^https:\/\//.test(endpoint) || endpoint.length > 1000 || !p256dh || !auth) { res.status(400).json({ error: "Inscrição inválida" }); return; }
  const sessao = resumoSessao(sessionIdOf(req) ?? "");
  await db.insert(pushSubscriptionsTable).values({ userId, endpoint, p256dh, auth, sessao })
    .onConflictDoUpdate({ target: pushSubscriptionsTable.endpoint, set: { userId, p256dh, auth, sessao } });
  res.status(201).json({ ok: true });
});

router.post("/push/unsubscribe", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const endpoint = typeof req.body?.endpoint === "string" ? req.body.endpoint : "";
  await db.delete(pushSubscriptionsTable).where(and(eq(pushSubscriptionsTable.userId, userId), eq(pushSubscriptionsTable.endpoint, endpoint)));
  res.json({ ok: true });
});

router.post("/push/test", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  await sendPush(userId, { title: "Avisos ligados", body: "É assim que o ELO avisa você no celular.", url: "/notificacoes", tag: "teste" });
  res.json({ ok: true });
});

/** Excluir conta: o titular leva a família toda (crianças, acessos, documentos); um membro sai só ele. */
router.delete("/auth/account", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const user = await getUser(userId);
  if (!user || (temSenha(user) ? !verifyPassword(String(req.body?.password ?? ""), user.passwordHash) : String(req.body?.password ?? "").trim().toUpperCase() !== "EXCLUIR")) { res.status(400).json({ error: user && !temSenha(user) ? "Digite EXCLUIR para confirmar" : "Senha incorreta" }); return; }
  const membros = user.familyOwnerId ? [] : await db.select({ id: usersTable.id }).from(usersTable).where(eq(usersTable.familyOwnerId, userId));
  for (const { id } of [{ id: userId }, ...membros]) await apagaIdentidade({ userId: id });
  if (!user.familyOwnerId) {
    await guardaEmbarques((await db.select({ id: childrenTable.id }).from(childrenTable).where(eq(childrenTable.familyId, userId))).map((k) => k.id));
    const docs = await db.select({ objectPath: childDocumentsTable.objectPath }).from(childDocumentsTable)
      .innerJoin(childrenTable, eq(childDocumentsTable.childId, childrenTable.id)).where(eq(childrenTable.familyId, userId));
    const photos = [...await db.select({ p: childrenTable.photoUrl }).from(childrenTable).where(eq(childrenTable.familyId, userId)), ...await db.select({ p: usersTable.photoUrl }).from(usersTable).where(eq(usersTable.familyOwnerId, userId))].map((r) => r.p).filter((x): x is string => !!x?.startsWith("/objects/"));
    await db.delete(usersTable).where(eq(usersTable.familyOwnerId, userId));
    for (const path of [...docs.map((d) => d.objectPath), ...photos]) await objectStorage.deleteObjectEntity(path).catch(() => {});
  }
  if (user.photoUrl?.startsWith("/objects/")) await objectStorage.deleteObjectEntity(user.photoUrl).catch(() => {});
  await destroySession(req, res);
  await db.delete(usersTable).where(eq(usersTable.id, userId));
  res.sendStatus(204);
});

/* ---------- Pulseira: ver o código e trocar se perder ---------- */
router.get("/children/:childId/band", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const child = await ownedChild(Number(idParam(req.params.childId)), userId);
  if (!child) { res.status(404).json({ error: "Criança não encontrada" }); return; }
  let code = child.bandCode;
  if (!code) { code = newBandCode(); await db.update(childrenTable).set({ bandCode: code }).where(eq(childrenTable.id, child.id)); }
  res.json(await pulseira({ ...child, bandCode: code }));
});

/** A cor e o tamanho são os da pulseira que a família recebeu: vêm do pedido pago com aquele código. */
async function pulseiraDoPedido(code: string) {
  const [order] = await db.select({ items: ordersTable.items }).from(ordersTable)
    .where(and(isNotNull(ordersTable.paidAt), sql`${ordersTable.items} @> ${JSON.stringify([{ bandCode: code }])}::jsonb`)).orderBy(desc(ordersTable.id)).limit(1);
  return order?.items.find((i) => i.bandCode === code && !i.onlyCard) ?? null;
}
/** A pulseira mudou de código: o plano pago e a comissão de quem indicou continuam com a criança. */
async function levaPlano(antiga: string, nova: string) {
  const pedidos = await db.select().from(ordersTable).where(sql`${ordersTable.items} @> ${JSON.stringify([{ bandCode: antiga }])}::jsonb`);
  for (const o of pedidos) await db.update(ordersTable).set({ items: o.items.map((i) => (i.bandCode === antiga ? { ...i, bandCode: nova } : i)) }).where(eq(ordersTable.id, o.id));
}
/** Pulseira na tela dos pais. Ativa: vinculada no app ou já lida em um embarque. */
async function pulseira(child: typeof childrenTable.$inferSelect) {
  const item = child.bandCode ? await pulseiraDoPedido(child.bandCode) : null;
  let active = !!child.bandLinkedAt;
  if (!active) {
    const [read] = await db.select({ id: routinesTable.id }).from(routinesTable).where(and(eq(routinesTable.childId, child.id), eq(routinesTable.category, "transport"), inArray(routinesTable.description, BAND_READS))).limit(1);
    active = !!read;
  }
  return { code: child.bandCode, color: item?.color || (active ? child.bandColor : null), size: item?.size || (active ? child.bandSize : null), active, linkedAt: child.bandLinkedAt };
}

/** A pulseira chegou: os pais digitam (ou leem) o código gravado no chip e no QR e ela passa a valer para a criança. */
router.post("/children/:childId/band/link", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const child = await ownedChild(Number(idParam(req.params.childId)), userId);
  if (!child) { res.status(404).json({ error: "Criança não encontrada" }); return; }
  const code = parseBandCode(req.body?.code);
  if (!code) { res.status(400).json({ error: "Código inválido. São 8 letras e números." }); return; }
  const [other] = await db.select({ id: childrenTable.id }).from(childrenTable).where(eq(childrenTable.bandCode, code));
  if (other && other.id !== child.id) { res.status(409).json({ error: "Esta pulseira já está vinculada a outra criança" }); return; }
  const item = await pulseiraDoPedido(code);
  if (child.bandCode && child.bandCode !== code) await levaPlano(child.bandCode, code);
  const [updated] = await db.update(childrenTable).set({ bandCode: code, bandLinkedAt: new Date(), ...(item ? { bandColor: item.color, bandSize: item.size } : {}) }).where(eq(childrenTable.id, child.id)).returning();
  await addNotification(userId, "Pulseira vinculada", `A pulseira ${code} agora é de ${child.preferredName || child.name}.${child.bandCode && child.bandCode !== code ? " A anterior deixou de valer." : ""}`, "security");
  res.json(await pulseira(updated));
});

const BAND_HEX: Record<string, string> = { amarelo: "#f5c518", verde: "#2fa84f", preto: "#1c1c1e", azul: "#1f6fd1", vermelho: "#d93a3a", tiffany: "#5fd3c4" };
function appOrigin(req: Request) {
  const fixed = process.env.PUBLIC_APP_URL?.replace(/\/+$/, "");
  if (fixed) return fixed;
  const proto = String(req.headers["x-forwarded-proto"] ?? req.protocol).split(",")[0];
  return `${proto}://${req.headers["x-forwarded-host"] ?? req.headers.host}`;
}
async function cardData(req: Request, child: typeof childrenTable.$inferSelect): Promise<CardData> {
  let code = child.bandCode;
  if (!code) { code = newBandCode(); await db.update(childrenTable).set({ bandCode: code }).where(eq(childrenTable.id, child.id)); }
  const people = await db.select({ name: contactsTable.name }).from(contactsTable).where(eq(contactsTable.childId, child.id));
  const appUrl = appOrigin(req);
  return { childId: child.id, name: child.preferredName || child.name, code, color: BAND_HEX[child.bandColor ?? ""] ?? BAND_HEX.tiffany, url: `${appUrl}/p/${code}`, people: people.map((p) => p.name), appUrl };
}

/** Cartão da criança no celular dos pais: o QR vale como a pulseira (mesmo link /p/CÓDIGO). */
router.get("/children/:childId/card", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const child = await ownedChild(Number(idParam(req.params.childId)), userId);
  if (!child) { res.status(404).json({ error: "Criança não encontrada" }); return; }
  const card = await cardData(req, child);
  res.json({ ...card, photoUrl: child.photoUrl, size: child.bandSize, wallet: walletStatus() });
});

router.get("/children/:childId/wallet/apple", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const child = await ownedChild(Number(idParam(req.params.childId)), userId);
  if (!child) { res.status(404).json({ error: "Criança não encontrada" }); return; }
  if (!walletStatus().apple) { res.status(503).json({ error: "Apple Wallet ainda não está configurado" }); return; }
  const staticDir = process.env.STATIC_DIR ? path.resolve(process.env.STATIC_DIR) : "";
  try {
    const buf = await applePass(await cardData(req, child), staticDir);
    res.setHeader("Content-Type", "application/vnd.apple.pkpass");
    res.setHeader("Content-Disposition", `attachment; filename="elo-${child.id}.pkpass"`);
    res.send(buf);
  } catch (err) {
    req.log?.error({ err }, "apple wallet pass");
    res.status(500).json({ error: "Não deu para gerar o cartão do Apple Wallet" });
  }
});

router.get("/children/:childId/wallet/google", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const child = await ownedChild(Number(idParam(req.params.childId)), userId);
  if (!child) { res.status(404).json({ error: "Criança não encontrada" }); return; }
  if (!walletStatus().google) { res.status(503).json({ error: "Google Carteira ainda não está configurado" }); return; }
  try { res.json({ url: googleSaveUrl(await cardData(req, child)) }); }
  catch (err) { req.log?.error({ err }, "google wallet"); res.status(500).json({ error: "Não deu para gerar o cartão do Google Carteira" }); }
});

router.post("/children/:childId/band/replace", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const child = await ownedChild(Number(idParam(req.params.childId)), userId);
  if (!child) { res.status(404).json({ error: "Criança não encontrada" }); return; }
  const code = newBandCode();
  const [updated] = await db.update(childrenTable).set({ bandCode: code, bandLinkedAt: null, bandColor: null, bandSize: null }).where(eq(childrenTable.id, child.id)).returning();
  if (child.bandCode) await levaPlano(child.bandCode, code);
  await addNotification(userId, "Pulseira bloqueada", `A pulseira antiga de ${child.preferredName || child.name} não vale mais. Enquanto a nova não chega, use o cartão no celular.`, "security");
  res.json({ code: updated.bandCode, color: null, size: null, active: false, linkedAt: null });
});

export default router;
