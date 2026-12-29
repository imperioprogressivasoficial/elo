/** O ELO aberto pelos apps das lojas (Android e iPhone): quem desenha o cartão da viagem na tela bloqueada é o app. */
type Dados = { app: 'pais' | 'motorista' | 'escola' | 'educacao'; ios?: boolean; teste?: boolean; s: string; t?: string; inicio?: string; permitiu?: boolean };
type Ponte = { postMessage: (m: object) => void };
const KEY = 'elo.app';
const ponte = (): Ponte | undefined => (window as unknown as { webkit?: { messageHandlers?: { elo?: Ponte } } }).webkit?.messageHandlers?.elo;
let dados: Dados | null = null, avisa: (() => void)[] = [];

const vale = (d: unknown): d is Dados => { const x = d as Dados | null; return !!x && ['pais', 'motorista', 'escola', 'educacao'].includes(x.app) && /^[A-Za-z0-9_-]{32}$/.test(x.s); };
const recebe = (d: unknown) => { if (!vale(d)) return; dados = { ...dados, ...d }; try { sessionStorage.setItem(KEY, JSON.stringify(dados)); } catch { /* modo privado */ } avisa.forEach(f => f()); };

/** Antes da primeira tela: guarda o que o app entregou e limpa o endereço. Vale só nesta abertura: o site comum nunca se passa pelo app. */
export function comecaApp() {
  try { recebe(JSON.parse(sessionStorage.getItem(KEY) ?? 'null')); } catch { /* sem dados */ }
  const m = /^#elo-app=(.+)$/.exec(window.location.hash);
  if (m) { window.history.replaceState(null, '', window.location.pathname + window.location.search); try { recebe(JSON.parse(decodeURIComponent(m[1]))); } catch { /* endereço quebrado */ } }
  if (ponte()) { (window as unknown as { eloApp: (d: unknown) => void }).eloApp = recebe; ponte()!.postMessage({ tipo: 'oi' }); }
}
export const noIphone = () => !!ponte();
export const iphonePermitiu = () => dados?.permitiu;
/** O app novo mudou de endereço ou a pessoa respondeu à permissão. */
export function ouveApp(f: () => void) { avisa.push(f); return () => { avisa = avisa.filter(x => x !== f); }; }

/** Pede a permissão do iPhone e espera a resposta da pessoa. */
export function pedePermissao(): Promise<boolean> {
  return new Promise(ok => { let sai = () => {}; const t = window.setTimeout(() => { sai(); ok(!!dados?.permitiu); }, 60_000); sai = ouveApp(() => { if (dados?.permitiu === undefined) return; clearTimeout(t); sai(); ok(dados.permitiu); }); ponte()?.postMessage({ tipo: 'permissao' }); });
}
/** O último da lista não depende da loja nem da permissão de avisos: é o que liga o widget da tela inicial a esta conta. */
const enderecos = () => (dados ? ([[dados.ios ? 'ios' : 'android', dados.t], [dados.ios ? 'ios-inicio' : '', dados.inicio], ['widget', `widget:${dados.s}`]] as const).filter(([tipo, token]) => tipo && token) as [string, string][] : []);
let cadastrado = '';
/** Liga este celular à conta de quem entrou. `rota` muda quando é o motorista. */
export async function cadastraAparelho(rota = '/api/aparelho', chave: string | null = null) {
  const lista = enderecos(); if (!dados || !lista.length) return;
  const sub = await navigator.serviceWorker?.getRegistration().then(r => r?.pushManager?.getSubscription()).catch(() => null);
  const isto = `${rota}|${lista.join()}|${sub?.endpoint ?? ''}`; if (isto === cadastrado) return; cadastrado = isto;
  for (const [tipo, token] of lista) {
    const r = await fetch(rota, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', ...(chave ? { 'x-driver-key': chave } : {}) }, body: JSON.stringify({ tipo, token, app: dados.app, segredo: dados.s, teste: dados.teste === true, ...(sub && { endpoint: sub.endpoint }) }) }).catch(() => null);
    if (!r?.ok) cadastrado = '';
  }
  if (cadastrado) ponte()?.postMessage({ tipo: 'entrou' });
}
/** Saiu da conta: este celular para de receber a viagem. */
export async function esqueceAparelho() {
  cadastrado = ''; const tokens = enderecos().map(([, t]) => t); if (!tokens.length) return;
  await fetch('/api/aparelho/sair', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tokens }) }).catch(() => undefined);
  ponte()?.postMessage({ tipo: 'saiu' });
}
/** O motorista iniciou: o app segue mandando a posição com a tela apagada. No navegador, não faz nada. */
export function gpsDoApp(codigo: string, chave: string | null) {
  if (dados?.app !== 'motorista') return;
  if (ponte()) { ponte()!.postMessage({ tipo: 'trajeto', codigo, chave: chave ?? '' }); return; }
  if (/Android/i.test(navigator.userAgent)) window.location.href = `intent://trajeto?codigo=${encodeURIComponent(codigo)}&chave=${encodeURIComponent(chave ?? '')}&s=${dados.s}#Intent;scheme=elo-motorista;package=br.com.imperioprogressivas.elo.motorista;end`;
}
