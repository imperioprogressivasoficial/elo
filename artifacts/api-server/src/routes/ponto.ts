import { timingSafeEqual } from "node:crypto";
import { Router, type IRouter, type Request, type Response } from "express";
import { and, asc, eq, inArray } from "drizzle-orm";
import { childrenTable, db, orgsTable, vansTable } from "@workspace/db";
import { buscaHoje } from "../lib/busca";
import { absencesOn, isAbsent } from "../lib/faltas";
import { sessionOrg, type Org } from "../lib/painel";
import { portaHoje, registraPorta } from "../lib/porta";
import { allowed } from "../lib/limite";
import { ANTIGA, brTime, horaGuardada, newDriverKey, umaPorVez } from "./elo";
import { clean } from "./loja";
import { siteOrigin } from "./parceiros";
import { sendPhoto } from "./storage";

/** Portão da escola: o celular do porteiro mostra os alunos e registra quem chegou e quem saiu. A chave dele não abre mais nada. */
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

/** Todos os alunos da escola, com o que o porteiro precisa para liberar cada um. O celular guarda a lista e continua funcionando sem internet. */
router.get("/ponto/:code/alunos", async (req, res): Promise<void> => {
  const org = await escolaDoPonto(req, res); if (!org) return;
  if (!allowed(`ponto-lista:${org.id}`, 120, 60_000)) { res.status(429).json({ error: "Aguarde um instante." }); return; }
  const k = encodeURIComponent(String(req.get("x-ponto-key") ?? req.query.k ?? "")), { date } = brTime();
  const kids = await db.select().from(childrenTable).where(eq(childrenTable.schoolId, org.id)).orderBy(asc(childrenTable.name)), ids = kids.map((c) => c.id), vanIds = [...new Set(kids.map((c) => c.vanId).filter((v): v is number => v !== null))];
  const [hoje, faltas, vans] = await Promise.all([portaHoje(ids, date), absencesOn(ids, date), vanIds.length ? db.select({ id: vansTable.id, nome: vansTable.driverName, placa: vansTable.plate }).from(vansTable).where(inArray(vansTable.id, vanIds)) : []]), van = new Map(vans.map((v) => [v.id, v]));
  res.json({ dia: date, alunos: kids.map((c) => {
    const falta = faltas.get(c.id), naoVan = isAbsent(falta, "tarde"), v = c.vanId ? van.get(c.vanId) : undefined;
    return { id: c.id, name: c.name, turma: c.turma, hoje: hoje.get(c.id) ?? null, naoVan, recado: naoVan ? falta?.note ?? null : null, leva: v && !naoVan ? { nome: v.nome, sub: v.placa || "Transporte" } : null,
      busca: buscaHoje(c.busca).sort((a, b) => Number(!!b.dia) - Number(!!a.dia)).map((b) => ({ nome: b.nome, sub: b.quem || "Autorizado" })), photoUrl: c.photoUrl ? (c.photoUrl.startsWith("/objects/") ? `/api/ponto/${org.code}/foto/${c.id}?k=${k}` : c.photoUrl) : null };
  }) });
});

/** O porteiro deslizou: a criança chegou ou saiu. Na saída, só com o transporte dela ou com quem os pais autorizaram para hoje. */
router.post("/ponto/:code/marcar", async (req, res): Promise<void> => {
  const org = await escolaDoPonto(req, res); if (!org) return;
  if (!allowed(`ponto:${org.id}`, 240, 60_000)) { res.status(429).json({ error: "Muitos registros seguidos. Aguarde um instante." }); return; }
  const tipo = req.body?.tipo === "entrada" ? "entrada" : req.body?.tipo === "saida" ? "saida" : null, com = clean(req.body?.com, 80);
  if (!tipo) { res.status(400).json({ error: "Escolha chegada ou saída." }); return; }
  const [child] = await db.select().from(childrenTable).where(and(eq(childrenTable.id, Number(req.body?.id) || 0), eq(childrenTable.schoolId, org.id)));
  if (!child) { res.status(404).json({ error: "Este aluno não está mais ligado à escola." }); return; }
  // Registro feito sem internet chega depois, com a hora em que a criança passou.
  const at = horaGuardada(req.body);
  if (at === "antiga") { res.status(410).json(ANTIGA); return; }
  if (tipo === "saida" && com) {
    const [van] = child.vanId ? await db.select({ nome: vansTable.driverName }).from(vansTable).where(eq(vansTable.id, child.vanId)) : [];
    if (![van?.nome, ...buscaHoje(child.busca).map((b) => b.nome)].includes(com)) { res.status(409).json({ error: `${com} não está mais na lista de quem pode buscar ${child.preferredName || child.name}.` }); return; }
  }
  res.json(await umaPorVez(child.id, () => registraPorta(org, child, tipo, { at, com: com || undefined })));
});

router.get("/ponto/:code/foto/:id", async (req, res): Promise<void> => {
  const org = await escolaDoPonto(req, res); if (!org) return;
  const [kid] = await db.select({ photoUrl: childrenTable.photoUrl }).from(childrenTable).where(and(eq(childrenTable.id, Number(req.params.id) || 0), eq(childrenTable.schoolId, org.id)));
  await sendPhoto(res, kid?.photoUrl ?? null);
});

export default router;
