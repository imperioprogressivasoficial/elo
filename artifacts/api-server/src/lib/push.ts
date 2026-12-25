import webpush from "web-push";
import { eq, type SQL } from "drizzle-orm";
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

/** Aviso de uma viagem em andamento: saiu, chegando, embarcou, chegou. */
export const avisoDaViagem = (title: string) => !/não /i.test(title) && /^(A van|O carro|O ônibus) (de .+ (saiu|chegou na escola)|está chegando|chegou)| (des)?embarcou | está chegando (em casa|na escola)| é a próxima parada/i.test(title);

/** Manda o aviso para todos os celulares da pessoa. Celular que saiu (404/410) é removido. */
type Aviso = { title: string; body: string; url?: string; tag?: string; viagem?: boolean; foto?: string; /** Cartão da viagem: o aparelho desenha a barra. */ vivo?: object; silencio?: boolean };
type Serve = (endpoint: string) => boolean;
export const sendPush = (userId: number, payload: Aviso, serve?: Serve) => envia(eq(pushSubscriptionsTable.userId, userId), payload, serve);
/** O mesmo, para o celular do motorista. */
export const sendPushVan = (vanId: number, payload: Aviso, serve?: Serve) => envia(eq(pushSubscriptionsTable.vanId, vanId), payload, serve);
async function envia(quem: SQL, payload: Aviso, serve?: Serve) {
  const subs = (await db.select().from(pushSubscriptionsTable).where(quem)).filter((s) => !serve || serve(s.endpoint));
  if (!subs.length) return;
  const keys = await vapidKeys();
  const subject = process.env.PUBLIC_APP_URL?.replace(/\/+$/, "") || "https://elo.imperioacademyoficial.com";
  await Promise.all(subs.map(async (sub) => {
    try {
      await webpush.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        JSON.stringify(payload),
        { vapidDetails: { subject, publicKey: keys.publicKey, privateKey: keys.privateKey }, TTL: payload.silencio ? 5 * 60 : 60 * 60, urgency: payload.silencio ? "normal" : "high", ...(payload.silencio && payload.tag && { topic: payload.tag.replace(/[^A-Za-z0-9_-]/g, "-").slice(0, 32) }) },
      );
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) await db.delete(pushSubscriptionsTable).where(eq(pushSubscriptionsTable.id, sub.id));
      else logger.warn({ err: error, status }, "Aviso no celular não enviado");
    }
  }));
}
