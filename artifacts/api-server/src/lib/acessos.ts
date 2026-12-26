import { createHash } from "node:crypto";
import { and, eq, isNull, ne, or } from "drizzle-orm";
import { aparelhosTable, db, pushSubscriptionsTable } from "@workspace/db";

/** O número da sessão vale como senha: para a tela e para as outras tabelas vai só um resumo dele. */
export const resumoSessao = (id: string) => createHash("sha256").update(`aparelho:${id}`).digest("hex").slice(0, 20);

/**
 * Quem saiu da conta para também de receber avisos, cartão da viagem e widget naquele celular.
 * `so`: um aparelho. `menos`: todos, menos este. Cadastro antigo, sem a sessão anotada, sai junto e volta sozinho quando o app abre.
 */
export async function cortaAvisos(dono: { userId: number } | { vanId: number }, quem: { so?: string; menos?: string | null } = {}) {
  for (const t of [aparelhosTable, pushSubscriptionsTable]) {
    const deles = "userId" in dono ? eq(t.userId, dono.userId) : eq(t.vanId, dono.vanId);
    const filtro = quem.so ? eq(t.sessao, quem.so) : quem.menos ? or(isNull(t.sessao), ne(t.sessao, quem.menos)) : undefined;
    // O mesmo navegador pode ser do motorista e de um pai: sai só o lado que perdeu o acesso.
    if (t === pushSubscriptionsTable && "vanId" in dono) await db.update(pushSubscriptionsTable).set({ vanId: null }).where(and(deles, filtro));
    else await db.delete(t).where(and(deles, filtro));
  }
}
