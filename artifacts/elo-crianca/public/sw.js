/* ELO Criança — service worker mínimo e seguro.
 * - Navegação: rede primeiro; sem rede, abre o app salvo ("/").
 * - /assets/* (arquivos com hash): cache primeiro.
 * - /api/*, /vendas e qualquer outra coisa: direto na rede, nunca em cache.
 * Para forçar a troca do cache em todos os aparelhos, aumente a versão abaixo.
 */
importScripts('/cartao.js');

const VERSION = 'v6';
// Arquivos antigos saem sozinhos: sem isso o aparelho guardaria todas as versões já publicadas.
const MAX_ASSETS = 90;
async function enxuga(cache) { const nomes = await cache.keys(); for (const velho of nomes.slice(0, Math.max(0, nomes.length - MAX_ASSETS))) await cache.delete(velho); }
const SHELL_CACHE = `elo-shell-${VERSION}`;
const ASSET_CACHE = `elo-assets-${VERSION}`;
const SHELL_URL = '/';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then((cache) => cache.add(new Request(SHELL_URL, { cache: 'reload' })))
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((key) => key.startsWith('elo-') && key !== SHELL_CACHE && key !== ASSET_CACHE)
          .map((key) => caches.delete(key)),
      ))
      .then(() => self.clients.claim()),
  );
});

function isHtml(response) {
  return response.ok && (response.headers.get('content-type') || '').includes('text/html');
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname === '/api') return;
  if (url.pathname.startsWith('/vendas') || url.pathname.startsWith('/edu/') || url.pathname.startsWith('/.well-known/')) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          // A página do convite sai do servidor com o nome do motorista no título: não serve de base para o app inteiro.
          if (isHtml(response) && !url.pathname.startsWith('/convite/')) {
            const copy = response.clone();
            caches.open(SHELL_CACHE).then((cache) => cache.put(SHELL_URL, copy)).catch(() => undefined);
          }
          return response;
        })
        .catch(() => caches.match(SHELL_URL, { cacheName: SHELL_CACHE })
          .then((cached) => cached || new Response(
            '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ELO Criança</title><body style="font-family:system-ui;padding:32px;color:#15354C;background:#F3F8FC"><h1>Sem conexão</h1><p>Verifique a internet e tente de novo.</p></body>',
            { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
          ))),
    );
    return;
  }

  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.open(ASSET_CACHE).then((cache) => cache.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response.ok && !isHtml(response)) cache.put(request, response.clone()).then(() => enxuga(cache)).catch(() => undefined);
          return response;
        });
      })),
    );
  }
});

/* A foto exige a sessão da família, então vai junto como dado. Demorou ou falhou: usa o ícone do ELO. */
function foto(url) {
  if (!url || !String(url).startsWith('/')) return Promise.resolve('');
  const pega = fetch(url, { credentials: 'include' }).then((r) => (r.ok && r.headers.get('content-type').startsWith('image/') ? r.blob() : null)).then((b) => (b && b.size < 1500000 ? new Promise((ok) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = () => ok(''); f.readAsDataURL(b); }) : '')).catch(() => '');
  return Promise.race([pega, new Promise((ok) => setTimeout(() => ok(''), 2500))]);
}

/* Avisos no celular (Web Push): o servidor manda { title, body, url, tag, viagem, foto }. */
self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data && event.data.text() }; }
  const title = data.title || 'ELO Criança';
  // App aberto na tela: ele busca o aviso na hora e toca o som próprio do ELO.
  const tell = self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => list.forEach((c) => c.postMessage({ type: 'elo-aviso', tag: data.tag })));
  // Aviso da viagem: foto da criança e botão para o mapa.
  // Cartão da viagem (Android): a barra grande que anda. É trocado no lugar, sem som, enquanto a van se move.
  const vivo = data.vivo, silencio = Boolean(data.silencio);
  const barra = vivo && self.eloCartao ? self.eloCartao.imagemDoAviso(vivo) : Promise.resolve('');
  event.waitUntil(Promise.all([silencio ? null : tell, Promise.all([foto(data.foto), barra]).then(([icon, image]) => self.registration.showNotification(title, {
    body: data.body || '',
    ...(image && { image }),
    ...(silencio && { silent: true }),
    icon: icon || '/icon-192.png',
    badge: '/avisos/selo.png',
    actions: data.viagem ? [{ action: 'mapa', title: 'Ver no mapa' }] : undefined,
    tag: data.tag || undefined,
    renotify: Boolean(data.tag) && !silencio,
    // Chamada de vídeo: fica na tela até a pessoa tocar e vibra como ligação.
    // O cartão da viagem fica na tela enquanto a van anda.
    requireInteraction: String(data.url || '').startsWith('/chamada/') || Boolean(vivo && !vivo.fim),
    vibrate: String(data.url || '').startsWith('/chamada/') ? [600, 250, 600, 250, 600, 250, 600] : undefined,
    data: { url: data.url || '/notificacoes', vivo: vivo && !vivo.fim ? vivo.id : '' },
  }))]));
});

/* Arrastou o cartão da viagem para fora: ele não volta até a próxima. */
self.addEventListener('notificationclose', (event) => {
  const id = event.notification.data && event.notification.data.vivo; if (!id) return;
  event.waitUntil(self.registration.pushManager.getSubscription().then((sub) => sub && fetch('/api/cartao/fechou', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ endpoint: sub.endpoint, id }) })).catch(() => undefined));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin).href;
  const alvo = new URL(target);
  // Recarregar a página pararia o GPS do motorista. O endereço que o navegador informa aqui é o da abertura, então quem compara é o próprio app: ele troca de tela por dentro. O de outro público fica como está.
  const publico = (path) => { const p = path.split('/')[1]; return p === 'p' ? 'motorista' : ['motorista', 'painel', 'ponto', 'admin', 'vendas', 'blog'].includes(p) ? p : 'pais'; };
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    const mesmos = list.filter((c) => c.url.startsWith(self.location.origin) && 'focus' in c && publico(new URL(c.url).pathname) === publico(alvo.pathname));
    const client = mesmos.find((c) => c.visibilityState === 'visible') || mesmos[0];
    if (!client) return self.clients.openWindow(target);
    const foco = client.focus().catch(() => undefined);
    const trocou = new Promise((ok) => { const c = new MessageChannel(); c.port1.onmessage = () => ok(true); client.postMessage({ type: 'elo-abre', url: alvo.pathname + alvo.search }, [c.port2]); setTimeout(() => ok(false), 1200); });
    return Promise.all([foco, trocou]).then(([, sim]) => (sim ? undefined : client.navigate(target).catch(() => undefined)));
  }));
});
