import { readFile } from "node:fs/promises";
import { Router, type IRouter, type Request, type Response } from "express";
import { and, eq } from "drizzle-orm";
import { db, orgsTable, partnersTable, vansTable } from "@workspace/db";
import { allowed, ipOf } from "./achados";
import { contaVerificada, driverPhotoUrl, vanByCode } from "./elo";
import { siteOrigin } from "./parceiros";
import { emConferencia } from "../lib/liberado";
import { notaPublica } from "../lib/nota";
import { FIRST_CENTS, MONTHLY_CENTS } from "../lib/precos";

/**
 * Convite do motorista: um link só, mandado no WhatsApp ou lido na tela dele. A família abre, vê quem é o motorista e já
 * entra conectada; a assinatura dela conta para os ganhos dele. Nada das crianças nem do telefone do motorista sai daqui.
 */
const router: IRouter = Router();
type Van = typeof vansTable.$inferSelect;
export const conviteUrl = (req: Request, van: Pick<Van, "code">) => `${siteOrigin(req)}/convite/${van.code}`;

/** O motorista tem dois códigos (o da turma e o dos ganhos). Para a família tanto faz: qualquer um leva ao transporte dele. */
export async function vanDoConvite(raw: unknown): Promise<Van | undefined> {
  const van = await vanByCode(raw);
  if (van) return van;
  const code = String(raw ?? "").trim().toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(code)) return undefined;
  const [p] = await db.select({ vanId: partnersTable.vanId }).from(partnersTable).where(and(eq(partnersTable.code, code), eq(partnersTable.active, true)));
  if (!p?.vanId) return undefined;
  const [dele] = await db.select().from(vansTable).where(eq(vansTable.id, p.vanId));
  return dele;
}
const empresaDe = async (van: Van) => (van.orgId ? (await db.select().from(orgsTable).where(eq(orgsTable.id, van.orgId)))[0] : undefined);

router.get("/convite/:code", async (req, res): Promise<void> => {
  if (!allowed(`convite:${ipOf(req)}`, 240, 60 * 60_000)) { res.status(429).json({ error: "Muitas consultas seguidas. Aguarde alguns minutos." }); return; }
  const van = await vanDoConvite(req.params.code), org = van && await empresaDe(van);
  if (!van || (org && !org.active)) { res.status(404).json({ error: "Convite não encontrado" }); return; }
  const [p] = await db.select({ code: partnersTable.code }).from(partnersTable).where(and(eq(partnersTable.vanId, van.id), eq(partnersTable.active, true)));
  res.json({
    code: van.code, ref: p?.code ?? null, motorista: van.driverName, foto: driverPhotoUrl(van), tipo: van.tipo, cor: van.cor, modelo: van.model, placa: van.plate, empresa: org?.name ?? null,
    verificado: contaVerificada(van), analise: await emConferencia(van), nota: van.isDemo ? null : await notaPublica(van.id), precos: { primeiro: FIRST_CENTS, mensal: MONTHLY_CENTS },
  });
});

const html = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** A página do convite com o cartão que o WhatsApp mostra: nome do motorista, frase e imagem do veículo dele. */
export async function paginaDoConvite(req: Request, res: Response, arquivo: string): Promise<void> {
  let pagina = await readFile(arquivo, "utf8");
  const van = allowed(`convite-pg:${ipOf(req)}`, 600, 60 * 60_000) ? await vanDoConvite(req.params.code) : undefined;
  if (van) {
    const titulo = html(`${van.driverName.trim().split(/\s+/)[0]} convidou você para o ELO`), texto = "Receba um aviso quando seu filho embarca e quando desce, e acompanhe o trajeto no mapa.";
    const imagem = `${siteOrigin(req)}/convite/${van.tipo}.jpg`;
    pagina = pagina.replace(/<title>[^<]*<\/title>/, () => `<title>${titulo}</title>`)
      .replace(/(<meta (?:property="og:title"|name="twitter:title") content=")[^"]*/g, (_m, a: string) => a + titulo)
      .replace(/(<meta (?:property="og:description"|name="twitter:description"|name="description") content=")[^"]*/g, (_m, a: string) => a + texto)
      .replace(/<meta name="robots"[^>]*>/, '<meta name="robots" content="noindex" />')
      .replace("</head>", () => `<meta property="og:image" content="${imagem}" /><meta property="og:image:width" content="1200" /><meta property="og:image:height" content="630" /><meta property="og:url" content="${html(conviteUrl(req, van))}" /><meta name="twitter:image" content="${imagem}" /></head>`);
  }
  res.setHeader("Cache-Control", "no-cache");
  res.type("html").send(pagina);
}

export default router;
