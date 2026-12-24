import { readFileSync } from "node:fs";
import path from "node:path";

/**
 * Semáforos, radares, lombadas e postos do Brasil, tirados do OpenStreetMap (licença ODbL; o crédito aparece no mapa) e guardados
 * em data/pontos.bin: 4 totais e, de cada tipo, latitude e longitude vezes 100 mil, em ordem de latitude.
 */
const TIPOS = ["semaforo", "radar", "lombada", "posto"] as const;
let dados: Int32Array[] | null = null;
function carrega(): Int32Array[] {
  if (dados) return dados;
  const arq = ["data/pontos.bin", "artifacts/api-server/data/pontos.bin"].map((p) => path.resolve(process.cwd(), p)).concat(path.resolve(path.dirname(process.argv[1] ?? ""), "../data/pontos.bin"));
  for (const a of arq) try {
    const b = readFileSync(a), v = new Int32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); let de = 4;
    return (dados = TIPOS.map((_, i) => { const t = v.subarray(de, de + v[i] * 2); de += v[i] * 2; return t; }));
  } catch { /* tenta o próximo lugar */ }
  return (dados = TIPOS.map(() => new Int32Array(0)));
}
/** O que existe em um quadrado de 0,1 grau (uns 11 km), pelo canto de baixo à esquerda em décimos de grau. */
export function pontosDoQuadro(y: number, x: number): Record<string, [number, number][]> {
  const s = y * 1e4, n = s + 1e4, w = x * 1e4, e = w + 1e4;
  return Object.fromEntries(TIPOS.map((t, i) => {
    const v = carrega()[i], out: [number, number][] = []; let a = 0, z = v.length / 2;
    while (a < z) { const m = (a + z) >> 1; if (v[m * 2] < s) a = m + 1; else z = m; }
    for (let k = a; k < v.length / 2 && v[k * 2] < n; k++) if (v[k * 2 + 1] >= w && v[k * 2 + 1] < e) out.push([v[k * 2 + 1] / 1e5, v[k * 2] / 1e5]);
    return [t, out];
  }));
}
