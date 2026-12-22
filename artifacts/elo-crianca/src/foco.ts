/**
 * O ELO mostra só o que é transporte escolar. O resto (casa e rotina da família, passeios, saída pela escola,
 * links temporários, contatos e cuidados) continua no código e no banco, só não aparece para o cliente.
 * Para religar tudo de uma vez: SO_TRANSPORTE = false aqui e em api-server/src/lib/foco.ts.
 */
export const SO_TRANSPORTE: boolean = true;

/** Leituras que são do transporte: embarque e desembarque. */
export const doTransporte = (item: { title: string; category?: string | null }) =>
  !SO_TRANSPORTE || (item.category === 'transport' && /^(Embarcou|Desembarcou)/.test(item.title));

const OUTROS_AVISOS = ['routine', 'reminder', 'alarm', 'care', 'contact'];
export const avisoVisivel = (item: { type?: string | null }) => !SO_TRANSPORTE || !OUTROS_AVISOS.includes(item.type ?? '');
