import { Router, type IRouter, type Request } from "express";
import { and, desc, eq, gt } from "drizzle-orm";
import { childrenTable, db, foundReportsTable, usersTable } from "@workspace/db";
import { addNotification, brTime, ownedChild, ownerId, parseBandCode } from "./elo";
import { objectStorage } from "./storage";

/**
 * Achou a criança? Um celular de fora da família abre /p/CÓDIGO (QR ou NFC) e pode avisar a família na hora, com a
 * localização, sem instalar nada e sem ver o telefone dos pais. Com o "modo perdido" ligado pelos pais, a página mostra
 * nome, foto, recado e o botão de ligar. Desligado, não mostra nenhum dado da criança.
 */
const router: IRouter = Router();

export const firstName = (child: typeof childrenTable.$inferSelect) => (child.preferredName || child.name).trim().split(/\s+/)[0];
export const ipOf = (req: Request) => String(req.headers["x-forwarded-for"] ?? req.ip ?? "?").split(",")[0].trim();
const digits = (raw: unknown, max = 20) => String(raw ?? "").replace(/\D/g, "").slice(0, max);
const text = (raw: unknown, max: number) => String(raw ?? "").replace(/\s+/g, " ").trim().slice(0, max);
export const coord = (raw: unknown, limit: number) => { const n = Number(raw); return Number.isFinite(n) && Math.abs(n) <= limit && raw !== null && raw !== "" ? n : null; };

export async function childByBand(raw: unknown) {
  const code = parseBandCode(raw);
  if (!code) return { code: null, child: undefined };
  const [child] = await db.select().from(childrenTable).where(eq(childrenTable.bandCode, code));
  return { code, child };
}

/** Janela simples em memória: no máximo `max` vezes por `ms` para a mesma chave. */
const windows = new Map<string, number[]>();
export function allowed(key: string, max: number, ms: number) {
  const now = Date.now();
  const recent = (windows.get(key) ?? []).filter((at) => now - at < ms);
  if (recent.length >= max) { windows.set(key, recent); return false; }
  recent.push(now); windows.set(key, recent);
  if (windows.size > 5000) for (const [k, v] of windows) if (!v.some((at) => now - at < ms)) windows.delete(k);
  return true;
}

/** Já passou do limite? Só olha, sem contar. */
export const cheio = (key: string, max: number, ms: number) => (windows.get(key) ?? []).filter((at) => Date.now() - at < ms).length >= max;

/** Guarda o aviso de quem encontrou (localização, nome, telefone e recado são opcionais). */
export async function createFoundReport(child: typeof childrenTable.$inferSelect, body: Record<string, unknown>) {
  const lat = coord(body.lat, 90), lng = coord(body.lng, 180);
  const hasPlace = lat !== null && lng !== null;
  const phone = digits(body.phone);
  const [report] = await db.insert(foundReportsTable).values({
    childId: child.id, lat: hasPlace ? lat : null, lng: hasPlace ? lng : null, accuracy: hasPlace ? coord(body.accuracy, 1e6) : null, locatedAt: hasPlace ? new Date() : null,
    finderName: text(body.name, 60) || null, finderPhone: phone.length >= 10 ? phone : null, message: text(body.message, 280) || null,
  }).returning();
  return report;
}

/** A localização chegou depois (o GPS demora): completa o aviso. */
export async function placeFoundReport(reportId: number, body: Record<string, unknown>) {
  const lat = coord(body.lat, 90), lng = coord(body.lng, 180);
  if (lat === null || lng === null) return null;
  const [report] = await db.update(foundReportsTable).set({ lat, lng, accuracy: coord(body.accuracy, 1e6), locatedAt: new Date() }).where(eq(foundReportsTable.id, reportId)).returning();
  return report;
}

function publicView(child: typeof childrenTable.$inferSelect) {
  if (!child.lostSince) return { known: true, lost: false };
  const photo = child.photoUrl?.startsWith("/objects/") ? `/api/pulseira/${child.bandCode}/foto` : child.photoUrl;
  return { known: true, lost: true, name: firstName(child), photoUrl: photo || null, phone: child.lostPhone, note: child.lostNote, since: child.lostSince };
}

/** Foto da criança para quem achou: só existe enquanto o modo perdido estiver ligado. */
router.get("/pulseira/:code/foto", async (req, res): Promise<void> => {
  const { child } = await childByBand(req.params.code);
  if (!child?.lostSince || !child.photoUrl?.startsWith("/objects/")) { res.status(404).json({ error: "Sem foto" }); return; }
  try {
    const object = await objectStorage.openObjectEntity(child.photoUrl);
    res.setHeader("Content-Type", object.contentType);
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    object.stream.pipe(res);
  } catch { res.status(404).json({ error: "Sem foto" }); }
});

/** O que um celular de fora vê ao ler a pulseira. */
router.get("/pulseira/:code", async (req, res): Promise<void> => {
  const { child } = await childByBand(req.params.code);
  if (!child) { res.json({ known: false, lost: false }); return; }
  res.json(publicView(child));
});

/** A página pública abriu: a família fica sabendo que a pulseira foi lida fora do círculo (no máximo um aviso a cada 10 min). */
router.post("/pulseira/:code/lida", async (req, res): Promise<void> => {
  const { code, child } = await childByBand(req.params.code);
  if (!child || !code) { res.sendStatus(204); return; }
  if (!allowed(`lida:${ipOf(req)}`, 20, 60 * 60_000)) { res.sendStatus(204); return; }
  const bucket = Math.floor(Date.now() / (10 * 60_000));
  const { time } = brTime();
  await addNotification(child.familyId, `Pulseira de ${firstName(child)} lida`, `Um celular fora da família abriu a pulseira às ${time}. Se a pessoa avisar que encontrou, você recebe outro aviso com a localização.`, "tap", `tap-${child.id}-${bucket}`);
  res.sendStatus(204);
});

/** "Encontrei esta criança": avisa a família na hora, com localização e contato de quem achou (os dois opcionais). */
router.post("/pulseira/:code/encontrei", async (req, res): Promise<void> => {
  const { code, child } = await childByBand(req.params.code);
  if (!child || !code) { res.status(404).json({ error: "Esta pulseira não está ativa. Procure um segurança, a polícia ou a escola mais próxima." }); return; }
  if (!allowed(`achei-ip:${ipOf(req)}`, 6, 10 * 60_000) || !allowed(`achei-band:${child.id}`, 20, 60 * 60_000)) {
    res.status(429).json({ error: "A família já recebeu vários avisos. Aguarde alguns minutos." }); return;
  }
  const report = await createFoundReport(child, req.body ?? {});
  const { finderName, finderPhone } = report;
  const hasPlace = report.lat !== null && report.lng !== null;
  const who = finderName ?? "Uma pessoa";
  const did = ["leu a pulseira", hasPlace ? "mandou a localização" : null, finderPhone ? "deixou o telefone" : null].filter(Boolean) as string[];
  const said = did.length > 1 ? `${did.slice(0, -1).join(", ")} e ${did[did.length - 1]}` : did[0];
  await addNotification(child.familyId, `Alguém encontrou ${firstName(child)}`, `${who} ${said}. Toque para ver.`, "found", `found-${report.id}`, `/achado/${report.id}`);
  res.status(201).json({ ok: true, lost: Boolean(child.lostSince), phone: child.lostSince ? child.lostPhone : null });
});

/** Pais: um aviso de "encontrei" com mapa e contato de quem achou. */
router.get("/achados/:id", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const id = Number(req.params.id);
  const [report] = Number.isInteger(id) ? await db.select().from(foundReportsTable).where(eq(foundReportsTable.id, id)) : [];
  const child = report ? await ownedChild(report.childId, userId) : undefined;
  if (!report || !child) { res.status(404).json({ error: "Aviso não encontrado" }); return; }
  const others = await db.select().from(foundReportsTable)
    .where(and(eq(foundReportsTable.childId, child.id), gt(foundReportsTable.createdAt, new Date(report.createdAt.getTime() - 6 * 60 * 60_000))))
    .orderBy(desc(foundReportsTable.createdAt)).limit(10);
  res.json({ report, child: { id: child.id, name: child.preferredName || child.name, photoUrl: child.photoUrl, lost: Boolean(child.lostSince) }, recent: others.filter((o) => o.id !== report.id) });
});

/** Modo perdido: ver e ligar/desligar. O telefone padrão é o do titular. */
router.get("/children/:childId/perdido", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const child = await ownedChild(Number(req.params.childId), userId);
  if (!child) { res.status(404).json({ error: "Criança não encontrada" }); return; }
  const [me] = await db.select({ phone: usersTable.phone }).from(usersTable).where(eq(usersTable.id, userId));
  res.json({ lost: Boolean(child.lostSince), since: child.lostSince, phone: child.lostPhone ?? digits(me?.phone), note: child.lostNote ?? "" });
});

router.put("/children/:childId/perdido", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const child = await ownedChild(Number(req.params.childId), userId);
  if (!child) { res.status(404).json({ error: "Criança não encontrada" }); return; }
  const on = req.body?.on === true;
  const phone = digits(req.body?.phone);
  if (on && phone.length < 10) { res.status(400).json({ error: "Informe um telefone com DDD para quem encontrar ligar" }); return; }
  const note = text(req.body?.note, 200) || null;
  const [updated] = await db.update(childrenTable)
    .set(on ? { lostSince: child.lostSince ?? new Date(), lostPhone: phone, lostNote: note } : { lostSince: null })
    .where(eq(childrenTable.id, child.id)).returning();
  if (on !== Boolean(child.lostSince)) {
    await addNotification(userId, on ? `Modo perdido ligado` : `Modo perdido desligado`,
      on ? `Quem ler a pulseira de ${firstName(child)} vê a foto, o recado e o botão para ligar.` : `A pulseira de ${firstName(child)} voltou a não mostrar nenhum dado.`, "security");
  }
  res.json({ lost: Boolean(updated.lostSince), since: updated.lostSince, phone: updated.lostPhone ?? phone, note: updated.lostNote ?? "" });
});

export default router;
