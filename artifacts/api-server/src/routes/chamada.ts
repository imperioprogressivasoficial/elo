import { randomBytes } from "node:crypto";
import { Router, type IRouter, type Request } from "express";
import { eq } from "drizzle-orm";
import { childrenTable, db, settingsTable, usersTable } from "@workspace/db";
import { addNotification, ownedChild } from "./elo";
import { getSessionUserId } from "../lib/auth";
import { isAdmin } from "./loja";
import { allowed, childByBand, createFoundReport, firstName, ipOf, placeFoundReport } from "./achados";
import { logger } from "../lib/logger";

/**
 * Chamada de vídeo de quem encontrou a criança. O celular de quem achou (sem app, sem conta) chama a família; o primeiro
 * responsável que atender fala por vídeo. O vídeo vai direto entre os dois celulares (WebRTC); o servidor só troca as
 * descrições da chamada e entrega a retransmissão (TURN da Cloudflare) quando a rede do celular não deixa ligar direto.
 * Nada é gravado. A chamada vive só na memória do servidor e some 10 minutos depois de acabar.
 */
const router: IRouter = Router();

type Status = "chamando" | "atendida" | "encerrada" | "perdida";
type Call = {
  id: string; token: string; childId: number; familyId: number; reportId: number; childName: string;
  finderName: string | null; finderPhone: string | null; message: string | null; lat: number | null; lng: number | null;
  accuracy: number | null; locAt: number | null;
  status: Status; offer: string | null; answer: string | null; answeredBy: string | null;
  createdAt: number; answeredAt: number | null; endedAt: number | null;
};
const RING_MS = 60_000;
const calls = new Map<string, Call>();

function sweep() {
  const now = Date.now();
  for (const [id, c] of calls) {
    if (c.status === "chamando" && now - c.createdAt > RING_MS) finish(c, "perdida");
    if (c.status === "atendida" && now - (c.answeredAt ?? now) > 60 * 60_000) finish(c, "encerrada");
    if (c.endedAt && now - c.endedAt > 10 * 60_000) calls.delete(id);
  }
}
setInterval(sweep, 5_000).unref();

function finish(c: Call, status: "encerrada" | "perdida") {
  if (c.status === "encerrada" || c.status === "perdida") return;
  const wasRinging = c.status === "chamando";
  c.status = status; c.endedAt = Date.now();
  if (wasRinging && status === "perdida") {
    addNotification(c.familyId, `Chamada perdida de quem está com ${c.childName}`, `${c.finderName ?? "Uma pessoa"} tentou falar com vocês por vídeo. Veja a localização e o contato.`, "found", `call-missed-${c.id}`, `/achado/${c.reportId}`).catch(() => {});
  }
}

const sdpOf = (raw: unknown) => { const s = String(raw ?? ""); return s.startsWith("v=0") && s.length < 20_000 ? s : null; };
const finderOk = (c: Call | undefined, req: Request) => Boolean(c && String(req.query.t ?? req.body?.t ?? "") === c.token);
async function familyCall(req: Request, id: string) {
  const c = calls.get(id);
  const userId = await getSessionUserId(req);
  if (!c || !userId) return { c: undefined, userId };
  return { c: (await ownedChild(c.childId, userId)) ? c : undefined, userId };
}

/* ---------- Retransmissão (TURN). Chave guardada no banco, nunca no repositório. ---------- */
type Turn = { keyId: string; token: string };
let iceCache: { at: number; servers: unknown[] } | null = null;
const STUN = [{ urls: ["stun:stun.cloudflare.com:3478", "stun:stun.l.google.com:19302"] }];
async function turnKey(): Promise<Turn | null> {
  const [row] = await db.select().from(settingsTable).where(eq(settingsTable.key, "turn"));
  try { return row ? JSON.parse(row.value) as Turn : null; } catch { return null; }
}
async function iceServers(): Promise<unknown[]> {
  if (iceCache && Date.now() - iceCache.at < 30 * 60_000) return iceCache.servers;
  const key = await turnKey();
  if (!key) return STUN;
  try {
    const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${key.keyId}/credentials/generate-ice-servers`, {
      method: "POST", headers: { Authorization: `Bearer ${key.token}`, "Content-Type": "application/json" }, body: JSON.stringify({ ttl: 4 * 60 * 60 }),
    });
    if (!r.ok) throw new Error(`TURN ${r.status}`);
    const data = await r.json() as { iceServers?: unknown[] | unknown };
    const servers = Array.isArray(data.iceServers) ? data.iceServers : data.iceServers ? [data.iceServers] : [];
    if (!servers.length) throw new Error("TURN vazio");
    iceCache = { at: Date.now(), servers };
    return servers;
  } catch (err) {
    logger.warn({ err }, "TURN indisponível; chamada só com STUN");
    return STUN;
  }
}

router.put("/loja/admin/turn", async (req, res): Promise<void> => {
  if (!isAdmin(req)) { res.status(401).json({ error: "Chave inválida" }); return; }
  const keyId = String(req.body?.keyId ?? "").trim(), token = String(req.body?.token ?? "").trim();
  if (!/^[A-Za-z0-9_-]{8,}$/.test(keyId) || token.length < 16) { res.status(400).json({ error: "Informe keyId e token" }); return; }
  const value = JSON.stringify({ keyId, token });
  await db.insert(settingsTable).values({ key: "turn", value }).onConflictDoUpdate({ target: settingsTable.key, set: { value } });
  iceCache = null;
  const servers = await iceServers();
  res.json({ ok: true, turn: servers.some((s) => JSON.stringify(s).includes("turn:")) });
});

/* ---------- Quem encontrou ---------- */
router.post("/pulseira/:code/chamada", async (req, res): Promise<void> => {
  const { code, child } = await childByBand(req.params.code);
  if (!child || !code) { res.status(404).json({ error: "Esta pulseira não está ativa. Procure um segurança, a polícia ou a escola mais próxima." }); return; }
  if (!allowed(`call-ip:${ipOf(req)}`, 4, 10 * 60_000) || !allowed(`call-band:${child.id}`, 8, 60 * 60_000)) {
    res.status(429).json({ error: "A família já recebeu várias chamadas. Aguarde alguns minutos." }); return;
  }
  const active = [...calls.values()].find((c) => c.childId === child.id && (c.status === "chamando" || c.status === "atendida"));
  if (active) { res.status(409).json({ error: "Já tem uma chamada em andamento para esta família." }); return; }
  const report = await createFoundReport(child, req.body ?? {});
  const call: Call = {
    id: randomBytes(9).toString("base64url"), token: randomBytes(18).toString("base64url"),
    childId: child.id, familyId: child.familyId, reportId: report.id, childName: firstName(child),
    finderName: report.finderName, finderPhone: report.finderPhone, message: report.message, lat: report.lat, lng: report.lng,
    accuracy: report.accuracy, locAt: report.lat !== null ? Date.now() : null,
    status: "chamando", offer: null, answer: null, answeredBy: null, createdAt: Date.now(), answeredAt: null, endedAt: null,
  };
  calls.set(call.id, call);
  await addNotification(child.familyId, `Chamada de vídeo: alguém está com ${call.childName}`, `${call.finderName ?? "Uma pessoa"} leu a pulseira e está chamando vocês agora. Toque para atender.`, "found", `call-${call.id}`, `/chamada/${call.id}`);
  res.status(201).json({ id: call.id, token: call.token, ringMs: RING_MS, lost: Boolean(child.lostSince), phone: child.lostSince ? child.lostPhone : null });
});

router.get("/chamada/:id/ice", async (req, res): Promise<void> => {
  const c = calls.get(String(req.params.id));
  const fam = finderOk(c, req) ? null : await familyCall(req, String(req.params.id));
  if (!finderOk(c, req) && !fam?.c) { res.status(404).json({ error: "Chamada não encontrada" }); return; }
  res.json({ iceServers: await iceServers() });
});

router.put("/chamada/:id/oferta", (req, res): void => {
  const c = calls.get(String(req.params.id));
  if (!finderOk(c, req)) { res.status(404).json({ error: "Chamada não encontrada" }); return; }
  const sdp = sdpOf(req.body?.sdp);
  if (!sdp) { res.status(400).json({ error: "Chamada inválida" }); return; }
  if (c!.status === "chamando") c!.offer = sdp;
  res.json({ status: c!.status });
});

router.put("/chamada/:id/local", async (req, res): Promise<void> => {
  const c = calls.get(String(req.params.id));
  if (!finderOk(c, req)) { res.status(404).json({ error: "Chamada não encontrada" }); return; }
  if (c!.locAt && Date.now() - c!.locAt < 3000) { res.json({ ok: true }); return; }
  const report = await placeFoundReport(c!.reportId, req.body ?? {});
  if (report) { c!.lat = report.lat; c!.lng = report.lng; c!.accuracy = report.accuracy; c!.locAt = Date.now(); }
  res.json({ ok: Boolean(report) });
});

router.get("/chamada/:id/estado", async (req, res): Promise<void> => {
  sweep();
  const c = calls.get(String(req.params.id));
  if (finderOk(c, req)) { res.json({ status: c!.status, answer: c!.answer, answeredBy: c!.answeredBy }); return; }
  const fam = await familyCall(req, String(req.params.id));
  if (!fam.c) { res.status(404).json({ error: "Chamada não encontrada" }); return; }
  res.json({ status: fam.c.status, answeredBy: fam.c.answeredBy, lat: fam.c.lat, lng: fam.c.lng, accuracy: fam.c.accuracy, locAt: fam.c.locAt ? new Date(fam.c.locAt).toISOString() : null });
});

/* ---------- Família ---------- */
function familyView(c: Call) {
  return { id: c.id, status: c.status, childId: c.childId, childName: c.childName, finderName: c.finderName, finderPhone: c.finderPhone, message: c.message, lat: c.lat, lng: c.lng, accuracy: c.accuracy, locAt: c.locAt ? new Date(c.locAt).toISOString() : null, reportId: c.reportId, answeredBy: c.answeredBy, createdAt: new Date(c.createdAt).toISOString(), ringMs: RING_MS };
}

/** O app aberto pergunta a cada poucos segundos se tem chamada tocando para a família. */
router.get("/chamadas/tocando", async (req, res): Promise<void> => {
  const userId = await getSessionUserId(req);
  if (!userId) { res.json([]); return; }
  sweep();
  const [me] = await db.select({ owner: usersTable.familyOwnerId }).from(usersTable).where(eq(usersTable.id, userId));
  const root = me?.owner ?? userId;
  res.json([...calls.values()].filter((c) => c.familyId === root && c.status === "chamando").map(familyView));
});

router.get("/chamada/:id", async (req, res): Promise<void> => {
  sweep();
  const { c, userId } = await familyCall(req, String(req.params.id));
  if (!userId) { res.status(401).json({ error: "Sessão necessária" }); return; }
  if (!c) { res.status(404).json({ error: "Esta chamada já acabou." }); return; }
  const [child] = await db.select({ photoUrl: childrenTable.photoUrl }).from(childrenTable).where(eq(childrenTable.id, c.childId));
  res.json({ ...familyView(c), offer: c.status === "chamando" ? c.offer : null, childPhotoUrl: child?.photoUrl ?? null });
});

router.post("/chamada/:id/atender", async (req, res): Promise<void> => {
  const { c, userId } = await familyCall(req, String(req.params.id));
  if (!c || !userId) { res.status(404).json({ error: "Esta chamada já acabou." }); return; }
  if (c.status !== "chamando") { res.status(409).json({ error: c.status === "atendida" ? `${c.answeredBy ?? "Outra pessoa da família"} já atendeu.` : "Esta chamada já acabou." }); return; }
  const sdp = sdpOf(req.body?.sdp);
  if (!sdp) { res.status(400).json({ error: "Não deu para atender" }); return; }
  const [me] = await db.select({ name: usersTable.name }).from(usersTable).where(eq(usersTable.id, userId));
  c.answer = sdp; c.status = "atendida"; c.answeredAt = Date.now(); c.answeredBy = (me?.name ?? "Família").trim().split(/\s+/)[0];
  res.json({ status: c.status });
});

router.post("/chamada/:id/encerrar", async (req, res): Promise<void> => {
  const id = String(req.params.id);
  const c = calls.get(id);
  const ok = finderOk(c, req) || Boolean((await familyCall(req, id)).c);
  if (!c || !ok) { res.status(404).json({ error: "Chamada não encontrada" }); return; }
  finish(c, c.status === "chamando" && !finderOk(c, req) ? "encerrada" : c.status === "chamando" ? "perdida" : "encerrada");
  res.json({ status: c.status });
});

export default router;
