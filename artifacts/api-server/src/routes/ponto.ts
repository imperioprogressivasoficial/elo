import { timingSafeEqual } from "node:crypto";
import { Router, type IRouter, type Request, type Response } from "express";
import { and, asc, eq, ilike, or } from "drizzle-orm";
import { childrenTable, db, orgsTable, vansTable } from "@workspace/db";
import { buscaHoje } from "../lib/busca";
import { absencesOn, isAbsent } from "../lib/faltas";
import { sessionOrg, type Org } from "../lib/painel";
import { alunoDaPulseira, aprendeChip, registraPorta } from "../lib/porta";
import { allowed } from "./achados";
import { ANTIGA, brTime, horaGuardada, newDriverKey, parseBandCode, umaPorVez } from "./elo";
import { clean } from "./loja";
import { siteOrigin } from "./parceiros";
import { sendPhoto } from "./storage";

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
  const at = horaGuardada(req.body);
  if (at === "antiga") { res.status(410).json(ANTIGA); return; }
  const { child, motivo } = await alunoDaPulseira(org, lido);
  if (!child) {
    res.status(404).json({ motivo, error: motivo === "outra" ? "Esta pulseira não é de um aluno desta escola." : motivo === "solta" ? "A família ainda não digitou o código da escola no app." : motivo === "inativa" ? "Pulseira bloqueada pela família ou ainda não ativada." : "Primeira vez desta pulseira aqui." }); return;
  }
  // Com o QR Code e o chip juntos, da próxima vez basta encostar.
  if (chip && child.bandCode && parseBandCode(lido) === child.bandCode) await aprendeChip(chip, child.bandCode);
  res.json(await passagem(req, org, child, await umaPorVez(child.id, () => registraPorta(org, child, { entrada: org.pontoEntrada, at }))));
});

/** O que o porteiro vê de quem passou. Na saída, a ordem do dia: se os pais avisaram que não vai na van, ela não aparece. */
async function passagem(req: Request, org: Org, child: typeof childrenTable.$inferSelect, r: Awaited<ReturnType<typeof registraPorta>>) {
  const k = encodeURIComponent(String(req.get("x-ponto-key") ?? req.query.k ?? ""));
  const falta = r.tipo === "saida" ? (await absencesOn([child.id], brTime().date)).get(child.id) : undefined, naoVan = isAbsent(falta, "tarde");
  const [van] = r.tipo === "saida" && child.vanId ? await db.select({ nome: vansTable.driverName, placa: vansTable.plate }).from(vansTable).where(eq(vansTable.id, child.vanId)) : [];
  const busca = buscaHoje(child.busca).sort((a, b) => Number(!!b.dia) - Number(!!a.dia)).map((b) => ({ nome: b.nome, sub: b.quem || "Autorizado" }));
  return { ...r, ...(r.tipo === "saida" && { naoVan, recado: naoVan ? falta?.note ?? null : null, leva: van && !naoVan ? { nome: van.nome, sub: van.placa || "Transporte" } : null, busca }), photoUrl: child.photoUrl ? (child.photoUrl.startsWith("/objects/") ? `/api/ponto/${org.code}/foto/${child.id}?k=${k}` : child.photoUrl) : null };
}

const doAluno = async (org: Org, id: unknown) => (await db.select().from(childrenTable).where(and(eq(childrenTable.id, Number(id) || 0), eq(childrenTable.schoolId, org.id))))[0];
/** Criança sem pulseira: o porteiro acha pelo nome. Só nome e turma, e só de quem é da escola. */
router.post("/ponto/:code/busca", async (req, res): Promise<void> => {
  const org = await escolaDoPonto(req, res); if (!org) return;
  if (!allowed(`ponto-busca:${org.id}`, 90, 60_000)) { res.status(429).json({ error: "Aguarde um instante." }); return; }
  const nome = clean(req.body?.nome, 40).replace(/[%_\\]/g, "");
  if (nome.length < 2) { res.json({ alunos: [] }); return; }
  const l = await db.select({ id: childrenTable.id, name: childrenTable.name, turma: childrenTable.turma }).from(childrenTable).where(and(eq(childrenTable.schoolId, org.id), or(ilike(childrenTable.name, `%${nome}%`), ilike(childrenTable.preferredName, `%${nome}%`)))).orderBy(asc(childrenTable.name)).limit(8);
  res.json({ alunos: l });
});
router.post("/ponto/:code/marcar", async (req, res): Promise<void> => {
  const org = await escolaDoPonto(req, res); if (!org) return;
  const child = await doAluno(org, req.body?.id);
  if (!child) { res.status(404).json({ error: "Aluno não encontrado" }); return; }
  res.json(await passagem(req, org, child, await umaPorVez(child.id, () => registraPorta(org, child, { entrada: org.pontoEntrada, semPulseira: true }))));
});
/** Com quem a criança saiu: só o transporte dela ou quem os pais autorizaram para hoje. */
router.post("/ponto/:code/com", async (req, res): Promise<void> => {
  const org = await escolaDoPonto(req, res); if (!org) return;
  const child = await doAluno(org, req.body?.id), com = clean(req.body?.com, 80);
  if (!child) { res.status(404).json({ error: "Aluno não encontrado" }); return; }
  const [van] = child.vanId ? await db.select({ nome: vansTable.driverName }).from(vansTable).where(eq(vansTable.id, child.vanId)) : [];
  if (!com || ![van?.nome, ...buscaHoje(child.busca).map((b) => b.nome)].includes(com)) { res.status(403).json({ error: "Esta pessoa não está na lista de quem pode buscar." }); return; }
  res.json(await umaPorVez(child.id, () => registraPorta(org, child, { manual: "saida", com })));
});
/** O aparelho guarda os nomes para quando a internet cair. Aqui ele descobre quais pulseiras ainda valem. */
router.post("/ponto/:code/confere", async (req, res): Promise<void> => {
  const org = await escolaDoPonto(req, res); if (!org) return;
  if (!allowed(`ponto-confere:${org.id}`, 60, 60_000)) { res.status(429).json({ error: "Aguarde um instante." }); return; }
  const lidos = (Array.isArray(req.body?.codigos) ? (req.body.codigos as unknown[]) : []).slice(0, 1500).map((c) => String(c).slice(0, 60));
  const donos = new Map((await db.select({ code: childrenTable.bandCode, nome: childrenTable.name, apelido: childrenTable.preferredName }).from(childrenTable).where(eq(childrenTable.schoolId, org.id))).map((k) => [k.code, k.apelido || k.nome]));
  const valem: Record<string, string> = {}; let chips = 0;
  for (const l of lidos) {
    if (donos.has(l)) valem[l] = donos.get(l)!;
    else if (chips++ < 300) { const { child } = await alunoDaPulseira(org, l); if (child) valem[l] = child.preferredName || child.name; }
  }
  res.json({ valem });
});

router.get("/ponto/:code/foto/:id", async (req, res): Promise<void> => {
  const org = await escolaDoPonto(req, res); if (!org) return;
  const [kid] = await db.select({ photoUrl: childrenTable.photoUrl }).from(childrenTable).where(and(eq(childrenTable.id, Number(req.params.id) || 0), eq(childrenTable.schoolId, org.id)));
  await sendPhoto(res, kid?.photoUrl ?? null);
});

export default router;
