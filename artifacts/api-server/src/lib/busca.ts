import { brTime } from "../routes/elo";

type Busca = { nome: string; quem: string; dia?: string };
/** Tira da lista quem estava autorizado só em um dia que já passou. Os pais ainda veem quem vale para um dia futuro. */
export const buscaValida = (l: Busca[]) => l.filter((b) => !b.dia || b.dia >= brTime().date);
/** Quem pode buscar hoje: é o que a escola, o portão e o motorista conferem. */
export const buscaHoje = (l: Busca[]) => l.filter((b) => !b.dia || b.dia === brTime().date);
