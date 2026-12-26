/** Notificações neste celular: um só ligar e desligar. Desligadas, também não aparece faixa nem toca som com o app aberto. */
import { iphonePermitiu, noIphone, pedePermissao } from '@/app-loja';

export type EstadoAvisos = 'on' | 'off' | 'blocked' | 'unsupported' | 'ios-install';
const KEY = 'elo.avisos';
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
const temPush = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const guardar = (on: boolean) => { try { if (on) localStorage.removeItem(KEY); else localStorage.setItem(KEY, '0'); } catch { /* modo privado */ } };
export const avisosCalados = () => { try { return localStorage.getItem(KEY) === '0'; } catch { return false; } };

function b64ToBytes(value: string) {
  const pad = '='.repeat((4 - (value.length % 4)) % 4);
  return Uint8Array.from(atob((value + pad).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
}
async function call<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const r = await fetch(`/api${path}`, { method, credentials: 'include', headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined });
  if (!r.ok) throw new Error('Não deu para mudar agora. Tente de novo.');
  return (r.status === 204 ? undefined : await r.json().catch(() => undefined)) as T;
}

export async function estadoAvisos(): Promise<EstadoAvisos> {
  if (noIphone()) return iphonePermitiu() === false ? 'blocked' : iphonePermitiu() && !avisosCalados() && (await call<{ prefs: { push: boolean } }>('/auth/notify-prefs')).prefs.push !== false ? 'on' : 'off';
  if (!temPush()) return isIos() && !isStandalone() ? 'ios-install' : 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  if (avisosCalados()) return 'off';
  const reg = await navigator.serviceWorker.getRegistration();
  if (!(await reg?.pushManager.getSubscription())) return 'off';
  const { prefs } = await call<{ prefs: { push: boolean } }>('/auth/notify-prefs');
  return prefs.push === false ? 'off' : 'on';
}
/** Pede a permissão e inscreve o aparelho. Chamar direto no toque da pessoa: o iPhone recusa fora dele. */
export async function ligarAvisos(): Promise<EstadoAvisos> {
  if (noIphone()) { if (!(await pedePermissao())) return 'blocked'; await call('/auth/notify-prefs', 'PUT', { push: true }); guardar(true); return 'on'; }
  if (!temPush()) return estadoAvisos();
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return permission === 'denied' ? 'blocked' : 'off';
  const { pushKey } = await call<{ pushKey: string | null }>('/auth/notify-prefs');
  if (!pushKey) throw new Error('Não deu para ligar agora. Tente de novo.');
  const reg = (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register('/sw.js'));
  await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(pushKey) }));
  await call('/push/subscribe', 'POST', sub.toJSON());
  await call('/auth/notify-prefs', 'PUT', { push: true });
  guardar(true); return 'on';
}
export async function desligarAvisos(): Promise<EstadoAvisos> {
  if (noIphone()) { await call('/auth/notify-prefs', 'PUT', { push: false }); guardar(false); return 'off'; }
  const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
  if (sub) { await call('/push/unsubscribe', 'POST', { endpoint: sub.endpoint }); await sub.unsubscribe(); }
  guardar(false); return 'off';
}
/** Saiu da conta: este celular para de receber os avisos dela. Quem entrar depois volta a receber os da própria conta. */
export async function soltaAvisos() {
  if (noIphone() || !temPush()) return;
  const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
  if (sub) await call('/push/unsubscribe', 'POST', { endpoint: sub.endpoint });
}
export async function religaAvisos() {
  if (noIphone() || !temPush() || Notification.permission !== 'granted' || avisosCalados()) return;
  const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
  if (sub) await call('/push/subscribe', 'POST', sub.toJSON());
}

/** Celular do motorista: hora de sair e localização parada. Chamar no toque de iniciar, junto com o pedido da localização. */
export async function avisosDoMotorista(code: string, chave: string | null) {
  if (!temPush() || Notification.permission === 'denied') return;
  if (Notification.permission !== 'granted' && (await Notification.requestPermission()) !== 'granted') return;
  const h = { 'Content-Type': 'application/json', ...(chave ? { 'x-driver-key': chave } : {}) }, url = `/api/driver/${code}/avisos`;
  const { pushKey } = await (await fetch(url, { headers: h })).json() as { pushKey: string | null };
  if (!pushKey) return;
  const reg = (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register('/sw.js'));
  await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(pushKey) }));
  await fetch(url, { method: 'POST', headers: h, body: JSON.stringify(sub.toJSON()) });
}
export async function semAvisosDoMotorista(code: string, chave: string | null) {
  if (!temPush()) return;
  const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
  if (sub) await fetch(`/api/driver/${code}/avisos`, { method: 'DELETE', headers: { 'Content-Type': 'application/json', ...(chave ? { 'x-driver-key': chave } : {}) }, body: JSON.stringify({ endpoint: sub.endpoint }) });
}
