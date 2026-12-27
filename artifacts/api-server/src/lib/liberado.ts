import { childrenTable, db, identitiesTable, usersTable, vansTable, vehicleChecksTable } from "@workspace/db";
import { and, eq, inArray, isNull, or } from "drizzle-orm";
import { covers, ligaPlanos, paidOrders } from "./plano";

/**
 * O app é grátis para baixar. Para acompanhar ao vivo, a família precisa de duas coisas: identidade conferida e plano pago.
 * O motorista só inicia o primeiro trajeto com rosto e veículo aprovados. Vale para conta criada a partir desta data; quem já usava segue como estava.
 */
export const EXIGE_DESDE = new Date(process.env.EXIGE_DESDE ?? "2026-12-27T03:00:00Z");
/** A equipe responde em até 2 dias. */
export const PRAZO_MS = 48 * 3_600_000;
export const prazoDe = (enviado: Date | null | undefined) => (enviado ? new Date(enviado.getTime() + PRAZO_MS) : null);

type Van = typeof vansTable.$inferSelect;
export const motoristaPreso = (van: Pick<Van, "isDemo" | "createdAt" | "liberadoEm" | "verifiedAt" | "veiculoVerificadoEm">) => !van.isDemo && van.createdAt >= EXIGE_DESDE && !van.liberadoEm && !(van.verifiedAt && van.veiculoVerificadoEm);
/** Rosto e veículo já enviados, esperando a resposta do ELO: a família e o motorista leem "em conferência", não "não verificada". */
export async function emConferencia(van: Pick<Van, "id" | "verifiedAt" | "veiculoVerificadoEm">) {
  if (van.verifiedAt && van.veiculoVerificadoEm) return false;
  const [[i], [v]] = await Promise.all([
    van.verifiedAt ? [{ s: "analise" }] : db.select({ s: identitiesTable.status }).from(identitiesTable).where(eq(identitiesTable.vanId, van.id)),
    van.veiculoVerificadoEm ? [{ s: "analise" }] : db.select({ s: vehicleChecksTable.status }).from(vehicleChecksTable).where(eq(vehicleChecksTable.vanId, van.id))]);
  return i?.s === "analise" && v?.s === "analise";
}
/** Chamado depois de cada aprovação: com as duas prontas, ele está liberado de vez. */
export async function liberaMotorista(vanId: number) {
  const [van] = await db.select().from(vansTable).where(eq(vansTable.id, vanId));
  if (van?.verifiedAt && van.veiculoVerificadoEm && !van.liberadoEm) await db.update(vansTable).set({ liberadoEm: new Date() }).where(and(eq(vansTable.id, vanId), isNull(vansTable.liberadoEm)));
}

export type Liberacao = { exige: boolean; identidade: "nova" | "analise" | "recusado" | "aprovado"; prazo: Date | null; motivo: string | null; paga: Set<number>; /** Planos pagos no site que ainda não foram para nenhuma criança. */ sobrando: number };
/** Situação da família dona das crianças. */
export async function liberacao(rootId: number, kids: { id: number; bandCode: string | null }[]): Promise<Liberacao> {
  const membros = await db.select().from(usersTable).where(or(eq(usersTable.id, rootId), eq(usersTable.familyOwnerId, rootId))), dono = membros.find((u) => u.id === rootId);
  const base = { exige: !!dono && dono.createdAt >= EXIGE_DESDE, identidade: "nova" as Liberacao["identidade"], prazo: null as Date | null, motivo: null as string | null, paga: new Set<number>(), sobrando: 0 };
  if (!base.exige) return base;
  if (membros.some((u) => u.verifiedAt)) base.identidade = "aprovado";
  else {
    const envios = await db.select().from(identitiesTable).where(inArray(identitiesTable.userId, membros.map((u) => u.id))), r = envios.find((x) => x.status === "analise") ?? envios.find((x) => x.status === "recusado");
    if (r) { base.identidade = r.status as "analise" | "recusado"; base.prazo = r.status === "analise" ? prazoDe(r.sentAt) : null; base.motivo = r.reason; }
  }
  base.sobrando = await ligaPlanos(rootId);
  if (kids.length) { const agora = new Map((await db.select({ id: childrenTable.id, b: childrenTable.bandCode }).from(childrenTable).where(inArray(childrenTable.id, kids.map((k) => k.id)))).map((k) => [k.id, k.b])); kids = kids.map((k) => ({ ...k, bandCode: agora.get(k.id) ?? k.bandCode })); }
  const pedidos = await paidOrders(), cobertas = new Set(covers(pedidos).map((c) => c.bandCode));
  for (const k of kids) if (k.bandCode && cobertas.has(k.bandCode)) base.paga.add(k.id);
  return base;
}
/** O que falta para esta criança aparecer ao vivo. `null`: nada. */
export const oQueFalta = (l: Liberacao, childId: number): "identidade" | "plano" | null => (!l.exige ? null : l.identidade !== "aprovado" ? "identidade" : !l.paga.has(childId) && !l.sobrando ? "plano" : null);

/** Para as consultas que se repetem a cada poucos segundos (mapa, rota, posição ao vivo). */
const recentes = new Map<number, { ate: number; l: Promise<Liberacao> }>();
export function liberacaoRapida(rootId: number, kids: { id: number; bandCode: string | null }[]) {
  const tem = recentes.get(rootId); if (tem && tem.ate > Date.now()) return tem.l;
  const l = db.select().from(childrenTable).where(eq(childrenTable.familyId, rootId)).then((todas) => liberacao(rootId, todas.length ? todas : kids));
  if (recentes.size > 5000) recentes.clear(); recentes.set(rootId, { ate: Date.now() + 15_000, l }); l.catch(() => recentes.delete(rootId)); return l;
}
