const TIPO = /^(rua|r\.|avenida|av\.?|travessa|tv\.?|alameda|al\.|praça|estrada|rodovia|ladeira|largo|via|vila|beco|caminho|quadra|loteamento|conjunto|condomínio|passagem)\s/i;
const COMPLEMENTO = /^(n[º°o.]?|apto?\.?|apartamento|bloco|bl\.?|casa|lote|lt\.?|qd\.?|km|sala|fundos|s\/n)$/i;
/**
 * O que uma família vê da parada de outra: a rua e o bairro, nunca o número, o complemento ou um apelido como "Casa da vó".
 * Sem uma rua escrita no endereço, devolve null e vale o nome que está no mapa.
 */
export function soRua(label: string | null | undefined): string | null {
  const partes = (label ?? "").split(/\s*,\s*|\s+-\s+/).map((p) => p.trim()).filter(Boolean);
  if (!partes.length || !TIPO.test(partes[0])) return null;
  const palavras = partes[0].split(/\s+/), corta = palavras.findIndex((p, i) => i >= 2 && (/^\d/.test(p) || COMPLEMENTO.test(p)));
  const rua = (corta < 0 ? palavras : palavras.slice(0, corta)).join(" ");
  // O bairro é a primeira parte sem número nem complemento.
  const bairro = partes.slice(1).find((p) => !/\d/.test(p) && !COMPLEMENTO.test(p.split(/\s+/)[0]) && p.length > 2 && p.length <= 40);
  return bairro ? `${rua}, ${bairro}` : rua;
}
