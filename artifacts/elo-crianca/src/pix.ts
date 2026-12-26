/** Pix copia e cola (BR Code do Banco Central): o banco abre com a chave, o valor e o nome já preenchidos. */
const campo = (id: string, v: string) => `${id}${String(v.length).padStart(2, '0')}${v}`;
const limpa = (s: string, n: number) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n).trim();
function crc(s: string) { let c = 0xffff; for (const ch of s) { c ^= ch.charCodeAt(0) << 8; for (let i = 0; i < 8; i++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xffff : (c << 1) & 0xffff; } return c.toString(16).toUpperCase().padStart(4, '0'); }
export function pixCopiaECola(o: { chave: string; tipo: string; nome: string; cidade: string; cents: number; id: string }) {
  const chave = o.tipo === 'celular' ? `+55${o.chave.replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '')}` : o.chave;
  const corpo = campo('00', '01') + campo('26', campo('00', 'BR.GOV.BCB.PIX') + campo('01', chave)) + campo('52', '0000') + campo('53', '986') + campo('54', (o.cents / 100).toFixed(2)) + campo('58', 'BR') + campo('59', limpa(o.nome, 25) || 'RECEBEDOR') + campo('60', limpa(o.cidade, 15) || 'BRASIL') + campo('62', campo('05', o.id.replace(/[^A-Za-z0-9]/g, '').slice(0, 25) || '***')) + '6304';
  return corpo + crc(corpo);
}
