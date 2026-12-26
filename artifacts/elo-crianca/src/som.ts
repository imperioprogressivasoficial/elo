/** Sons do ELO, feitos só para o app (scripts/som/gera.py). Tocam com o app aberto; fechado, o aviso usa o som do aparelho. */
const FILES = import.meta.glob('./assets/som/*.mp3', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
export type Som = 'abertura' | 'van_saiu' | 'chegando' | 'embarcou' | 'desembarcou' | 'nao_embarcou' | 'alerta' | 'ocorrencia' | 'encontrada' | 'chamada' | 'aviso' | 'pagamento' | 'leitura_ok' | 'leitura_erro' | 'proxima_parada' | 'chegou_parada' | 'portaria' | 'sucesso' | 'toque' | 'botao';
export const urlDoSom = (s: Som) => FILES[`./assets/som/${s}.mp3`];

/* ---------- volume ---------- */
/** Volume de cada som, de 0 a 1. Discreto por padrão; mais presente só onde precisa ser ouvido: criança na van e leitura com o motor ligado. */
const VOLUME: Partial<Record<Som, number>> = { alerta: .6, encontrada: .6, leitura_ok: .45, leitura_erro: .45, chamada: .42, proxima_parada: .42, chegou_parada: .42, portaria: .36, chegando: .26, abertura: .26 };
const volumeDe = (s: Som) => VOLUME[s] ?? .32;

/* ---------- motor ---------- */
let ctx: AudioContext | null = null;
const ready = new Map<Som, Promise<AudioBuffer>>();
const last = new Map<Som, number>();
function context() {
  if (ctx) return ctx;
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  ctx = new Ctx(); return ctx;
}
const load = (c: AudioContext, s: Som) => {
  let p = ready.get(s);
  if (!p) { p = fetch(urlDoSom(s)).then(r => { if (!r.ok) throw new Error('som'); return r.arrayBuffer(); }).then(b => c.decodeAudioData(b)); p.catch(() => ready.delete(s)); ready.set(s, p); }
  return p;
};
/** O navegador só libera áudio depois do primeiro toque na tela. */
export function prepararSom() {
  const open = () => { const c = context(); if (!c) return; if (c.state !== 'running') c.resume().catch(() => {}); (['toque', 'aviso', 'embarcou', 'desembarcou', 'chegando', 'van_saiu', 'leitura_ok', 'leitura_erro'] as Som[]).forEach(s => load(c, s).catch(() => {})); };
  window.addEventListener('pointerdown', open, { capture: true, once: true }); window.addEventListener('keydown', open, { capture: true, once: true });
  // No iPhone o áudio dorme quando o app sai da tela: acorda no toque seguinte.
  window.addEventListener('pointerdown', () => { if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {}); }, { capture: true, passive: true });
}
/** Toca um som. Devolve a função que para. `sempre` toca mesmo repetido ou atrasado (página de ouvir os sons e alertas de criança). */
export function tocar(s: Som, o: { laco?: boolean; sempre?: boolean; volume?: number; fim?: () => void } = {}): () => void {
  const now = Date.now(); if (!o.sempre && now - (last.get(s) ?? 0) < (s === 'toque' ? 40 : 400)) return () => {}; last.set(s, now);
  const c = context(); if (!c) return () => {};
  if (c.state !== 'running') c.resume().catch(() => {});
  let node: AudioBufferSourceNode | null = null, gain: GainNode | null = null, off = false;
  load(c, s).then(b => {
    // Demorou para carregar ou o áudio segue bloqueado: melhor não tocar atrasado.
    if (off || c.state !== 'running' || (!o.laco && !o.sempre && Date.now() - now > 2500)) return;
    node = c.createBufferSource(); gain = c.createGain(); gain.gain.value = o.volume ?? volumeDe(s); node.buffer = b; node.loop = !!o.laco; node.connect(gain).connect(c.destination); if (o.fim) node.onended = () => { if (!off) o.fim!(); }; node.start();
  }).catch(() => {});
  return () => { off = true; if (node && gain) { gain.gain.setTargetAtTime(0, c.currentTime, .04); node.stop(c.currentTime + .2); } };
}

/** Qual som combina com cada aviso que chega. A ordem importa: o mais urgente primeiro. */
const REGRAS: [RegExp, Som][] = [
  [/não desembarcou|ainda está|constam? a bordo|esquecid/i, 'alerta'],
  [/encontrou/i, 'encontrada'],
  [/não embarcou|não vai hoje|não liberou|cobrança|venceu|vence/i, 'nao_embarcou'],
  [/está chegando|próxima parada|chegou na escola|chegou para buscar/i, 'chegando'],
  [/ainda não saiu/i, 'aviso'],
  [/^(A van|O carro|O ônibus) de .+ saiu/i, 'van_saiu'],
  [/desembarcou|saiu da escola/i, 'desembarcou'],
  [/embarcou/i, 'embarcou'],
  [/plano renovado|pagamento|em dia/i, 'pagamento'],
];
export function somDoAviso(n: { title: string; type?: string }): Som | null {
  if (n.type === 'onboard') return 'alerta';
  if (/^chamada de vídeo/i.test(n.title)) return null; // a chamada toca sozinha
  for (const [re, s] of REGRAS) if (re.test(n.title)) return s;
  return n.type === 'vanlog' || n.type === 'vanalert' ? 'ocorrencia' : 'aviso';
}
const PESO: Som[] = ['alerta', 'encontrada', 'nao_embarcou', 'chegando', 'embarcou', 'desembarcou', 'van_saiu', 'ocorrencia', 'pagamento', 'aviso'];
/** Criança que ficou na van ou foi encontrada: avisa sempre, mesmo com as notificações desligadas. */
export const urgente = (n: { title: string; type?: string }) => n.type === 'onboard' || n.type === 'found' || ['alerta', 'encontrada'].includes(somDoAviso(n) ?? '');
/** Chegaram vários avisos juntos: toca só o mais importante. */
export function tocarAvisos(list: { title: string; type?: string }[]) {
  const s = list.map(somDoAviso).filter((x): x is Som => !!x).sort((a, b) => PESO.indexOf(a) - PESO.indexOf(b))[0];
  if (s) tocar(s, { sempre: s === 'alerta' });
}

/* ---------- lista para ouvir ---------- */
export const GRUPOS: { titulo: string; itens: [Som, string, string][] }[] = [
  { titulo: 'Para os pais', itens: [
    ['abertura', 'Abertura do ELO', 'Quando a pessoa entra no app'],
    ['van_saiu', 'A van saiu', 'Doze estalos, o sino e a frase do ELO'],
    ['chegando', 'A van está chegando', 'Uns minutos antes de parar na porta'],
    ['embarcou', 'Embarcou', 'O fecho da pulseira e o sino subindo'],
    ['desembarcou', 'Desembarcou', 'A mesma frase descendo: chegou bem'],
    ['nao_embarcou', 'Não embarcou', 'A van passou e a pulseira não foi lida'],
    ['alerta', 'Criança ainda na van', 'Alguém ficou a bordo no fim do trajeto'],
    ['encontrada', 'Encontraram a criança', 'Alguém leu a pulseira e mandou a localização'],
    ['ocorrencia', 'Recado do motorista', 'Atraso, objeto esquecido e outros registros'],
    ['chamada', 'Chamada de vídeo', 'Toca em sequência até atender'],
    ['pagamento', 'Pagamento confirmado', 'Plano pago ou renovado'],
    ['aviso', 'Aviso comum', 'Os demais avisos'],
  ] },
  { titulo: 'Para o motorista', itens: [
    ['leitura_ok', 'Pulseira lida', 'Curto e forte, para ouvir com o motor ligado'],
    ['leitura_erro', 'Pulseira não reconhecida', 'Grave, impossível confundir com o certo'],
    ['proxima_parada', 'Próxima parada', 'Antes da voz falar o nome da criança'],
    ['chegou_parada', 'Chegou na parada', 'A van está na porta'],
  ] },
  { titulo: 'Portaria e toques', itens: [
    ['portaria', 'Van chegando na portaria', 'Toca no celular do porteiro'],
    ['sucesso', 'Salvou', 'Depois de salvar ou enviar algo'],
    ['toque', 'Troca de aba', 'Um estalo bem baixinho'],
    ['botao', 'Botão', 'Claro e escuro, ligar e desligar'],
  ] },
];
