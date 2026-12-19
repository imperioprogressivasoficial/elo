import webpush from "web-push";
import { eq } from "drizzle-orm";
import { db, pushSubscriptionsTable, settingsTable } from "@workspace/db";
import { logger } from "./logger";

/** Chaves VAPID: geradas no primeiro uso e guardadas no banco (nunca no repositório). */
let vapid: Promise<{ publicKey: string; privateKey: string }> | null = null;

async function loadVapid() {
  const [row] = await db.select().from(settingsTable).where(eq(settingsTable.key, "vapid"));
  if (row) return JSON.parse(row.value) as { publicKey: string; privateKey: string };
  const keys = webpush.generateVAPIDKeys();
  await db.insert(settingsTable).values({ key: "vapid", value: JSON.stringify(keys) }).onConflictDoNothing();
  const [saved] = await db.select().from(settingsTable).where(eq(settingsTable.key, "vapid"));
  return JSON.parse(saved.value) as { publicKey: string; privateKey: string };
}

export async function vapidKeys() {
  vapid ??= loadVapid().catch((error) => { vapid = null; throw error; });
  return vapid;
}

export async function vapidPublicKey() {
  return (await vapidKeys()).publicKey;
}

/** Manda o aviso para todos os celulares da pessoa. Celular que saiu (404/410) é removido. */
export async function sendPush(userId: number, payload: { title: string; body: string; url?: string; tag?: string }) {
  const subs = await db.select().from(pushSubscriptionsTable).where(eq(pushSubscriptionsTable.userId, userId));
  if (!subs.length) return;
  const keys = await vapidKeys();
  const subject = process.env.PUBLIC_APP_URL?.replace(/\/+$/, "") || "https://elo.imperioprogressivas.com.br";
  await Promise.all(subs.map(async (sub) => {
    try {
      await webpush.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        JSON.stringify(payload),
        { vapidDetails: { subject, publicKey: keys.publicKey, privateKey: keys.privateKey }, TTL: 60 * 60, urgency: "high" },
      );
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) await db.delete(pushSubscriptionsTable).where(eq(pushSubscriptionsTable.id, sub.id));
      else logger.warn({ err: error, status }, "Aviso no celular não enviado");
    }
  }));
}
