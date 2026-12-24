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

/** Em que ponto da viagem o aviso está: 1 saiu, 2 chegando para buscar, 3 a bordo, 4 perto do destino, 5 chegou. */
export function passoDaViagem(title: string): number | null {
  if (/não /i.test(title)) return null;
  if (/^A van de .+ saiu/i.test(title)) return 1;
  if (/^A van (está chegando|chegou)/i.test(title)) return 2;
  if (/^A van de .+ chegou na escola/i.test(title)) return 4;
  if (/ desembarcou /i.test(title)) return 5;
  if (/ embarcou /i.test(title)) return 3;
  if (/ está chegando (em casa|na escola)/i.test(title)) return 4;
  return null;
}

/** Manda o aviso para todos os celulares da pessoa. Celular que saiu (404/410) é removido. */
export async function sendPush(userId: number, payload: { title: string; body: string; url?: string; tag?: string; passo?: number; foto?: string }) {
  const subs = await db.select().from(pushSubscriptionsTable).where(eq(pushSubscriptionsTable.userId, userId));
  if (!subs.length) return;
  const keys = await vapidKeys();
  const subject = process.env.PUBLIC_APP_URL?.replace(/\/+$/, "") || "https://elo.imperioacademyoficial.com";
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
