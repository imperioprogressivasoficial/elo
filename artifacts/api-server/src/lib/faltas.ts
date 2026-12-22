import { and, eq, inArray, isNull } from "drizzle-orm";
import { absencesTable, db } from "@workspace/db";

export const PERIODS = ["dia", "ida", "volta"] as const;
export type Absence = typeof absencesTable.$inferSelect;

/** Faltas avisadas para um dia, por criança. */
export async function absencesOn(childIds: number[], date: string) {
  if (!childIds.length) return new Map<number, Absence>();
  const rows = await db.select().from(absencesTable).where(and(inArray(absencesTable.childId, childIds), eq(absencesTable.date, date)));
  return new Map(rows.map((row) => [row.childId, row]));
}

export function isAbsent(row: Pick<Absence, "period"> | undefined, period: "manha" | "tarde") {
  return !!row && (row.period === "dia" || row.period === (period === "manha" ? "ida" : "volta"));
}

/** A lista chegou ao celular do motorista: guarda a hora da primeira vez, para o pai saber. */
export async function markAbsencesSeen(rows: Absence[]) {
  const ids = rows.filter((row) => !row.seenAt).map((row) => row.id);
  if (ids.length) await db.update(absencesTable).set({ seenAt: new Date() }).where(and(inArray(absencesTable.id, ids), isNull(absencesTable.seenAt)));
}
