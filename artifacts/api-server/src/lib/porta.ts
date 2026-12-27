import { and, desc, eq, inArray } from "drizzle-orm";
import { childrenTable, db, routinesTable } from "@workspace/db";
import { addNotification, brTime, lastBandEvents } from "../routes/elo";
import type { Org } from "./painel";

type Kid = typeof childrenTable.$inferSelect;
export const SAIDA = "Saiu da escola", ENTRADA = "Chegou na escola";
export type Passagem = { id: number; name: string; time: string; repeated: boolean; tipo: "entrada" | "saida" };

/** Marca a passagem da criança pelo portão e avisa a família. O mesmo registro em 10 minutos não conta de novo. */
export async function registraPorta(org: Org, child: Kid, tipo: "entrada" | "saida", opt: { at?: Date; /** Quem levou a criança, na saída. */ com?: string } = {}): Promise<Passagem> {
  const at = opt.at ?? new Date(), { date, time } = brTime(at), name = child.preferredName || child.name, com = tipo === "saida" ? opt.com : undefined;
  const [before] = await db.select({ id: routinesTable.id, title: routinesTable.title, time: routinesTable.time, at: routinesTable.createdAt, d: routinesTable.description }).from(routinesTable)
    .where(and(eq(routinesTable.childId, child.id), eq(routinesTable.date, date), inArray(routinesTable.title, [SAIDA, ENTRADA]))).orderBy(desc(routinesTable.id)).limit(1);
  if (before && before.title === (tipo === "entrada" ? ENTRADA : SAIDA) && Math.abs(at.getTime() - before.at.getTime()) < 10 * 60_000) {
    if (!com || before.d.startsWith("Com ")) return { id: child.id, name, time: before.time, repeated: true, tipo };
    // A saída já estava registrada: falta só dizer com quem.
    await db.update(routinesTable).set({ description: `Com ${com} · registrado por ${org.name}` }).where(eq(routinesTable.id, before.id));
    await addNotification(child.familyId, `${name} saiu da escola com ${com}`, `Às ${before.time}. Registrado por ${org.name}.`, "trip");
    return { id: child.id, name, time: before.time, repeated: false, tipo };
  }
  await db.insert(routinesTable).values({ childId: child.id, title: tipo === "entrada" ? ENTRADA : SAIDA, description: com ? `Com ${com} · registrado por ${org.name}` : `Registrado por ${org.name}`, date, time, category: "school", status: "confirmed", place: "Escola", createdAt: at });
  // Desceu da van agora há pouco: a família já recebeu esse aviso do motorista.
  const van = tipo === "entrada" ? (await lastBandEvents([child.id])).get(child.id) : undefined;
  const min = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  if (!(van?.type === "alight" && min(time) - min(van.time) >= 0 && min(time) - min(van.time) <= 45))
    await addNotification(child.familyId, `${name} ${tipo === "entrada" ? "chegou na escola" : com ? `saiu da escola com ${com}` : "saiu da escola"}`, `Registrado às ${time} por ${org.name}.`, "trip");
  return { id: child.id, name, time, repeated: false, tipo };
}

/** Última passagem de hoje pelo portão, de cada aluno. */
export async function portaHoje(ids: number[], date: string) {
  const l = ids.length ? await db.select({ childId: routinesTable.childId, title: routinesTable.title, time: routinesTable.time, d: routinesTable.description }).from(routinesTable).where(and(inArray(routinesTable.childId, ids), eq(routinesTable.date, date), inArray(routinesTable.title, [SAIDA, ENTRADA]))).orderBy(routinesTable.id) : [];
  return new Map(l.map((r) => [r.childId, { tipo: r.title === ENTRADA ? "entrada" as const : "saida" as const, time: r.time, com: /^Com (.+) · registrado por /.exec(r.d)?.[1] ?? null }]));
}
