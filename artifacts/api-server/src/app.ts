import { chaveDaLoja } from "./lib/chaves";
import express, { type ErrorRequestHandler, type Express } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import cookieParser from "cookie-parser";
import path from "node:path";
import { existsSync } from "node:fs";
import { paginaDoConvite } from "./routes/convite";
import router from "./routes";
import { handleUpload } from "./routes/storage";
import { jsonLeve, pagina, pasta } from "./lib/entrega";
import { logger } from "./lib/logger";

const app: Express = express();
app.set("trust proxy", 1);
app.disable("x-powered-by");
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Strict-Transport-Security", "max-age=31536000");
  next();
});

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

app.use("/api", jsonLeve, router);
app.use("/api", (_req, res) => { res.status(404).json({ error: "Endereço não encontrado" }); });
/**
 * Erro que ninguém tratou. O app sempre recebe uma frase que ele sabe mostrar, nunca uma página em HTML, e o registro
 * guarda só o tipo do erro: a consulta inteira levaria e-mail e telefone para o arquivo de log.
 */
const erroDaApi: ErrorRequestHandler = (err, req, res, next) => {
  if (res.headersSent) { next(err); return; }
  const codigo = String((err?.cause as { code?: string } | undefined)?.code ?? err?.code ?? ""), http = Number(err?.status ?? err?.statusCode);
  // Número ou texto que o banco não aceita: é endereço ou dado errado de quem chamou, não defeito do servidor.
  if (["22P02", "22003", "22007", "22008", "22021"].includes(codigo)) { res.status(req.method === "GET" ? 404 : 400).json({ error: req.method === "GET" ? "Não encontrado" : "Confira os dados e tente de novo." }); return; }
  // Toque duplo em um cadastro: o primeiro valeu, o segundo encontra o registro pronto.
  if (codigo === "23505") { res.status(409).json({ error: "Isso já está cadastrado. Atualize a tela para ver." }); return; }
  if (http >= 400 && http < 500) { res.status(http).json({ error: http === 413 ? "Arquivo grande demais." : "Não deu para ler o pedido." }); return; }
  logger.error({ metodo: req.method, rota: req.path, codigo, erro: String(err?.cause?.message ?? err?.message ?? err).split("\n")[0].slice(0, 200) }, "Erro na API");
  res.status(500).json({ error: "Algo deu errado aqui. Tente de novo em instantes." });
};
app.use("/api", erroDaApi);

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

app.get("/.well-known/assetlinks.json", async (_req, res) => {
  // Quatro apps na loja, cada um com a própria chave: Pais, Motorista, Escola e Educação. O código colado em /admin soma com o do servidor.
  const banco = (await chaveDaLoja("assinatura").catch(() => null)) ?? {};
  const pais = process.env.TWA_PACKAGE?.trim() || "br.com.imperioprogressivas.elo";
  const body = ([[pais, process.env.TWA_SHA256, "pais"], [`${pais}.motorista`, process.env.TWA_SHA256_MOTORISTA, "motorista"], [`${pais}.escola`, process.env.TWA_SHA256_ESCOLA, "escola"], [`${pais}.educacao`, process.env.TWA_SHA256_EDUCACAO, "educacao"]] as const)
    .map(([package_name, raw, app]) => ({ package_name, sha256_cert_fingerprints: twaFingerprints([raw, ...(banco[app] ?? [])].filter(Boolean).join(",")) })).filter((app) => app.sha256_cert_fingerprints.length)
    .map((app) => ({ relation: ["delegate_permission/common.handle_all_urls"], target: { namespace: "android_app", ...app } }));
  res.setHeader("Cache-Control", "public, max-age=300");
  res.type("application/json").send(JSON.stringify(body));
});

// Endereços curtos, fáceis de falar e de escrever.
for (const [curto, destino] of Object.entries({ "/blog": "/vendas/blog/", "/motoristas": "/vendas/empresas", "/escolas": "/vendas/escolas", "/pais": "/vendas/" })) app.get(curto, (_req, res) => { res.redirect(301, destino); });

// Página de vendas (HTML estático) em /vendas.
const vendasDir = process.env.VENDAS_DIR ? path.resolve(process.env.VENDAS_DIR) : null;
if (vendasDir && existsSync(vendasDir)) {
  // Versões antigas ficam guardadas no repositório, fora do ar: têm preço e texto que não valem mais.
  app.use("/vendas", (req, res, next) => {
    let p = "/anterior";
    try { p = path.posix.normalize(decodeURIComponent(req.path)); } catch { /* endereço quebrado também volta para o começo */ }
    if (/^\/+(anterior|previa-|versao-anterior)/i.test(p)) { res.redirect(302, "/vendas/"); return; }
    // Fotos e vídeos do tempo da pulseira ficam só no histórico do projeto.
    if (/^\/+img\/(.*(pulseira|pulso)|cores\/|checkout\/|video-(embarque|chegada)|chegada-capa|embarque-seguro|(foto|blog)-(colocando|embarque|irmaos|chegada|escola|conectado)\.|foto-na-van\.)/i.test(p)) { res.status(404).end(); return; }
    next();
  });
  app.use("/vendas", ...pasta(vendasDir, { index: true }));
  app.use("/vendas", (req, res) => { res.status(404); pagina(req, res, path.join(vendasDir, "404.html")); });
}

// Em produção na VPS a mesma API serve o app web compilado.
const staticDir = process.env.STATIC_DIR ? path.resolve(process.env.STATIC_DIR) : null;
if (staticDir && existsSync(staticDir)) {
  const inicio = path.join(staticDir, "index.html");
  app.use(...pasta(staticDir, { index: false }));
  app.get("/convite/:code", (req, res, next) => { paginaDoConvite(req, res, inicio).catch(next); });
  // Telas do app. O resto não existe e responde 404, com a tela de "não encontrado"; arquivo que falta nunca vira página.
  const TELA = /^\/($|(access|acessos|admin|ajuda|cadastro|casa|configuracoes|cracha|criancas|demonstracao|documentos|educacao|embarque|enderecos|esquecido|excluir-conta|historico|indique|login|menu|motorista|notificacoes|nova-senha|ocorrencias|onboarding|painel|perfil|pessoas|plano|ponto|portaria|privacidade|rastreio|rotina|sons|termos|trajeto)(\/|$))/;
  app.get(/^\/(?!api\/).*/, (req, res) => {
    if (/\.[a-z0-9]{2,11}$/i.test(req.path)) { res.status(404).setHeader("Cache-Control", "no-store"); res.type("text").send("Arquivo não encontrado"); return; }
    // Só o que é público aparece em buscadores.
    if (!/^\/($|termos$|privacidade$|excluir-conta$)/.test(req.path)) res.setHeader("X-Robots-Tag", "noindex");
    if (!TELA.test(req.path)) res.status(404);
    pagina(req, res, inicio);
  });
}

export default app;
