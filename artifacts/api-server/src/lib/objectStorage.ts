import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";

export class ObjectNotFoundError extends Error {
  constructor() {
    super("Object not found");
    this.name = "ObjectNotFoundError";
  }
}

const ID_PATTERN = /^[0-9a-f-]{36}$/;
const UPLOAD_TTL_MS = 15 * 60 * 1000;

function storageDir(): string {
  return path.resolve(process.env.STORAGE_DIR || "./data/uploads");
}

function secret(): string {
  return process.env.SESSION_SECRET ?? "elo-local-development";
}

function sign(id: string, exp: number): string {
  return createHmac("sha256", secret()).update(`upload:${id}:${exp}`).digest("hex");
}

/** O fim do número do arquivo é a assinatura de quem enviou: ninguém coloca no próprio cadastro o arquivo de outra pessoa. */
const comDono = (id: string, dono: number) => `${id.slice(0, 24)}${createHmac("sha256", secret()).update(`dono:${id.slice(0, 24)}:${dono}`).digest("hex").slice(0, 12)}`;
export const enviadoPor = (objectPath: string, dono: number) => { const id = objectPath.replace(/^\/objects\//, ""); return ID_PATTERN.test(id) && comDono(id, dono) === id; };

export class ObjectStorageService {
  /** URL de upload assinada (PUT) servida pela própria API, válida por 15 minutos. */
  async getObjectEntityUploadURL(origin: string, dono?: number): Promise<string> {
    const id = dono ? comDono(randomUUID(), dono) : randomUUID();
    const exp = Date.now() + UPLOAD_TTL_MS;
    return `${origin.replace(/\/+$/, "")}/api/storage/upload/${id}?exp=${exp}&sig=${sign(id, exp)}`;
  }

  verifyUpload(id: string, exp: string | undefined, sig: string | undefined): boolean {
    if (!ID_PATTERN.test(id) || !exp || !sig) return false;
    const expNumber = Number(exp);
    if (!Number.isFinite(expNumber) || expNumber < Date.now()) return false;
    const expected = Buffer.from(sign(id, expNumber));
    const received = Buffer.from(sig);
    return expected.length === received.length && timingSafeEqual(expected, received);
  }

  async saveUpload(id: string, body: Buffer, contentType: string): Promise<void> {
    const dir = storageDir();
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, id), body);
    await writeFile(path.join(dir, `${id}.type`), contentType);
  }

  normalizeObjectEntityPath(rawPath: string): string {
    const match = /\/api\/storage\/upload\/([0-9a-f-]{36})/.exec(rawPath);
    return match ? `/objects/${match[1]}` : rawPath;
  }

  private idFromPath(objectPath: string): string {
    const id = objectPath.startsWith("/objects/") ? objectPath.slice("/objects/".length) : "";
    if (!ID_PATTERN.test(id)) throw new ObjectNotFoundError();
    return id;
  }

  async openObjectEntity(objectPath: string): Promise<{ stream: NodeJS.ReadableStream; size: number; contentType: string }> {
    const id = this.idFromPath(objectPath);
    const file = path.join(storageDir(), id);
    let info;
    try {
      info = await stat(file);
    } catch {
      throw new ObjectNotFoundError();
    }
    const contentType = await readFile(`${file}.type`, "utf8").catch(() => "application/octet-stream");
    return { stream: createReadStream(file), size: info.size, contentType };
  }

  async deleteObjectEntity(objectPath: string): Promise<void> {
    const id = this.idFromPath(objectPath);
    const file = path.join(storageDir(), id);
    await rm(file, { force: true });
    await rm(`${file}.type`, { force: true });
  }
}
