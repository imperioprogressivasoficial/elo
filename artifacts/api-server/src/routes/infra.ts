import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { db, pushSubscriptionsTable } from "@workspace/db";
import { detalhes, rodaRotinas, saude } from "../lib/infra";
import { vapidPublicKey } from "../lib/push";
import { driverAccess, vanByCode } from "./elo";
import { isAdmin } from "./loja";

const router: IRouter = Router();

let guardada: { em: number; r: ReturnType<typeof saude> } | null = null;
const agora = () => { if (!guardada || Date.now() - guardada.em > 10_000) guardada = { em: Date.now(), r: saude() }; return guardada.r; };

/** Aberta de propósito: quem vigia de fora não precisa de senha, e aqui não sai dado de ninguém. */
router.get("/saude", async (_req, res): Promise<void> => {
  const { status, quando, itens } = await agora();
  res.set("Cache-Control", "no-store").status(status === "grave" ? 503 : 200).json({ status, quando, itens: itens.map((i) => (i.ok && /^(Avisos? d|Resumo|Cópia|Limpeza)/.test(i.nome) ? { ...i, texto: "Em dia" } : i)) });
});
/** Roda só o que está na hora. Chamar à toa não faz nada, por isso também não pede senha. */
router.post("/infra/rodar", async (_req, res): Promise<void> => {
  const feitas = await rodaRotinas();
  res.json({ ok: feitas.every((f) => f.ok), feitas: feitas.map(({ nome, ok }) => ({ nome, ok })) });
});
router.get("/infra/painel", async (req, res): Promise<void> => {
  if (!isAdmin(req)) { res.status(401).json({ error: "Chave inválida." }); return; }
  res.json({ ...(await agora()), ...(await detalhes()) });
});

/** Avisos no celular do motorista: hora de sair, trajeto parado, localização desligada. */
router.route("/driver/:code/avisos").all(async (req, res, next): Promise<void> => {
  const van = await vanByCode(String(req.params.code));
  if (!van) { res.status(404).json({ error: "Van não encontrada" }); return; }
  const a = await driverAccess(req, van);
  if (!a || a.role === "helper") { res.status(403).json({ error: "Só o motorista recebe estes avisos." }); return; }
  res.locals.vanId = van.id; next();
}).get(async (_req, res): Promise<void> => { res.json({ pushKey: await vapidPublicKey().catch(() => null) }); })
  .post(async (req, res): Promise<void> => {
    const endpoint = String(req.body?.endpoint ?? ""), p256dh = String(req.body?.keys?.p256dh ?? ""), auth = String(req.body?.keys?.auth ?? ""), vanId = res.locals.vanId as number;
    if (!/^https:\/\//.test(endpoint) || endpoint.length > 1000 || !p256dh || !auth) { res.status(400).json({ error: "Inscrição inválida" }); return; }
    await db.insert(pushSubscriptionsTable).values({ vanId, endpoint, p256dh, auth }).onConflictDoUpdate({ target: pushSubscriptionsTable.endpoint, set: { vanId, p256dh, auth } });
    res.status(201).json({ ok: true });
  })
  .delete(async (req, res): Promise<void> => { await db.update(pushSubscriptionsTable).set({ vanId: null }).where(eq(pushSubscriptionsTable.endpoint, String(req.body?.endpoint ?? ""))); res.json({ ok: true }); });

export default router;
