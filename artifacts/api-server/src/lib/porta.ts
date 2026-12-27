import { and, desc, eq, inArray, like, or } from "drizzle-orm";
import { bandChipsTable, childrenTable, db, routinesTable } from "@workspace/db";
import { addNotification, brTime, lastBandEvents, parseBandCode } from "../routes/elo";
import type { Org } from "./painel";

type Kid = typeof childrenTable.$inferSelect;
export const SAIDA = "Saiu da escola", ENTRADA = "Chegou na escola";
export type Passagem = { id: number; name: string; time: string; repeated: boolean; tipo: "entrada" | "saida" };

/** Marca a passagem da criança pelo portão e avisa a família. A mesma pulseira em 10 minutos não conta de novo. */
export async function registraPorta(org: Org, child: Kid, opt: { entrada?: boolean; at?: Date; /** Sem pulseira: a escola marca na ficha, dizendo se entrou ou saiu. */ manual?: "entrada" | "saida"; /** Achado pelo nome no portão. */ semPulseira?: boolean; /** Quem levou a criança, na saída. */ com?: string } = {}): Promise<Passagem> {
  const at = opt.at ?? new Date(), { date, time } = brTime(at), name = child.preferredName || child.name;
  const [before] = await db.select({ id: routinesTable.id, title: routinesTable.title, time: routinesTable.time, at: routinesTable.createdAt }).from(routinesTable)
    .where(and(eq(routinesTable.childId, child.id), eq(routinesTable.date, date), inArray(routinesTable.title, [SAIDA, ENTRADA]))).orderBy(desc(routinesTable.id)).limit(1);
  if (before && Math.abs(at.getTime() - before.at.getTime()) < 10 * 60_000 && opt.com && before.title === SAIDA) {
    // A pulseira já tinha registrado a saída: falta só dizer com quem.
    await db.update(routinesTable).set({ description: `Com ${opt.com} · registrado por ${org.name}` }).where(eq(routinesTable.id, before.id));
    await addNotification(child.familyId, `${name} saiu da escola com ${opt.com}`, `Às ${before.time}. Registrado por ${org.name}.`, "trip");
    return { id: child.id, name, time: before.time, repeated: false, tipo: "saida" };
  }
  if (before && Math.abs(at.getTime() - before.at.getTime()) < 10 * 60_000) return { id: child.id, name, time: before.time, repeated: true, tipo: before.title === ENTRADA ? "entrada" : "saida" };
  const tipo = opt.manual ?? (opt.entrada && before?.title !== ENTRADA ? "entrada" : "saida");
  await db.insert(routinesTable).values({ childId: child.id, title: tipo === "entrada" ? ENTRADA : SAIDA, description: opt.com && tipo === "saida" ? `Com ${opt.com} · registrado por ${org.name}` : opt.manual || opt.semPulseira ? `Marcado por ${org.name}, sem pulseira` : `Pulseira lida por ${org.name}`, date, time, category: "school", status: "confirmed", place: "Escola", createdAt: at });
  // Desceu da van agora há pouco: a família já recebeu esse aviso do motorista.
  const van = tipo === "entrada" ? (await lastBandEvents([child.id])).get(child.id) : undefined;
  const min = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  if (!(van?.type === "alight" && min(time) - min(van.time) >= 0 && min(time) - min(van.time) <= 45))
    await addNotification(child.familyId, `${name} ${tipo === "entrada" ? "chegou na escola" : opt.com ? `saiu da escola com ${opt.com}` : "saiu da escola"}`, `Registrado às ${time} por ${org.name}.`, "trip");
  return { id: child.id, name, time, repeated: false, tipo };
}

/** Última passagem de hoje pelo portão, de cada aluno. */
export async function portaHoje(ids: number[], date: string) {
  const l = ids.length ? await db.select({ childId: routinesTable.childId, title: routinesTable.title, time: routinesTable.time, d: routinesTable.description }).from(routinesTable).where(and(inArray(routinesTable.childId, ids), eq(routinesTable.date, date), inArray(routinesTable.title, [SAIDA, ENTRADA]))).orderBy(routinesTable.id) : [];
  return new Map(l.map((r) => [r.childId, { tipo: r.title === ENTRADA ? "entrada" as const : "saida" as const, time: r.time, com: /^Com (.+) · registrado por /.exec(r.d)?.[1] ?? null }]));
}

const limpo = (raw: unknown) => String(raw ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 24);
/** Guarda o número do chip junto do código da pulseira. O primeiro que chega vale: ninguém troca o dono de um chip. */
export async function aprendeChip(raw: unknown, bandCode: string) {
  const chip = limpo(raw);
  if (chip.length < 8 || chip === bandCode) return;
  await db.insert(bandChipsTable).values({ chip, bandCode }).onConflictDoNothing();
}

const inverte = (hex: string) => (hex.match(/../g) ?? []).reverse().join("");
/**
 * O leitor USB "digita" o número do chip de um jeito em cada modelo: 14 letras e números, só os 4 primeiros bytes,
 * ao contrário, ou em decimal. Devolve os códigos de pulseira que combinam.
 */
async function codigosDoChip(raw: unknown): Promise<string[]> {
  const t = limpo(raw); if (t.length < 8) return [];
  const comeco = new Set<string>();
  const poe = (hex: string) => { if (/^[0-9A-F]+$/.test(hex)) { comeco.add(hex); comeco.add(inverte(hex)); } };
  if (/^[0-9A-F]{8}$|^[0-9A-F]{14}$/.test(t)) poe(t);
  if (/^\d{8,10}$/.test(t) && Number(t) <= 0xffffffff) poe(Number(t).toString(16).toUpperCase().padStart(8, "0"));
  if (/^\d{11,17}$/.test(t)) poe(BigInt(t).toString(16).toUpperCase().padStart(14, "0"));
  const rows = await db.select({ code: bandChipsTable.bandCode }).from(bandChipsTable).where(or(eq(bandChipsTable.chip, t), ...[...comeco].map((p) => like(bandChipsTable.chip, `${p}%`)))).limit(20);
  return [...new Set(rows.map((r) => r.code))];
}

/** Acha o aluno desta escola pela pulseira: primeiro o código do QR Code ou do chip gravado, depois o número de fábrica. */
export async function alunoDaPulseira(org: Org, lido: unknown): Promise<{ child?: Kid; motivo?: "outra" | "solta" | "nova" | "inativa" }> {
  const code = parseBandCode(lido);
  const [byCode] = code ? await db.select().from(childrenTable).where(eq(childrenTable.bandCode, code)) : [];
  if (byCode) return byCode.schoolId === org.id ? { child: byCode } : { motivo: byCode.schoolId ? "outra" : "solta" };
  if (/\/p\/[a-z0-9]{8}/i.test(String(lido))) return { motivo: "inativa" };
  const codes = await codigosDoChip(lido);
  if (!codes.length) return { motivo: "nova" };
  const kids = await db.select().from(childrenTable).where(inArray(childrenTable.bandCode, codes));
  const mine = kids.filter((k) => k.schoolId === org.id);
  // Número curto pode combinar com duas pulseiras: na dúvida, não registra a criança errada.
  return mine.length === 1 ? { child: mine[0] } : { motivo: mine.length ? "nova" : "outra" };
}
