import { falaVeiculo } from "../lib/veiculo";
import { Router, type IRouter, type Request, type Response } from "express";
import { and, desc, eq, gt, inArray, isNull, or } from "drizzle-orm";
import { childrenTable, db, vanLogTable, vansTable } from "@workspace/db";
import { getUser } from "../lib/auth";
import { addNotification, brTime, familyOwnerId, ownerId, sentidoDe, vanByCode, type DriverAccess } from "./elo";
import { absencesOn, isAbsent } from "../lib/faltas";
import { comTrajeto } from "../lib/trajetos";
import { allowed } from "../lib/limite";
import { objectStorage, sendPhoto } from "./storage";

/**
 * Livro de ocorrências da van. O motorista registra em dois toques o que aconteceu no trajeto; a família da criança
 * recebe na hora, com hora e local, e marca "ciente". Nada é apagado: vira o histórico do transporte.
 */
const router: IRouter = Router();

/** Tipos de ocorrência. `alert`: chega sempre (não dá para desligar). `van`: pode valer para a van toda. */
export const KINDS = {
  atraso: { label: "Atraso no trajeto", van: true, alert: false, todos: true },
  objeto: { label: "Esqueceu um objeto", van: true, alert: false },
  comportamento: { label: "Comportamento", van: false, alert: false },
  saude: { label: "Passou mal ou se machucou", van: false, alert: true },
  veiculo: { label: "Problema no veículo", van: true, alert: false, todos: true },
  outro: { label: "Outro", van: true, alert: false },
} as const;
type Kind = keyof typeof KINDS;
const isKind = (k: unknown): k is Kind => typeof k === "string" && k in KINDS;
const clean = (raw: unknown, max: number) => String(raw ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const nameOf = (kid: typeof childrenTable.$inferSelect) => kid.preferredName || kid.name;
const LINK = (id: number) => `/ocorrencias?id=${id}`, FOUND = (id: number) => `/esquecido/${id}`;
const vanFamilies = async (vanId: number) => [...new Set((await db.select({ familyId: childrenTable.familyId }).from(childrenTable).where(eq(childrenTable.vanId, vanId))).map((k) => k.familyId))];
/** Atraso do trajeto: quem avisou que não vai hoje não precisa saber. */
async function familiasDoTrajeto(van: typeof vansTable.$inferSelect) {
  const kids = await db.select({ id: childrenTable.id, familyId: childrenTable.familyId }).from(childrenTable).where(eq(childrenTable.vanId, van.id));
  const falta = await absencesOn(kids.map((k) => k.id), brTime().date), periodo = sentidoDe(await comTrajeto(van)).periodo;
  return [...new Set(kids.filter((k) => !isAbsent(falta.get(k.id), periodo)).map((k) => k.familyId))];
}
const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];

/** Uploads liberados para cada van (só esses caminhos podem virar foto de ocorrência): caminho → van, por 30 min. */
const issued = new Map<string, { vanId: number; at: number }>();
function origin(req: Request) {
  const configured = process.env.PUBLIC_APP_URL?.replace(/\/+$/, "");
  if (configured) return configured;
  return `${(req.get("x-forwarded-proto") || req.protocol).split(",")[0]}://${req.get("x-forwarded-host") || req.get("host")}`;
}
export { sendPhoto };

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
    lat: row.lat, lng: row.lng, hasPhoto: Boolean(row.photoPath), ackAt: row.ackAt, ackBy: row.ackBy, wish: row.returnWish, returnedAt: row.returnedAt, createdAt: row.createdAt, ...brTime(row.createdAt),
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
  res.json({ kinds: Object.entries(KINDS).map(([id, k]) => ({ id, label: k.label, van: k.van, alert: k.alert, todos: "todos" in k })), items: rows.map((row) => view(row, kids)) });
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
  // Atraso e problema no veículo valem para todos: as famílias e as escolas ficam sabendo.
  const ids = Array.isArray(req.body?.childIds) && !("todos" in KINDS[kind]) ? [...new Set((req.body.childIds as unknown[]).map(Number).filter(Number.isInteger))].slice(0, 30) : [];
  const kids = ids.length ? await db.select().from(childrenTable).where(and(inArray(childrenTable.id, ids), eq(childrenTable.vanId, van.id))) : [];
  if (ids.length && kids.length !== ids.length) { res.status(404).json({ error: "Criança não vinculada a esta van" }); return; }
  if (!kids.length && !KINDS[kind].van) { res.status(400).json({ error: "Escolha a criança" }); return; }
  if (kind === "objeto" && note.length < 3) { res.status(400).json({ error: `Diga o que ficou ${falaVeiculo(van).no}` }); return; }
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
  if (kind === "objeto") {
    // Com dono, só a família dele. Sem dono, todas as famílias da van veem a foto e uma delas diz que é do filho.
    for (const row of rows) {
      const kid = kids.find((k) => k.id === row.childId);
      if (kid) await addNotification(kid.familyId, `${nameOf(kid)} esqueceu algo ${falaVeiculo(van).no}`, `${base.driverName} achou: ${note}. Diga como quer receber.`, "van", `vanlog-${row.id}`, FOUND(row.id));
      else for (const familyId of await vanFamilies(van.id)) await addNotification(familyId, `Esqueceram algo ${falaVeiculo(van).no}`, `${base.driverName} achou: ${note}. Veja se é do seu filho.`, "van", `vanlog-${row.id}`, FOUND(row.id));
    }
  } else if (kids.length) {
    for (const row of rows) {
      const kid = kids.find((k) => k.id === row.childId)!;
      await addNotification(kid.familyId, `${nameOf(kid)}: ${label.toLowerCase()}`, `${base.driverName} registrou às ${time}${said}`, type, `vanlog-${row.id}`, LINK(row.id));
    }
  } else {
    for (const familyId of kind === "atraso" ? await familiasDoTrajeto(van) : await vanFamilies(van.id)) await addNotification(familyId, `Van: ${label.toLowerCase()}`, `${base.driverName} registrou às ${time}${said}`, type, `vanlog-${rows[0].id}`, LINK(rows[0].id));
  }
  const map = new Map(kids.map((kid) => [kid.id, kid]));
  res.status(201).json({ items: rows.map((row) => view(row, map)) });
});

/** Objetos que ainda estão com o motorista, com a resposta da família. */
router.get("/driver/:code/guardados", async (req, res): Promise<void> => {
  const van = await vanByCode(req.params.code);
  if (!van) { res.status(404).json({ error: "Van não encontrada" }); return; }
  const rows = await db.select().from(vanLogTable).where(and(eq(vanLogTable.vanId, van.id), eq(vanLogTable.kind, "objeto"), isNull(vanLogTable.returnedAt), gt(vanLogTable.createdAt, new Date(Date.now() - 30 * 86_400_000)))).orderBy(desc(vanLogTable.createdAt)).limit(30);
  const kids = await kidsById(rows.map((row) => row.childId));
  res.json({ guardados: rows.map((row) => view(row, kids)) });
});

/** O motorista entregou o objeto. */
router.post("/driver/:code/ocorrencias/:id/devolvido", async (req, res): Promise<void> => {
  const van = await vanByCode(req.params.code), id = Number(req.params.id);
  const [row] = van && Number.isInteger(id) ? await db.update(vanLogTable).set({ returnedAt: new Date() }).where(and(eq(vanLogTable.id, id), eq(vanLogTable.vanId, van.id), eq(vanLogTable.kind, "objeto"), isNull(vanLogTable.returnedAt))).returning() : [];
  if (!row) { res.status(404).json({ error: "Este objeto já foi devolvido" }); return; }
  const kid = (await kidsById([row.childId])).get(row.childId ?? 0);
  if (kid) await addNotification(kid.familyId, `Objeto de ${nameOf(kid)} devolvido`, `${(res.locals.access as DriverAccess).name} marcou como entregue: ${row.note}.`, "van", `vanlog-dev-${row.id}`, FOUND(row.id));
  res.json({ returnedAt: row.returnedAt });
});

/* ---------- Família ---------- */
/** Um objeto achado na van, para a família dizer se é dela e como quer receber. */
async function found(req: Request, res: Response) {
  const userId = await ownerId(req, res); if (!userId) return null;
  const id = Number(req.params.id);
  const [row] = Number.isInteger(id) ? await db.select().from(vanLogTable).where(and(eq(vanLogTable.id, id), eq(vanLogTable.kind, "objeto"))) : [];
  const kids = row ? await db.select().from(childrenTable).where(eq(childrenTable.familyId, await familyOwnerId(userId))) : [];
  const mine = row?.childId ? kids.filter((k) => k.id === row.childId) : [], riders = row ? kids.filter((k) => k.vanId === row.vanId) : [];
  if (!row || (!mine.length && !riders.length)) { res.status(404).json({ error: "Aviso não encontrado" }); return null; }
  return { userId, row, kids, riders, mine };
}
router.get("/ocorrencias/:id", async (req, res): Promise<void> => {
  const f = await found(req, res); if (!f) return;
  // Já tem dono em outra família: nada dela aparece aqui.
  if (f.row.childId && !f.mine.length) { res.json({ dono: "outro" }); return; }
  res.json({ dono: f.row.childId ? "meu" : null, item: view(f.row, new Map(f.kids.map((k) => [k.id, k]))), criancas: f.riders.map((k) => ({ id: k.id, name: nameOf(k), photoUrl: k.photoUrl })) });
});
router.post("/ocorrencias/:id/devolucao", async (req, res): Promise<void> => {
  const f = await found(req, res); if (!f) return;
  const como = req.body?.como;
  if (como !== "leva" && como !== "busca") { res.status(400).json({ error: "Escolha como quer receber" }); return; }
  if (f.row.childId && !f.mine.length) { res.status(409).json({ error: "Outra família já disse que é dela" }); return; }
  if (f.row.returnedAt) { res.status(409).json({ error: "Este objeto já foi devolvido" }); return; }
  const kid = f.mine[0] ?? f.riders.find((k) => k.id === Number(req.body?.childId)) ?? (f.riders.length === 1 ? f.riders[0] : undefined);
  if (!kid) { res.status(400).json({ error: "Escolha de qual criança é" }); return; }
  const by = ((await getUser(f.userId))?.name ?? "Família").trim().split(/\s+/)[0];
  // Duas famílias ao mesmo tempo: fica com quem respondeu primeiro.
  const [saved] = await db.update(vanLogTable).set({ childId: kid.id, returnWish: como, ackAt: f.row.ackAt ?? new Date(), ackBy: f.row.ackBy ?? by })
    .where(and(eq(vanLogTable.id, f.row.id), isNull(vanLogTable.returnedAt), f.row.childId ? eq(vanLogTable.childId, f.row.childId) : isNull(vanLogTable.childId))).returning();
  if (!saved) { res.status(409).json({ error: "Outra família já disse que é dela" }); return; }
  res.json({ dono: "meu", item: view(saved, new Map([[kid.id, kid]])), criancas: f.riders.map((k) => ({ id: k.id, name: nameOf(k), photoUrl: k.photoUrl })) });
});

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
