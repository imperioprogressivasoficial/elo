import { Router, type IRouter, type Request, type Response } from "express";
import { and, desc, eq, gt, inArray, isNull, or } from "drizzle-orm";
import { childrenTable, db, vanLogTable, vansTable } from "@workspace/db";
import { getUser } from "../lib/auth";
import { addNotification, brTime, familyOwnerId, ownerId, vanByCode, type DriverAccess } from "./elo";
import { allowed } from "./achados";
import { objectStorage } from "./storage";

/**
 * Livro de ocorrências da van. O motorista registra em dois toques o que aconteceu no trajeto; a família da criança
 * recebe na hora, com hora e local, e marca "ciente". Nada é apagado: vira o histórico do transporte.
 */
const router: IRouter = Router();

/** Tipos de ocorrência. `alert`: chega sempre (não dá para desligar). `van`: pode valer para a van toda. */
export const KINDS = {
  atraso: { label: "Atraso no trajeto", van: true, alert: false },
  objeto: { label: "Esqueceu um objeto na van", van: false, alert: false },
  comportamento: { label: "Comportamento", van: false, alert: false },
  saude: { label: "Passou mal ou se machucou", van: false, alert: true },
  veiculo: { label: "Problema no veículo", van: true, alert: false },
  outro: { label: "Outro", van: true, alert: false },
} as const;
type Kind = keyof typeof KINDS;
const isKind = (k: unknown): k is Kind => typeof k === "string" && k in KINDS;
const clean = (raw: unknown, max: number) => String(raw ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const nameOf = (kid: typeof childrenTable.$inferSelect) => kid.preferredName || kid.name;
const LINK = (id: number) => `/ocorrencias?id=${id}`;
const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];

/** Uploads liberados para cada van (só esses caminhos podem virar foto de ocorrência): caminho → van, por 30 min. */
const issued = new Map<string, { vanId: number; at: number }>();
function origin(req: Request) {
  const configured = process.env.PUBLIC_APP_URL?.replace(/\/+$/, "");
  if (configured) return configured;
  return `${(req.get("x-forwarded-proto") || req.protocol).split(",")[0]}://${req.get("x-forwarded-host") || req.get("host")}`;
}
/** Entrega a foto só se for imagem de verdade; nada de HTML servido pelo nosso domínio. */
export async function sendPhoto(res: Response, path: string | null) {
  if (!path) { res.status(404).json({ error: "Sem foto" }); return; }
  try {
    const object = await objectStorage.openObjectEntity(path);
    if (!PHOTO_TYPES.includes(object.contentType)) { res.status(415).json({ error: "Arquivo inválido" }); return; }
    res.setHeader("Content-Type", object.contentType);
    res.setHeader("Content-Length", object.size);
    res.setHeader("Cache-Control", "private, max-age=3600");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
    object.stream.pipe(res);
  } catch { res.status(404).json({ error: "Sem foto" }); }
}

/** Endereço para o celular enviar uma foto; só este caminho vale depois, e só para esta van. */
export async function issueUpload(req: Request, vanId: number) {
  const uploadURL = await objectStorage.getObjectEntityUploadURL(origin(req));
  const objectPath = objectStorage.normalizeObjectEntityPath(uploadURL);
  const now = Date.now();
  for (const [k, v] of issued) if (now - v.at > 30 * 60_000) issued.delete(k);
  issued.set(objectPath, { vanId, at: now });
  return { uploadURL, objectPath };
}
export async function takeUpload(path: unknown, vanId: number): Promise<string | null> {
  if (typeof path !== "string" || issued.get(path)?.vanId !== vanId) return null;
  const ok = await objectStorage.openObjectEntity(path).then((o) => { (o.stream as NodeJS.ReadableStream & { destroy?: () => void }).destroy?.(); return PHOTO_TYPES.includes(o.contentType); }).catch(() => false);
  if (!ok) return null;
  issued.delete(path);
  return path;
}

type Row = typeof vanLogTable.$inferSelect;
function view(row: Row, kids: Map<number, typeof childrenTable.$inferSelect>) {
  const kid = row.childId ? kids.get(row.childId) : undefined;
  return {
    id: row.id, kind: row.kind, label: isKind(row.kind) ? KINDS[row.kind].label : "Ocorrência", alert: isKind(row.kind) && KINDS[row.kind].alert,
    note: row.note, driverName: row.driverName, childId: row.childId, childName: kid ? nameOf(kid) : null, childPhotoUrl: kid?.photoUrl ?? null,
    lat: row.lat, lng: row.lng, hasPhoto: Boolean(row.photoPath), ackAt: row.ackAt, ackBy: row.ackBy, createdAt: row.createdAt, ...brTime(row.createdAt),
  };
}
async function kidsById(ids: (number | null)[]) {
  const list = [...new Set(ids.filter((id): id is number => typeof id === "number"))];
  const rows = list.length ? await db.select().from(childrenTable).where(inArray(childrenTable.id, list)) : [];
  return new Map(rows.map((kid) => [kid.id, kid]));
}

/* ---------- Motorista ---------- */
router.get("/driver/:code/ocorrencias", async (req, res): Promise<void> => {
  const van = await vanByCode(req.params.code);
  if (!van) { res.status(404).json({ error: "Van não encontrada" }); return; }
  const rows = await db.select().from(vanLogTable)
    .where(and(eq(vanLogTable.vanId, van.id), gt(vanLogTable.createdAt, new Date(Date.now() - 7 * 86_400_000))))
    .orderBy(desc(vanLogTable.createdAt)).limit(40);
  const kids = await kidsById(rows.map((row) => row.childId));
  res.json({ kinds: Object.entries(KINDS).map(([id, k]) => ({ id, label: k.label, van: k.van, alert: k.alert })), items: rows.map((row) => view(row, kids)) });
});

/** O motorista pede onde enviar a foto (o celular já reduz a imagem antes). */
router.post("/driver/:code/ocorrencias/foto-url", async (req, res): Promise<void> => {
  const van = await vanByCode(req.params.code);
  if (!van) { res.status(404).json({ error: "Van não encontrada" }); return; }
  if (!allowed(`vanphoto:${van.id}`, 40, 60 * 60_000)) { res.status(429).json({ error: "Muitas fotos seguidas. Aguarde alguns minutos." }); return; }
  res.json(await issueUpload(req, van.id));
});

router.get("/driver/:code/criancas/:id/foto", async (req, res): Promise<void> => {
  const van = await vanByCode(req.params.code), id = Number(req.params.id);
  const [kid] = van && Number.isInteger(id) ? await db.select({ photoUrl: childrenTable.photoUrl }).from(childrenTable).where(and(eq(childrenTable.id, id), eq(childrenTable.vanId, van.id))) : [];
  await sendPhoto(res, kid?.photoUrl?.startsWith("/objects/") ? kid.photoUrl : null);
});

router.get("/driver/:code/ocorrencias/:id/foto", async (req, res): Promise<void> => {
  const van = await vanByCode(req.params.code);
  const id = Number(req.params.id);
  const [row] = van && Number.isInteger(id) ? await db.select().from(vanLogTable).where(and(eq(vanLogTable.id, id), eq(vanLogTable.vanId, van.id))) : [];
  await sendPhoto(res, row?.photoPath ?? null);
});

router.post("/driver/:code/ocorrencias", async (req, res): Promise<void> => {
  const van = await vanByCode(req.params.code);
  if (!van) { res.status(404).json({ error: "Van não encontrada" }); return; }
  const kind = req.body?.kind;
  if (!isKind(kind)) { res.status(400).json({ error: "Escolha o tipo da ocorrência" }); return; }
  const note = clean(req.body?.note, 400);
  const ids = Array.isArray(req.body?.childIds) ? [...new Set((req.body.childIds as unknown[]).map(Number).filter(Number.isInteger))].slice(0, 30) : [];
  const kids = ids.length ? await db.select().from(childrenTable).where(and(inArray(childrenTable.id, ids), eq(childrenTable.vanId, van.id))) : [];
  if (ids.length && kids.length !== ids.length) { res.status(404).json({ error: "Criança não vinculada a esta van" }); return; }
  if (!kids.length && !KINDS[kind].van) { res.status(400).json({ error: "Escolha a criança" }); return; }
  if (kind === "outro" && note.length < 3) { res.status(400).json({ error: "Escreva o que aconteceu" }); return; }
  if (!allowed(`vanlog:${van.id}`, 30, 60 * 60_000)) { res.status(429).json({ error: "Muitas ocorrências seguidas. Aguarde alguns minutos." }); return; }

  // Foto: só um caminho que esta van acabou de receber para enviar, e que já tem uma imagem salva.
  let photoPath: string | null = null;
  if (typeof req.body?.photo === "string" && req.body.photo) {
    photoPath = await takeUpload(req.body.photo, van.id);
    if (!photoPath) { res.status(400).json({ error: "A foto não chegou. Tire de novo." }); return; }
  }
  const fresh = van.locationAt && Date.now() - van.locationAt.getTime() < 15 * 60_000;
  const base = { vanId: van.id, kind, note, photoPath, driverName: (res.locals.access as DriverAccess).name, lat: fresh ? van.lat : null, lng: fresh ? van.lng : null };
  const rows = await db.insert(vanLogTable).values(kids.length ? kids.map((kid) => ({ ...base, childId: kid.id })) : [{ ...base, childId: null }]).returning();
  const { time } = brTime();
  const label = KINDS[kind].label;
  const said = (note ? `: “${note}”` : ".") + (photoPath ? " Com foto." : "");
  // Aviso que não pode ser desligado (saúde) usa um tipo sem grupo de preferência.
  const type = KINDS[kind].alert ? "vanalert" : "van";
  if (kids.length) {
    for (const row of rows) {
      const kid = kids.find((k) => k.id === row.childId)!;
      await addNotification(kid.familyId, `${nameOf(kid)}: ${label.toLowerCase()}`, `${base.driverName} registrou às ${time}${said}`, type, `vanlog-${row.id}`, LINK(row.id));
    }
  } else {
    const families = [...new Set((await db.select({ familyId: childrenTable.familyId }).from(childrenTable).where(eq(childrenTable.vanId, van.id))).map((k) => k.familyId))];
    for (const familyId of families) await addNotification(familyId, `Van: ${label.toLowerCase()}`, `${base.driverName} registrou às ${time}${said}`, type, `vanlog-${rows[0].id}`, LINK(rows[0].id));
  }
  const map = new Map(kids.map((kid) => [kid.id, kid]));
  res.status(201).json({ items: rows.map((row) => view(row, map)) });
});

/* ---------- Família ---------- */
/** Ocorrências das crianças da família e as da van toda das vans em que elas andam (últimos 60 dias). */
router.get("/ocorrencias", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const root = await familyOwnerId(userId);
  const kids = await db.select().from(childrenTable).where(eq(childrenTable.familyId, root));
  const kidIds = kids.map((kid) => kid.id);
  const vanIds = [...new Set(kids.map((kid) => kid.vanId).filter((id): id is number => typeof id === "number"))];
  const since = new Date(Date.now() - 60 * 86_400_000);
  const scope = [
    kidIds.length ? inArray(vanLogTable.childId, kidIds) : undefined,
    vanIds.length ? and(isNull(vanLogTable.childId), inArray(vanLogTable.vanId, vanIds)) : undefined,
  ].filter(Boolean);
  const rows = scope.length ? await db.select().from(vanLogTable).where(and(gt(vanLogTable.createdAt, since), or(...scope))).orderBy(desc(vanLogTable.createdAt)).limit(80) : [];
  const vans = vanIds.length ? await db.select({ id: vansTable.id, driverName: vansTable.driverName, code: vansTable.code }).from(vansTable).where(inArray(vansTable.id, vanIds)) : [];
  res.json({ items: rows.map((row) => view(row, new Map(kids.map((kid) => [kid.id, kid])))), vans: vans.map((v) => ({ id: v.id, driverName: v.driverName })) });
});

/** Foto da ocorrência para a família: da criança dela, ou da van toda em que a criança anda. */
router.get("/ocorrencias/:id/foto", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const id = Number(req.params.id);
  const [row] = Number.isInteger(id) ? await db.select().from(vanLogTable).where(eq(vanLogTable.id, id)) : [];
  const root = await familyOwnerId(userId);
  const kids = row ? await db.select().from(childrenTable).where(eq(childrenTable.familyId, root)) : [];
  const mine = row && (row.childId ? kids.some((k) => k.id === row.childId) : kids.some((k) => k.vanId === row.vanId));
  await sendPhoto(res, mine ? row!.photoPath : null);
});

router.post("/ocorrencias/:id/ciente", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const id = Number(req.params.id);
  const [row] = Number.isInteger(id) ? await db.select().from(vanLogTable).where(eq(vanLogTable.id, id)) : [];
  const [kid] = row?.childId ? await db.select().from(childrenTable).where(eq(childrenTable.id, row.childId)) : [];
  if (!row || !kid || kid.familyId !== await familyOwnerId(userId)) { res.status(404).json({ error: "Ocorrência não encontrada" }); return; }
  if (row.ackAt) { res.json({ ackAt: row.ackAt, ackBy: row.ackBy }); return; }
  const me = await getUser(userId);
  const by = (me?.name ?? "Família").trim().split(/\s+/)[0];
  const [saved] = await db.update(vanLogTable).set({ ackAt: new Date(), ackBy: by }).where(and(eq(vanLogTable.id, id), isNull(vanLogTable.ackAt))).returning();
  res.json({ ackAt: saved?.ackAt ?? row.ackAt, ackBy: saved?.ackBy ?? row.ackBy });
});

export default router;
