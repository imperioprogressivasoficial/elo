/**
 * Busca de endereço enquanto a pessoa digita.
 * Photon (dados do OpenStreetMap) responde por pedaço de palavra; CEP vai pelo ViaCEP; o Nominatim entra se o Photon falhar.
 */
export type Endereco = { label: string; sub: string; full: string; lat: number; lng: number };
type Ponto = { lat: number; lng: number };
const PHOTON = process.env.PHOTON_URL || "https://photon.komoot.io";
const NOMINATIM = process.env.GEOCODER_URL || "https://nominatim.openstreetmap.org";
const VIACEP = process.env.VIACEP_URL || "https://viacep.com.br";
const AGENT = { "user-agent": "elo-crianca/1.0" };
const SALVADOR: Ponto = { lat: -12.9714, lng: -38.5014 };

/** Até aqui conta como "por perto", em metros. */
const PERTO = 60_000;
const DIA = 24 * 60 * 60 * 1000;
const guardados = new Map<string, { at: number; value: Endereco[] }>();
const UF: Record<string, string> = { "Acre": "AC", "Alagoas": "AL", "Amapá": "AP", "Amazonas": "AM", "Bahia": "BA", "Ceará": "CE", "Distrito Federal": "DF", "Espírito Santo": "ES", "Goiás": "GO", "Maranhão": "MA", "Mato Grosso": "MT", "Mato Grosso do Sul": "MS", "Minas Gerais": "MG", "Pará": "PA", "Paraíba": "PB", "Paraná": "PR", "Pernambuco": "PE", "Piauí": "PI", "Rio de Janeiro": "RJ", "Rio Grande do Norte": "RN", "Rio Grande do Sul": "RS", "Rondônia": "RO", "Roraima": "RR", "Santa Catarina": "SC", "São Paulo": "SP", "Sergipe": "SE", "Tocantins": "TO" };

async function json<T>(url: string, ms = 3500): Promise<T> {
  const r = await fetch(url, { signal: AbortSignal.timeout(ms), headers: AGENT });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return (await r.json()) as T;
}
const metros = (a: Ponto, b: Ponto) => Math.hypot((b.lng - a.lng) * Math.cos((a.lat * Math.PI) / 180), b.lat - a.lat) * 111_320;
const juntar = (...parts: (string | undefined | null | false)[]) => [...new Set(parts.filter(Boolean) as string[])].join(", ");
/** Número da casa que a pessoa digitou: "Rua Ceará, 120". CEP não conta. */
const numeroDigitado = (q: string) => q.replace(/\d{5}-?\d{3}/, "").match(/(?:^|[\s,])(\d{1,5})(?=$|[\s,-])/)?.[1];

type Props = { osm_key?: string; name?: string; street?: string; housenumber?: string; district?: string; locality?: string; city?: string; county?: string; state?: string; postcode?: string; countrycode?: string; type?: string };
type Feature = { properties: Props; geometry: { coordinates: [number, number] } };

function daFeature({ properties: p, geometry }: Feature, numero?: string): Endereco | null {
  const [lng, lat] = geometry.coordinates;
  const rua = p.street ?? (p.type === "street" || p.osm_key === "highway" ? p.name : undefined);
  const lugar = p.name && p.name !== rua ? p.name : undefined;
  const linha = rua ? juntar(rua, p.housenumber ?? (lugar ? undefined : numero)) : undefined;
  const label = lugar ?? linha;
  if (!label || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const cidade = p.city ?? p.county ?? (p.type === "city" ? p.name : undefined), uf = p.state ? UF[p.state] ?? p.state : undefined;
  const sub = juntar(lugar && linha, p.district ?? p.locality, cidade && uf ? `${cidade} - ${uf}` : cidade ?? uf);
  return { label, sub, full: juntar(label, sub), lat, lng };
}
const unicos = (list: (Endereco | null)[]) => { const seen = new Set<string>(); return list.filter((x): x is Endereco => { if (!x) return false; const k = `${x.label}|${x.sub}`.toLowerCase(); return !seen.has(k) && !!seen.add(k); }); };

async function photon(q: string, perto: Ponto, numero?: string) {
  const r = await json<{ features?: Feature[] }>(`${PHOTON}/api/?limit=12&lat=${perto.lat}&lon=${perto.lng}&q=${encodeURIComponent(q)}`);
  return unicos((r.features ?? []).filter((f) => (f.properties.countrycode ?? "BR") === "BR").map((f) => daFeature(f, numero)));
}
async function nominatim(q: string, perto: Ponto) {
  const box = `${perto.lng - 0.6},${perto.lat + 0.6},${perto.lng + 0.6},${perto.lat - 0.6}`;
  const rows = await json<{ display_name: string; lat: string; lon: string }[]>(`${NOMINATIM}/search?format=jsonv2&countrycodes=br&limit=6&accept-language=pt-BR&viewbox=${box}&q=${encodeURIComponent(q)}`, 5000);
  return unicos(rows.map((r) => { const parts = r.display_name.split(", ").filter((x) => !/^(Região |Brasil$|\d{5}-?\d{3}$)/.test(x)); const n = /^\d+\w?$/.test(parts[0]) ? 2 : 1; const label = n === 2 ? `${parts[1]}, ${parts[0]}` : parts[0], sub = parts.slice(n, n + 3).join(", "); return { label, sub, full: `${label}, ${sub}`, lat: Number(r.lat), lng: Number(r.lon) }; }));
}
async function porCep(cep: string, q: string, perto: Ponto) {
  const c = await json<{ erro?: unknown; logradouro?: string; bairro?: string; localidade?: string; uf?: string }>(`${VIACEP}/ws/${cep}/json/`);
  if (c.erro || !c.localidade) return [];
  const numero = numeroDigitado(q), base = juntar(c.logradouro, c.bairro, c.localidade);
  // Rua que o mapa não conhece: cai para o bairro e depois para a cidade. A pessoa confere o ponto no mapa.
  let first: Endereco | undefined;
  for (const onde of [base, c.logradouro && juntar(c.logradouro, c.localidade), c.bairro && juntar(c.bairro, c.localidade), juntar(c.localidade, c.uf)]) { if (onde && !first) first = (await buscar(onde, perto, numero).catch(() => []))[0]; }
  if (!first) return [];
  const label = juntar(c.logradouro || c.bairro || c.localidade, c.logradouro && numero), sub = juntar(c.logradouro && c.bairro, `${c.localidade} - ${c.uf}`, `CEP ${cep.slice(0, 5)}-${cep.slice(5)}`);
  return [{ label, sub, full: juntar(label, sub), lat: first.lat, lng: first.lng }];
}
async function buscar(q: string, perto: Ponto, numero?: string): Promise<Endereco[]> {
  let falhou: unknown;
  try {
    // Com o número, a busca exata cai em outra cidade ou não acha: procura também só a rua e devolve com o número digitado.
    const semNumero = numero ? q.replace(new RegExp(`[,\\s]+${numero}(?=$|[\\s,-])`), "") : "";
    const [exato, rua] = await Promise.all([photon(q, perto, numero), semNumero && semNumero !== q ? photon(semNumero, perto, numero).catch(() => []) : []]);
    const r = unicos([...exato.filter((x) => metros(perto, x) < PERTO), ...rua, ...exato]); if (r.length) return r;
  } catch (e) { falhou = e; }
  try { return await nominatim(q, perto); } catch (e) { if (falhou) throw e; return []; }
}

export async function buscarEndereco(q: string, perto: Ponto = SALVADOR): Promise<Endereco[]> {
  const key = `${q.toLowerCase().replace(/\s+/g, " ")}|${perto.lat.toFixed(1)},${perto.lng.toFixed(1)}`, had = guardados.get(key);
  if (had && Date.now() - had.at < DIA) return had.value;
  const cep = q.match(/\b(\d{5})-?(\d{3})\b/);
  let list: Endereco[] = [];
  if (cep) list = await porCep(cep[1] + cep[2], q, perto).catch(() => []);
  if (!list.length) list = await buscar(q, perto, numeroDigitado(q));
  // O que está por perto sobe; empate mantém a ordem de quem respondeu.
  const value = list.map((x, i) => ({ x, n: i + (metros(perto, x) < PERTO ? 0 : 20) })).sort((a, b) => a.n - b.n).slice(0, 7).map((o) => o.x);
  if (value.length) { if (guardados.size > 800) guardados.delete(guardados.keys().next().value!); guardados.set(key, { at: Date.now(), value }); }
  return value;
}
export async function enderecoDoPonto(lat: number, lng: number): Promise<Endereco> {
  try { const r = await json<{ features?: Feature[] }>(`${PHOTON}/reverse?lat=${lat}&lon=${lng}`); const x = r.features?.[0] && daFeature(r.features[0]); if (x) return { ...x, lat, lng }; } catch { /* tenta o outro */ }
  try { const r = await json<{ address?: Record<string, string> }>(`${NOMINATIM}/reverse?format=jsonv2&accept-language=pt-BR&lat=${lat}&lon=${lng}`, 5000); const a = r.address ?? {}, label = juntar(a.road, a.house_number), sub = juntar(a.suburb, a.city ?? a.town); if (label) return { label, sub, full: juntar(label, sub), lat, lng }; } catch { /* sem nome */ }
  return { label: "Minha localização", sub: "", full: "Minha localização", lat, lng };
}
