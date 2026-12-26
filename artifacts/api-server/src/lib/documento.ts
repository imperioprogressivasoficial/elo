/** CPF, CNPJ, CEP e chave Pix: conferência pelos dígitos, consulta pública e máscara para a tela. */
import { logger } from "./logger";

const nums = (v: unknown) => String(v ?? "").replace(/\D/g, "");
export function cpfOk(v: string) {
  if (!/^\d{11}$/.test(v) || /^(\d)\1+$/.test(v)) return false;
  const dv = (n: number) => { let s = 0; for (let i = 0; i < n; i++) s += Number(v[i]) * (n + 1 - i); return ((s * 10) % 11) % 10; };
  return dv(9) === Number(v[9]) && dv(10) === Number(v[10]);
}
/** Vale também para o CNPJ com letras, em uso desde julho de 2026: cada letra entra na conta com o código dela menos 48. */
export function cnpjOk(v: string) {
  if (!/^[A-Z0-9]{12}\d{2}$/.test(v) || /^(.)\1+$/.test(v)) return false;
  const dv = (n: number) => { let s = 0; for (let i = n - 1, p = 2; i >= 0; i--, p = p === 9 ? 2 : p + 1) s += (v.charCodeAt(i) - 48) * p; const r = s % 11; return r < 2 ? 0 : 11 - r; };
  return dv(12) === Number(v[12]) && dv(13) === Number(v[13]);
}
export const limpaDoc = (v: unknown) => String(v ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 14);
export const docBonito = (d: string) => (d.length === 11 ? d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4") : d.replace(/(.{2})(.{3})(.{3})(.{4})(.{2})/, "$1.$2.$3/$4-$5"));
/** Só o miolo, o bastante para a pessoa reconhecer o próprio documento. */
export const docMascara = (d: string) => (d.length === 11 ? `•••.${d.slice(3, 6)}.${d.slice(6, 9)}-••` : `${d.slice(0, 2)}.•••.•••/${d.slice(8, 12)}-${d.slice(12)}`);

export type PixTipo = "doc" | "celular" | "email" | "aleatoria";
/** Devolve a chave no formato que o banco pede, ou nulo. "doc" é o próprio CPF ou CNPJ do cadastro. */
export function limpaPix(tipo: unknown, valor: unknown, doc: string): { tipo: PixTipo; chave: string } | null {
  const v = String(valor ?? "").trim();
  if (tipo === "doc") return { tipo, chave: doc };
  if (tipo === "celular") { const d = nums(v).replace(/^55(?=\d{11}$)/, ""); return /^[1-9]\d9\d{8}$/.test(d) ? { tipo, chave: `+55${d}` } : null; }
  if (tipo === "email") return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) && v.length <= 77 ? { tipo, chave: v.toLowerCase() } : null;
  if (tipo === "aleatoria") return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v) ? { tipo, chave: v.toLowerCase() } : null;
  return null;
}
export function pixMascara(chave: string) {
  if (chave.includes("@")) { const [a, b] = chave.split("@"); return `${a!.slice(0, 2)}•••@${b}`; }
  if (chave.startsWith("+55")) return `(${chave.slice(3, 5)}) •••••-${chave.slice(-4)}`;
  if (cpfOk(chave) || cnpjOk(chave)) return docMascara(chave);
  return chave.length > 12 ? `${chave.slice(0, 4)}••••${chave.slice(-4)}` : `••••${chave.slice(-3)}`;
}

export type Empresa = { cnpj: string; nome: string; fantasia: string | null; situacao: string; socios: string[]; endereco: { cep: string; rua: string; numero: string; complemento: string; bairro: string; cidade: string; uf: string } };
const guardadas = new Map<string, { at: number; e: Empresa | null }>();
const bonito = (v: unknown) => String(v ?? "").trim().toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase()).replace(/ (Da|De|Do|Das|Dos|E) /g, (x) => x.toLowerCase());
/** Cadastro público do CNPJ. Nulo: não existe. Erro: a consulta não respondeu e a pessoa preenche à mão. */
export async function consultaCnpj(cnpj: string): Promise<Empresa | null> {
  const ja = guardadas.get(cnpj); if (ja && Date.now() - ja.at < 6 * 3600_000) return ja.e;
  const base = (process.env.CNPJ_API_URL ?? "https://brasilapi.com.br/api/cnpj/v1").replace(/\/+$/, "");
  const r = await fetch(`${base}/${cnpj}`, { signal: AbortSignal.timeout(8000), headers: { "User-Agent": "app/1.0" } });
  if (r.status !== 404 && !r.ok) { logger.warn({ status: r.status }, "Consulta de CNPJ falhou"); throw new Error("consulta"); }
  const d = r.ok ? (await r.json()) as Record<string, unknown> : null;
  const e: Empresa | null = d && d.razao_social ? {
    cnpj, nome: String(d.razao_social).trim(), fantasia: String(d.nome_fantasia ?? "").trim() || null, situacao: String(d.descricao_situacao_cadastral ?? "").trim().toUpperCase() || "NÃO INFORMADA",
    socios: (Array.isArray(d.qsa) ? d.qsa as { nome_socio?: string }[] : []).map((s) => String(s.nome_socio ?? "").trim()).filter(Boolean).slice(0, 10),
    endereco: { cep: nums(d.cep), rua: bonito([d.descricao_tipo_de_logradouro, d.logradouro].filter(Boolean).join(" ")), numero: String(d.numero ?? "").trim(), complemento: bonito(d.complemento), bairro: bonito(d.bairro), cidade: bonito(d.municipio), uf: String(d.uf ?? "") },
  } : null;
  if (guardadas.size > 2000) guardadas.clear(); guardadas.set(cnpj, { at: Date.now(), e });
  return e;
}
/** Rua, bairro e cidade de um CEP. Nulo: CEP não existe. */
export async function consultaCep(cep: string) {
  const r = await fetch(`${(process.env.CEP_API_URL ?? "https://viacep.com.br/ws").replace(/\/+$/, "")}/${cep}/json/`, { signal: AbortSignal.timeout(6000) });
  if (!r.ok) throw new Error("consulta");
  const d = (await r.json()) as Record<string, string>;
  return d.erro ? null : { cep, rua: d.logradouro ?? "", bairro: d.bairro ?? "", cidade: d.localidade ?? "", uf: d.uf ?? "" };
}
/** "JOAO DA SILVA" e "João Silva" são a mesma pessoa? Primeiro e último nome bastam para o alerta. */
const semAcento = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim().split(/\s+/);
export const mesmoNome = (a: string, b: string) => { const x = semAcento(a), y = semAcento(b); return x[0] === y[0] && x.at(-1) === y.at(-1); };
