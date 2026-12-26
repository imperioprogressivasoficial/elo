import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { brotliCompress, constants, gzip } from "node:zlib";
import express, { type NextFunction, type Request, type RequestHandler, type Response } from "express";
import { logger } from "./logger";

/**
 * Entrega dos arquivos do app e do site. O texto (código, estilo, páginas) sai comprimido, pronto desde a partida do
 * servidor; as imagens aparecem na hora e o navegador confere por trás se mudaram.
 */
const br = promisify(brotliCompress), gz = promisify(gzip);
const TEXTO: Record<string, string> = {
  ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".html": "text/html; charset=utf-8", ".svg": "image/svg+xml", ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8", ".txt": "text/plain; charset=utf-8", ".xml": "application/xml; charset=utf-8",
};
const MIDIA = /\.(webp|jpe?g|png|gif|ico|svg|mp4|mp3|woff2?|bin)$/i;
/** Nome com hash nunca muda. Mídia: uma hora sem perguntar, e depois mostra a que tem enquanto confere. O resto sempre confere. */
function validade(arquivo: string) {
  if (/[\\/]assets[\\/]/.test(arquivo)) return "public, max-age=31536000, immutable";
  return MIDIA.test(arquivo) ? "public, max-age=3600, stale-while-revalidate=604800" : "no-cache";
}

type Pronto = { br: Buffer; gz: Buffer; tag: string; tipo: string };
const prontos = new Map<string, Pronto>();
async function comprime(arquivo: string, tipo: string) {
  const dado = await readFile(arquivo);
  if (dado.length < 1024) return;
  // Qualidade alta só no que é grande e fica guardado para sempre; o tempo é gasto uma vez, na partida.
  const [b, g] = await Promise.all([br(dado, { params: { [constants.BROTLI_PARAM_QUALITY]: 9, [constants.BROTLI_PARAM_SIZE_HINT]: dado.length } }), gz(dado, { level: 7 })]);
  prontos.set(arquivo, { br: b, gz: g, tag: createHash("sha1").update(dado).digest("base64url").slice(0, 20), tipo });
}
async function prepara(pasta: string) {
  const inicio = Date.now(); let n = 0;
  const anda = async (d: string): Promise<void> => {
    for (const e of await readdir(d, { withFileTypes: true })) {
      const p = path.join(d, e.name), tipo = TEXTO[path.extname(e.name).toLowerCase()];
      if (e.isDirectory()) { if (e.name !== "anterior") await anda(p); } else if (tipo) { await comprime(p, tipo); n++; }
    }
  };
  await anda(pasta);
  logger.info({ pasta, arquivos: n, ms: Date.now() - inicio }, "Arquivos comprimidos");
}

/** Manda o arquivo já comprimido. Devolve false quando não há versão pronta (ou o navegador não aceita). */
function manda(req: Request, res: Response, arquivo: string): boolean {
  const p = prontos.get(arquivo);
  if (!p) return false;
  const aceita = req.acceptsEncodings(["br", "gzip"]);
  if (aceita !== "br" && aceita !== "gzip") return false;
  const tag = `"${p.tag}-${aceita}"`;
  res.setHeader("Vary", "Accept-Encoding"); res.setHeader("ETag", tag); res.setHeader("Cache-Control", validade(arquivo));
  if (req.headers["if-none-match"] === tag) { res.status(304).end(); return true; }
  const corpo = aceita === "br" ? p.br : p.gz;
  res.setHeader("Content-Type", p.tipo); res.setHeader("Content-Encoding", aceita); res.setHeader("Content-Length", corpo.length);
  if (req.method === "HEAD") res.end(); else res.end(corpo);
  return true;
}

/** Página fixa, com o código certo (404 inclusive). */
export function pagina(req: Request, res: Response, arquivo: string) {
  if (manda(req, res, arquivo)) return;
  res.setHeader("Cache-Control", "no-cache"); res.sendFile(arquivo);
}

/** Pasta inteira: comprimido quando dá, senão o arquivo como está. `.html` é opcional no endereço. */
export function pasta(raiz: string, opcoes: { index: boolean }): RequestHandler[] {
  prepara(raiz).catch((err) => logger.warn({ err }, "Compressão na partida falhou"));
  const rapido = (req: Request, res: Response, next: NextFunction) => {
    if (req.method !== "GET" && req.method !== "HEAD") { next(); return; }
    let p: string;
    try { p = path.normalize(path.join(raiz, decodeURIComponent(req.path))); } catch { next(); return; }
    if (!p.startsWith(raiz)) { next(); return; }
    // Sem o arquivo index.html do app aqui: quem cuida do endereço "/" é a rota dele.
    const tenta = req.path.endsWith("/") ? (opcoes.index ? [path.join(p, "index.html")] : []) : [p, ...(opcoes.index ? [`${p}.html`] : [])];
    if (!tenta.some((a) => manda(req, res, a))) next();
  };
  return [rapido, express.static(raiz, {
    index: opcoes.index ? "index.html" : false, extensions: opcoes.index ? ["html"] : undefined,
    setHeaders(res, arquivo) {
      res.setHeader("Cache-Control", validade(arquivo));
      if (arquivo.endsWith(".webmanifest")) res.setHeader("Content-Type", TEXTO[".webmanifest"]);
    },
  })];
}

/** Respostas da API: listas grandes saem comprimidas. O canal ao vivo não passa por aqui (não usa json). */
export const jsonLeve: RequestHandler = (req, res, next) => {
  const original = res.json.bind(res);
  res.json = (corpo: unknown) => {
    const texto = JSON.stringify(corpo);
    if (texto === undefined || texto.length < 1400 || res.headersSent || !req.acceptsEncodings("gzip")) return original(corpo);
    gz(texto, { level: 5 }).then((g) => {
      if (res.headersSent || res.destroyed) return;
      res.vary("Accept-Encoding"); res.setHeader("Content-Type", "application/json; charset=utf-8"); res.setHeader("Content-Encoding", "gzip"); res.setHeader("Content-Length", g.length);
      res.end(req.method === "HEAD" ? undefined : g);
    }).catch(() => { if (!res.headersSent) original(corpo); });
    return res;
  };
  next();
};
