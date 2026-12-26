import { Router, type IRouter, type Request, type Response } from "express";
import { RequestUploadUrlBody, RequestUploadUrlResponse } from "@workspace/api-zod";
import { and, eq } from "drizzle-orm";
import { childDocumentsTable, childrenTable, db, usersTable } from "@workspace/db";
import { getSessionUserId } from "../lib/auth";
import { ObjectNotFoundError, ObjectStorageService } from "../lib/objectStorage";

const router: IRouter = Router();
const objectStorage = new ObjectStorageService();

/** Só PDF e foto abrem na tela. O resto (uma página HTML, por exemplo) sai como arquivo para baixar, sem rodar nada no endereço do app. */
export function tipoSeguro(res: Response, contentType: string): boolean {
  const tipo = contentType.split(";")[0].trim().toLowerCase(), foto = /^image\/(jpe?g|png|webp|gif|heic|heif)$/.test(tipo), abre = foto || tipo === "application/pdf";
  res.setHeader("Content-Type", abre ? tipo : "application/octet-stream");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (foto) res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
  return abre;
}

/** Entrega a foto só se for imagem de verdade; nada de HTML ou SVG servido pelo nosso domínio. */
export async function sendPhoto(res: Response, path: string | null, cache = "private, max-age=3600") {
  if (!path?.startsWith("/objects/")) { res.status(404).json({ error: "Sem foto" }); return; }
  try {
    const object = await objectStorage.openObjectEntity(path);
    if (!/^image\/(jpe?g|png|webp|gif|heic|heif)\b/i.test(object.contentType)) { (object.stream as unknown as { destroy(): void }).destroy(); res.status(415).json({ error: "Arquivo inválido" }); return; }
    tipoSeguro(res, object.contentType);
    res.setHeader("Content-Length", object.size);
    res.setHeader("Cache-Control", cache);
    object.stream.pipe(res);
  } catch { res.status(404).json({ error: "Sem foto" }); }
}

function publicOrigin(req: Request): string {
  const configured = process.env.PUBLIC_APP_URL?.replace(/\/+$/, "");
  if (configured) return configured;
  const protocol = (req.get("x-forwarded-proto") || req.protocol).split(",")[0];
  return `${protocol}://${req.get("x-forwarded-host") || req.get("host")}`;
}

/** PUT assinado: montado antes do express.json() em app.ts para receber o corpo bruto. */
export async function handleUpload(req: Request, res: Response): Promise<void> {
  const id = String(req.params.id);
  if (!objectStorage.verifyUpload(id, req.query.exp as string | undefined, req.query.sig as string | undefined)) {
    res.status(403).json({ error: "URL de upload inválida ou expirada" });
    return;
  }
  const body = req.body;
  if (!Buffer.isBuffer(body) || body.length === 0) {
    res.status(400).json({ error: "Arquivo vazio" });
    return;
  }
  await objectStorage.saveUpload(id, body, req.get("content-type") || "application/octet-stream");
  res.sendStatus(200);
}

router.post("/storage/uploads/request-url", async (req: Request, res: Response): Promise<void> => {
  const dono = await getSessionUserId(req);
  if (!dono) {
    res.status(401).json({ error: "Sessão necessária" });
    return;
  }
  const parsed = RequestUploadUrlBody.safeParse(req.body);
  if (!parsed.success || parsed.data.size > 15 * 1024 * 1024) {
    res.status(400).json({ error: "Arquivo inválido" });
    return;
  }
  try {
    const uploadURL = await objectStorage.getObjectEntityUploadURL(publicOrigin(req), dono);
    const objectPath = objectStorage.normalizeObjectEntityPath(uploadURL);
    res.json(RequestUploadUrlResponse.parse({ uploadURL, objectPath, metadata: parsed.data }));
  } catch (error) {
    req.log.error({ err: error }, "Erro ao gerar URL de upload");
    res.status(500).json({ error: "Não foi possível preparar o upload" });
  }
});

router.get("/storage/objects/*path", async (req: Request, res: Response): Promise<void> => {
  const userId = await getSessionUserId(req);
  if (!userId) {
    res.status(401).json({ error: "Sessão necessária" });
    return;
  }
  const rawPath = req.params.path;
  const wildcardPath = Array.isArray(rawPath) ? rawPath.join("/") : rawPath;
  const objectPath = `/objects/${wildcardPath}`;
  // Pai, mãe e avós da mesma família veem as fotos e os documentos das crianças.
  const [me] = await db.select({ root: usersTable.familyOwnerId, role: usersTable.role }).from(usersTable).where(eq(usersTable.id, userId));
  const familyId = me?.root ?? userId;
  const [profilePhoto, childPhoto, document] = await Promise.all([
    db.select({ id: usersTable.id }).from(usersTable).where(and(eq(usersTable.id, userId), eq(usersTable.photoUrl, objectPath))).limit(1),
    db.select({ id: childrenTable.id }).from(childrenTable).where(and(eq(childrenTable.familyId, familyId), eq(childrenTable.photoUrl, objectPath))).limit(1),
    db.select({ id: childDocumentsTable.id })
      .from(childDocumentsTable)
      .innerJoin(childrenTable, eq(childDocumentsTable.childId, childrenTable.id))
      .where(and(eq(childrenTable.familyId, familyId), eq(childDocumentsTable.objectPath, objectPath)))
      .limit(1),
  ]);
  if (!profilePhoto.length && !childPhoto.length && !(document.length && me?.role !== "caregiver")) {
    res.status(404).json({ error: "Arquivo não encontrado" });
    return;
  }
  try {
    const object = await objectStorage.openObjectEntity(objectPath);
    if (!tipoSeguro(res, object.contentType)) res.setHeader("Content-Disposition", "attachment");
    res.setHeader("Content-Length", object.size);
    res.setHeader("Cache-Control", "private, max-age=300");
    res.setHeader("X-Content-Type-Options", "nosniff");
    object.stream.pipe(res);
  } catch (error) {
    if (error instanceof ObjectNotFoundError) {
      res.status(404).json({ error: "Arquivo não encontrado" });
      return;
    }
    req.log.error({ err: error }, "Erro ao abrir arquivo privado");
    res.status(500).json({ error: "Não foi possível abrir o arquivo" });
  }
});

export { objectStorage };
export default router;