import express, { type Express } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import cookieParser from "cookie-parser";
import path from "node:path";
import { existsSync } from "node:fs";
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
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use("/api", router);

// Página de vendas (HTML estático) em /vendas.
const vendasDir = process.env.VENDAS_DIR ? path.resolve(process.env.VENDAS_DIR) : null;
if (vendasDir && existsSync(vendasDir)) {
  // HTML sempre revalidado, para cada publicação aparecer na hora.
  app.use("/vendas", express.static(vendasDir, {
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
    },
  }));
  app.get(/^\/(?!api\/).*/, (_req, res) => {
    res.setHeader("Cache-Control", "no-cache");
    res.sendFile(path.join(staticDir, "index.html"));
  });
}

export default app;
