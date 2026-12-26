import express, { type Express } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import cookieParser from "cookie-parser";
import path from "node:path";
import { existsSync } from "node:fs";
import { paginaDoConvite } from "./routes/convite";
import router from "./routes";
import { handleUpload } from "./routes/storage";
import { logger } from "./lib/logger";

const app: Express = express();
app.set("trust proxy", 1);

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
app.use(cors());
app.use(cookieParser());
app.put("/api/storage/upload/:id", express.raw({ type: () => true, limit: "16mb" }), (req, res, next) => {
  handleUpload(req, res).catch(next);
});
// O aviso da Kiwify é conferido sobre o corpo exatamente como chegou.
app.use(express.json({ verify: (req, _res, buf) => { if (req.url?.startsWith("/api/loja/kiwify")) (req as typeof req & { rawBody?: Buffer }).rawBody = buf; } }));
app.use(express.urlencoded({ extended: true }));

app.use("/api", router);

// Digital Asset Links: liga o app Android (TWA) a este domínio para abrir em tela cheia.
// TWA_SHA256 = impressões SHA-256 da chave de assinatura (Play Console → Integridade do app),
// separadas por vírgula. Sem nenhuma, responde [] (nenhum app autorizado).
function twaFingerprints(raw: string | undefined): string[] {
  const out: string[] = [];
  for (const item of (raw ?? "").split(",")) {
    const hex = item.trim().toUpperCase().replace(/[^0-9A-F]/g, "");
    if (!hex) continue;
    if (hex.length !== 64) {
      logger.warn({ fingerprint: item.trim() }, "TWA_SHA256 ignorado: não é um SHA-256 válido");
      continue;
    }
    const formatted = hex.match(/.{2}/g)!.join(":");
    if (!out.includes(formatted)) out.push(formatted);
  }
  return out;
}

app.get("/.well-known/assetlinks.json", (_req, res) => {
  // Três apps na loja, cada um com a própria chave: Pais, Motorista e Escola.
  const pais = process.env.TWA_PACKAGE?.trim() || "br.com.imperioprogressivas.elo";
  const body = ([[pais, process.env.TWA_SHA256], [`${pais}.motorista`, process.env.TWA_SHA256_MOTORISTA], [`${pais}.escola`, process.env.TWA_SHA256_ESCOLA]] as const)
    .map(([package_name, raw]) => ({ package_name, sha256_cert_fingerprints: twaFingerprints(raw) })).filter((app) => app.sha256_cert_fingerprints.length)
    .map((app) => ({ relation: ["delegate_permission/common.handle_all_urls"], target: { namespace: "android_app", ...app } }));
  res.setHeader("Cache-Control", "public, max-age=300");
  res.type("application/json").send(JSON.stringify(body));
});

// Página de vendas (HTML estático) em /vendas.
const vendasDir = process.env.VENDAS_DIR ? path.resolve(process.env.VENDAS_DIR) : null;
if (vendasDir && existsSync(vendasDir)) {
  // Versões antigas ficam guardadas no repositório, fora do ar: têm preço e texto que não valem mais.
  app.use("/vendas", (req, res, next) => {
    let p = "/anterior";
    try { p = path.posix.normalize(decodeURIComponent(req.path)); } catch { /* endereço quebrado também volta para o começo */ }
    if (/^\/+(anterior|previa-|versao-anterior)/i.test(p)) { res.redirect(302, "/vendas/"); return; }
    next();
  });
  // HTML sempre revalidado, para cada publicação aparecer na hora.
  app.use("/vendas", express.static(vendasDir, {
    extensions: ["html"],
    setHeaders(res, file) {
      res.setHeader("Cache-Control", file.endsWith(".html") ? "no-cache" : "public, max-age=600");
    },
  }));
}

// Em produção na VPS a mesma API serve o app web compilado.
const staticDir = process.env.STATIC_DIR ? path.resolve(process.env.STATIC_DIR) : null;
if (staticDir && existsSync(staticDir)) {
  app.use(express.static(staticDir, {
    index: false,
    setHeaders(res, file) {
      // Arquivos com hash no nome nunca mudam; o resto revalida.
      res.setHeader("Cache-Control", /\/assets\//.test(file) ? "public, max-age=31536000, immutable" : "no-cache");
      // PWA: tipo correto do manifesto (sw.js já sai como JavaScript e com no-cache acima).
      if (file.endsWith(".webmanifest")) res.setHeader("Content-Type", "application/manifest+json; charset=utf-8");
    },
  }));
  app.get("/convite/:code", (req, res, next) => { paginaDoConvite(req, res, path.join(staticDir, "index.html")).catch(next); });
  app.get(/^\/(?!api\/).*/, (_req, res) => {
    res.setHeader("Cache-Control", "no-cache");
    res.sendFile(path.join(staticDir, "index.html"));
  });
}

export default app;
