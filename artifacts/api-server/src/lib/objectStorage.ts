import { randomUUID } from "node:crypto";

const REPLIT_SIDECAR_ENDPOINT = "http://127.0.0.1:1106";

export class ObjectNotFoundError extends Error {
  constructor() {
    super("Object not found");
    this.name = "ObjectNotFoundError";
  }
}

export class ObjectStorageService {
  private getPrivateObjectDir(): string {
    const dir = process.env.PRIVATE_OBJECT_DIR || "";
    if (!dir) throw new Error("PRIVATE_OBJECT_DIR não configurado");
    return dir.replace(/\/+$/, "");
  }

  async getObjectEntityUploadURL(): Promise<string> {
    const fullPath = `${this.getPrivateObjectDir()}/uploads/${randomUUID()}`;
    const { bucketName, objectName } = parseObjectPath(fullPath);
    return signObjectURL({ bucketName, objectName, method: "PUT", ttlSec: 900 });
  }

  async getObjectEntityDownloadURL(objectPath: string): Promise<string> {
    const { bucketName, objectName } = this.parseEntityPath(objectPath);
    return signObjectURL({ bucketName, objectName, method: "GET", ttlSec: 300 });
  }

  async deleteObjectEntity(objectPath: string): Promise<void> {
    const { bucketName, objectName } = this.parseEntityPath(objectPath);
    const url = await signObjectURL({ bucketName, objectName, method: "DELETE", ttlSec: 300 });
    const response = await fetch(url, { method: "DELETE", signal: AbortSignal.timeout(30_000) });
    if (!response.ok && response.status !== 404) throw new Error(`Falha ao excluir objeto (${response.status})`);
  }

  normalizeObjectEntityPath(rawPath: string): string {
    if (!rawPath.startsWith("https://storage.googleapis.com/")) return rawPath;
    const objectDir = `${this.getPrivateObjectDir()}/`;
    const pathname = new URL(rawPath).pathname;
    return pathname.startsWith(objectDir) ? `/objects/${pathname.slice(objectDir.length)}` : pathname;
  }

  private parseEntityPath(objectPath: string): { bucketName: string; objectName: string } {
    if (!objectPath.startsWith("/objects/")) throw new ObjectNotFoundError();
    return parseObjectPath(`${this.getPrivateObjectDir()}/${objectPath.slice("/objects/".length)}`);
  }
}

function parseObjectPath(path: string): { bucketName: string; objectName: string } {
  const parts = path.replace(/^\/+/, "").split("/");
  if (parts.length < 2 || !parts[0] || !parts.slice(1).join("/")) throw new Error("Caminho de objeto inválido");
  return { bucketName: parts[0], objectName: parts.slice(1).join("/") };
}

async function signObjectURL({
  bucketName,
  objectName,
  method,
  ttlSec,
}: {
  bucketName: string;
  objectName: string;
  method: "GET" | "PUT" | "DELETE";
  ttlSec: number;
}): Promise<string> {
  const response = await fetch(`${REPLIT_SIDECAR_ENDPOINT}/object-storage/signed-object-url`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      bucket_name: bucketName,
      object_name: objectName,
      method,
      expires_at: new Date(Date.now() + ttlSec * 1000).toISOString(),
    }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`Falha ao assinar objeto (${response.status})`);
  const body = await response.json() as { signed_url?: string };
  if (!body.signed_url) throw new Error("URL assinada não retornada");
  return body.signed_url;
}