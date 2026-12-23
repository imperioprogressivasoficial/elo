import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import type { Request, Response } from "express";
import { and, eq, gt, inArray } from "drizzle-orm";
import { db, sessionsTable, usersTable } from "@workspace/db";

const SESSION_COOKIE = "elo_session";
const SESSION_DAYS = 14;

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const key = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${key}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, key] = stored.split(":");
  if (!salt || !key) return false;
  const candidate = scryptSync(password, salt, 64);
  const expected = Buffer.from(key, "hex");
  return expected.length === candidate.length && timingSafeEqual(candidate, expected);
}

/** Quem criou a conta com Google ou Apple ainda não tem senha própria. */
export const SEM_SENHA = "social";
export const temSenha = (user: { passwordHash: string }) => user.passwordHash !== SEM_SENHA;

const aparelho = (req: Request) => (req.get("user-agent") ?? "").slice(0, 300) || null;
/** A sessão do pedido (cookie ou token). O número completo nunca sai do servidor. */
export const sessionIdOf = (req: Request): string | null => getBearerToken(req) ?? req.cookies?.[SESSION_COOKIE] ?? null;

export async function createSession(userId: number, res: Response): Promise<string> {
  const id = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await db.insert(sessionsTable).values({ id, userId, expiresAt, userAgent: aparelho(res.req), createdAt: new Date(), lastSeenAt: new Date() });
  res.cookie(SESSION_COOKIE, id, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: SESSION_DAYS * 24 * 60 * 60 * 1000,
  });
  return id;
}

export async function destroySession(req: Request, res: Response): Promise<void> {
  const ids = [req.cookies?.[SESSION_COOKIE], getBearerToken(req)].filter((id): id is string => Boolean(id));
  if (ids.length) await db.delete(sessionsTable).where(inArray(sessionsTable.id, ids));
  res.clearCookie(SESSION_COOKIE);
}

export async function getSessionUserId(req: Request): Promise<number | null> {
  const id = sessionIdOf(req);
  if (!id) return null;
  const [session] = await db
    .select({ userId: sessionsTable.userId, lastSeenAt: sessionsTable.lastSeenAt })
    .from(sessionsTable)
    .where(and(eq(sessionsTable.id, id), gt(sessionsTable.expiresAt, new Date())));
  // Último uso, no máximo uma gravação a cada 10 min. Não segura a resposta.
  if (session && (!session.lastSeenAt || Date.now() - session.lastSeenAt.getTime() > 600_000)) db.update(sessionsTable).set({ lastSeenAt: new Date(), userAgent: aparelho(req) }).where(eq(sessionsTable.id, id)).catch(() => undefined);
  return session?.userId ?? null;
}

function getBearerToken(req: Request): string | null {
  const authorization = req.get("authorization");
  const match = authorization?.match(/^Bearer ([a-f0-9]{64})$/i);
  return match?.[1] ?? null;
}

export async function getUser(userId: number) {
  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, userId));
  return user;
}

export function publicUser(user: {
  id: number;
  name: string;
  email: string;
  phone: string;
  relationship: string;
  role: string;
  photoUrl?: string | null;
  passwordHash?: string;
}) {
  return { id: user.id, name: user.name, email: user.email, phone: user.phone, relationship: user.relationship, role: user.role, photoUrl: user.photoUrl ?? null, hasPassword: user.passwordHash !== SEM_SENHA };
}