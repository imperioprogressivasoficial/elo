import { timingSafeEqual } from "node:crypto";
import { Router, type IRouter, type Request, type Response } from "express";
import { and, eq } from "drizzle-orm";
import { childrenTable, db, orgsTable } from "@workspace/db";
import { sessionOrg, type Org } from "../lib/painel";
import { alunoDaPulseira, aprendeChip, registraPorta } from "../lib/porta";
import { allowed } from "./achados";
import { brTime, newDriverKey, parseBandCode, umaPorVez } from "./elo";
import { siteOrigin } from "./parceiros";
import { objectStorage } from "./storage";

/** Ponto do portão: um aparelho fica parado na escola e a criança só encosta a pulseira. A chave dele lê pulseiras e mais nada. */
const router: IRouter = Router();

router.post("/painel/ponto", async (req, res): Promise<void> => {
  const org = await sessionOrg(req, res); if (!org) return;
  if (org.kind !== "escola") { res.status(403).json({ error: "O ponto do portão é da escola." }); return; }
  if (org.isDemo) { res.status(403).json({ error: "Na demonstração os dados não mudam." }); return; }
  const key = !org.pontoKey || req.body?.nova === true ? newDriverKey() : org.pontoKey;
  const entrada = typeof req.body?.entrada === "boolean" ? req.body.entrada : org.pontoEntrada;
  if (key !== org.pontoKey || entrada !== org.pontoEntrada) await db.update(orgsTable).set({ pontoKey: key, pontoEntrada: entrada }).where(eq(orgsTable.id, org.id));
  res.json({ url: `${siteOrigin(req)}/ponto/${org.code}?k=${encodeURIComponent(key)}`, entrada });
});

async function escolaDoPonto(req: Request, res: Response): Promise<Org | null> {
  const code = String(req.params.code ?? "").trim().toUpperCase(), given = Buffer.from(String(req.get("x-ponto-key") ?? req.query.k ?? ""));
  const [org] = /^[A-Z0-9]{4,10}$/.test(code) ? await db.select().from(orgsTable).where(and(eq(orgsTable.code, code), eq(orgsTable.kind, "escola"), eq(orgsTable.active, true))) : [];
  const key = Buffer.from(org?.pontoKey ?? "");
  if (!org || !key.length || key.length !== given.length || !timingSafeEqual(key, given)) { res.status(403).json({ error: "Este aparelho não está mais ligado à escola. Leia o QR Code do painel de novo." }); return null; }
  return org;
}

router.get("/ponto/:code", async (req, res): Promise<void> => {
  const org = await escolaDoPonto(req, res); if (!org) return;
  res.json({ escola: org.name, entrada: org.pontoEntrada, time: brTime().time });
});

router.post("/ponto/:code/ler", async (req, res): Promise<void> => {
  const org = await escolaDoPonto(req, res); if (!org) return;
  if (!allowed(`ponto:${org.id}`, 240, 60_000)) { res.status(429).json({ error: "Muitas leituras seguidas. Aguarde um instante." }); return; }
  const lido = String(req.body?.lido ?? "").slice(0, 300), chip = req.body?.chip ? String(req.body.chip).slice(0, 60) : "";
  // Leitura feita sem internet chega depois, com a hora em que a criança passou.
  const guardada = req.body?.at ? new Date(String(req.body.at)) : null, idade = guardada ? Date.now() - guardada.getTime() : 0;
  if (guardada && !(idade > -60_000 && idade < 12 * 3_600_000)) { res.status(400).json({ error: "Leitura antiga demais." }); return; }
  const { child, motivo } = await alunoDaPulseira(org, lido);
  if (!child) {
    res.status(404).json({ motivo, error: motivo === "outra" ? "Esta pulseira não é de um aluno desta escola." : motivo === "inativa" ? "A família ainda não ativou esta pulseira no app." : "Primeira vez desta pulseira aqui." }); return;
  }
  // Com o QR Code e o chip juntos, da próxima vez basta encostar.
  if (chip && child.bandCode && parseBandCode(lido) === child.bandCode) await aprendeChip(chip, child.bandCode);
  const r = await umaPorVez(child.id, () => registraPorta(org, child, { entrada: org.pontoEntrada, at: guardada && idade > 0 ? guardada : undefined }));
  const k = encodeURIComponent(String(req.get("x-ponto-key") ?? req.query.k ?? ""));
  res.json({ ...r, photoUrl: child.photoUrl ? (child.photoUrl.startsWith("/objects/") ? `/api/ponto/${org.code}/foto/${child.id}?k=${k}` : child.photoUrl) : null });
});

router.get("/ponto/:code/foto/:id", async (req, res): Promise<void> => {
  const org = await escolaDoPonto(req, res); if (!org) return;
  const [kid] = await db.select({ photoUrl: childrenTable.photoUrl }).from(childrenTable).where(and(eq(childrenTable.id, Number(req.params.id) || 0), eq(childrenTable.schoolId, org.id)));
  if (!kid?.photoUrl?.startsWith("/objects/")) { res.status(404).json({ error: "Sem foto" }); return; }
  try {
    const object = await objectStorage.openObjectEntity(kid.photoUrl);
    res.setHeader("Content-Type", object.contentType); res.setHeader("Cache-Control", "private, max-age=3600"); res.setHeader("X-Content-Type-Options", "nosniff");
    object.stream.pipe(res);
  } catch { res.status(404).json({ error: "Sem foto" }); }
});

export default router;
