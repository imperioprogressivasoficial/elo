import { and, desc, eq, gt, inArray } from "drizzle-orm";
import { db, tripMarksTable } from "@workspace/db";

/** O que a família pode marcar junto com as estrelas. */
export const ELOGIOS = ["pontual", "cuidado", "gentil", "limpo", "direcao"] as const;
export const PROBLEMAS = ["atraso", "pressa", "trato", "limpeza", "cinto"] as const;
/** Com menos famílias que isso a nota não aparece: seria fácil descobrir quem deu, e uma só pessoa decidiria a média. */
export const MINIMO = 3;
const DIAS = 180;

type Marca = { vanId: number | null; userId: number; stars: number | null; motivos: string[] };
const conta = (rows: Marca[]) => {
  const familias = new Map<number, number[]>();
  for (const r of rows) familias.set(r.userId, [...(familias.get(r.userId) ?? []), r.stars!]);
  // Cada família vale um: quem avalia todo dia não pesa mais do que quem avaliou uma vez.
  const medias = [...familias.values()].map((x) => x.reduce((a, b) => a + b, 0) / x.length);
  return { familias: medias.length, media: medias.length ? Math.round((medias.reduce((a, b) => a + b, 0) / medias.length) * 10) / 10 : null };
};
const busca = (vanIds: number[]) => (vanIds.length ? db.select({ vanId: tripMarksTable.vanId, userId: tripMarksTable.userId, stars: tripMarksTable.stars, motivos: tripMarksTable.motivos }).from(tripMarksTable)
  .where(and(inArray(tripMarksTable.vanId, vanIds), gt(tripMarksTable.stars, 0), gt(tripMarksTable.updatedAt, new Date(Date.now() - DIAS * 86_400_000)))).orderBy(desc(tripMarksTable.id)).limit(5000) : Promise.resolve([] as Marca[]));

/** Nota que as famílias veem. Nula até ter famílias suficientes. */
export async function notaPublica(vanId: number) {
  const c = conta(await busca([vanId]));
  return c.familias >= MINIMO ? { media: c.media!, familias: c.familias } : null;
}

/** O que o motorista vê: a média, quantas de cada e o que mais marcaram. Nunca quem deu, nem o dia. */
export async function notaDoMotorista(vanId: number) {
  const rows = await busca([vanId]), c = conta(rows);
  if (c.familias < MINIMO) return { media: null, familias: c.familias, faltam: MINIMO - c.familias, barras: [], elogios: [], melhorar: [] };
  const soma = (lista: readonly string[]) => lista.map((k) => ({ k, n: new Set(rows.filter((r) => r.motivos.includes(k)).map((r) => r.userId)).size })).filter((x) => x.n).sort((a, b) => b.n - a.n);
  return { media: c.media, familias: c.familias, faltam: 0, barras: [5, 4, 3, 2, 1].map((s) => ({ s, n: rows.filter((r) => r.stars === s).length })), elogios: soma(ELOGIOS), melhorar: soma(PROBLEMAS) };
}
