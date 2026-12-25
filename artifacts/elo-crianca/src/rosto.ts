/**
 * Leitura do rosto no próprio aparelho (face-api, licença MIT, servido pelo ELO em /rosto). A imagem da câmera não vai para
 * nenhum serviço de fora. O pacote só é baixado quando a pessoa abre a verificação.
 */
type Ponto = { x: number; y: number };
type Achado = { detection: { box: { x: number; y: number; width: number; height: number }; imageDims?: unknown }; landmarks: { positions: Ponto[] }; descriptor?: Float32Array };
type Rede = { loadFromUri: (u: string) => Promise<void>; isLoaded: boolean };
type FaceApi = {
  nets: Record<'tinyFaceDetector' | 'faceLandmark68TinyNet' | 'faceLandmark68Net' | 'faceRecognitionNet' | 'ssdMobilenetv1', Rede>;
  TinyFaceDetectorOptions: new (o: { inputSize: number; scoreThreshold: number }) => object; SsdMobilenetv1Options: new (o: { minConfidence: number }) => object;
  detectSingleFace: (el: HTMLVideoElement | HTMLCanvasElement | HTMLImageElement, o: object) => Promise<unknown> & { withFaceLandmarks: (tiny?: boolean) => Promise<Achado | undefined> & { withFaceDescriptor: () => Promise<Achado | undefined> } };
  euclideanDistance: (a: Float32Array, b: Float32Array) => number;
};
const PASTA = `${import.meta.env.BASE_URL}rosto`;
let pacote: Promise<FaceApi> | null = null;
const traz = () => (pacote ??= import(/* @vite-ignore */ `${PASTA}/face-api.esm.js`).catch(e => { pacote = null; throw e; }) as Promise<FaceApi>);
const abre = async (f: FaceApi, ...redes: (keyof FaceApi['nets'])[]) => { await Promise.all(redes.map(r => f.nets[r].isLoaded || f.nets[r].loadFromUri(PASTA))); return f; };

export type Passo = 'frente' | 'esquerda' | 'direita' | 'perto';
/** Tamanho do rosto na imagem, onde ele está e para que lado olha (0,5 = de frente; maior = virado para a esquerda da pessoa). */
export type Leitura = { tamanho: number; x: number; y: number; giro: number };

export async function leitorDeRosto() {
  const f = await abre(await traz(), 'tinyFaceDetector', 'faceLandmark68TinyNet'), op = new f.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: .45 });
  return async (v: HTMLVideoElement): Promise<Leitura | null> => {
    const a = await f.detectSingleFace(v, op).withFaceLandmarks(true); if (!a) return null;
    const p = a.landmarks.positions, b = a.detection.box, w = v.videoWidth, h = v.videoHeight;
    return { tamanho: b.height / Math.min(w, h), x: (b.x + b.width / 2) / w, y: (b.y + b.height / 2) / h, giro: (p[30].x - p[0].x) / Math.max(1, p[16].x - p[0].x) };
  };
}

/** O que falta para o movimento valer. Vazio: está certo, é só segurar. */
export function falta(passo: Passo, l: Leitura | null, base: number): string {
  if (!l) return 'Coloque o rosto dentro do círculo';
  if (Math.abs(l.x - .5) > .2 || Math.abs(l.y - .5) > .24) return 'Centralize o rosto';
  if (passo === 'perto') return l.tamanho < Math.min(.86, base * 1.28) ? 'Chegue mais perto' : '';
  if (l.tamanho < .26) return 'Chegue mais perto';
  if (l.tamanho > .74) return 'Afaste um pouco';
  if (passo === 'frente') return Math.abs(l.giro - .5) > .1 ? 'Olhe para a frente' : '';
  return passo === 'esquerda' ? (l.giro > .66 ? '' : 'Vire mais') : l.giro < .34 ? '' : 'Vire mais';
}

export type Comparacao = { nivel: 'igual' | 'duvida' | 'diferente' | 'sem'; texto: string };
/** Compara o rosto do documento com o da câmera, no navegador do administrador. É uma ajuda: quem decide é a pessoa. */
export async function comparaRostos(doc: HTMLImageElement, ao: HTMLImageElement): Promise<Comparacao> {
  const f = await abre(await traz(), 'ssdMobilenetv1', 'faceLandmark68Net', 'faceRecognitionNet');
  const le = (i: HTMLImageElement) => f.detectSingleFace(i, new f.SsdMobilenetv1Options({ minConfidence: .3 })).withFaceLandmarks().withFaceDescriptor();
  const a = await le(doc), b = await le(ao);
  if (!a?.descriptor || !b?.descriptor) return { nivel: 'sem', texto: !a ? 'O programa não achou o rosto no documento. Compare você.' : 'O programa não achou o rosto na câmera. Compare você.' };
  const d = f.euclideanDistance(a.descriptor, b.descriptor);
  return d < .5 ? { nivel: 'igual', texto: 'O programa achou os rostos parecidos.' } : d < .6 ? { nivel: 'duvida', texto: 'O programa ficou em dúvida. Olhe com calma.' } : { nivel: 'diferente', texto: 'O programa achou os rostos diferentes.' };
}
