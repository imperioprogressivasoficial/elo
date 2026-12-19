import { Router, type IRouter, type Request, type Response } from "express";
import { RequestUploadUrlBody, RequestUploadUrlResponse } from "@workspace/api-zod";
import { and, eq } from "drizzle-orm";
import { childDocumentsTable, childrenTable, db, usersTable } from "@workspace/db";
import { getSessionUserId } from "../lib/auth";
import { ObjectStorageService } from "../lib/objectStorage";

const router: IRouter = Router();
const objectStorage = new ObjectStorageService();

router.post("/storage/uploads/request-url", async (req: Request, res: Response): Promise<void> => {
  if (!(await getSessionUserId(req))) {
    res.status(401).json({ error: "Sessão necessária" });
    return;
  }
  const parsed = RequestUploadUrlBody.safeParse(req.body);
  if (!parsed.success || parsed.data.size > 15 * 1024 * 1024) {
    res.status(400).json({ error: "Arquivo inválido" });
    return;
  }
  try {
    const uploadURL = await objectStorage.getObjectEntityUploadURL();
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
  const [profilePhoto, childPhoto, document] = await Promise.all([
    db.select({ id: usersTable.id }).from(usersTable).where(and(eq(usersTable.id, userId), eq(usersTable.photoUrl, objectPath))).limit(1),
    db.select({ id: childrenTable.id }).from(childrenTable).where(and(eq(childrenTable.familyId, userId), eq(childrenTable.photoUrl, objectPath))).limit(1),
    db.select({ id: childDocumentsTable.id })
      .from(childDocumentsTable)
      .innerJoin(childrenTable, eq(childDocumentsTable.childId, childrenTable.id))
      .where(and(eq(childrenTable.familyId, userId), eq(childDocumentsTable.objectPath, objectPath)))
      .limit(1),
  ]);
  if (!profilePhoto.length && !childPhoto.length && !document.length) {
    res.status(404).json({ error: "Arquivo não encontrado" });
    return;
  }
  try {
    res.redirect(302, await objectStorage.getObjectEntityDownloadURL(objectPath));
  } catch (error) {
    req.log.error({ err: error }, "Erro ao abrir arquivo privado");
    res.status(500).json({ error: "Não foi possível abrir o arquivo" });
  }
});

export { objectStorage };
export default router;