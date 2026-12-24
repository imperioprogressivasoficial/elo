/* ELO Criança — service worker mínimo e seguro.
 * - Navegação: rede primeiro; sem rede, abre o app salvo ("/").
 * - /assets/* (arquivos com hash): cache primeiro.
 * - /api/*, /vendas e qualquer outra coisa: direto na rede, nunca em cache.
 * Para forçar a troca do cache em todos os aparelhos, aumente a versão abaixo.
 */
const VERSION = 'v4';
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
  if (url.pathname.startsWith('/vendas') || url.pathname.startsWith('/.well-known/')) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (isHtml(response)) {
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
          if (response.ok) cache.put(request, response.clone()).catch(() => undefined);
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

/* Avisos no celular (Web Push): o servidor manda { title, body, url, tag, passo, foto }. */
self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data && event.data.text() }; }
  const title = data.title || 'ELO Criança';
  // App aberto na tela: ele busca o aviso na hora e toca o som próprio do ELO.
  const tell = self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => list.forEach((c) => c.postMessage({ type: 'elo-aviso', tag: data.tag })));
  // Aviso da viagem: foto da criança, barra com a van no ponto certo e botão para o mapa.
  event.waitUntil(Promise.all([tell, foto(data.foto).then((icon) => self.registration.showNotification(title, {
    body: data.body || '',
    icon: icon || '/icon-192.png',
    badge: '/avisos/selo.png',
    image: data.passo ? `/avisos/${data.passo}.png` : undefined,
    actions: data.passo && data.passo < 5 ? [{ action: 'mapa', title: 'Ver no mapa' }] : undefined,
    tag: data.tag || undefined,
    renotify: Boolean(data.tag),
    // Chamada de vídeo: fica na tela até a pessoa tocar e vibra como ligação.
    requireInteraction: String(data.url || '').startsWith('/chamada/'),
    vibrate: String(data.url || '').startsWith('/chamada/') ? [600, 250, 600, 250, 600, 250, 600] : undefined,
    data: { url: data.url || '/notificacoes' },
  }))]));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin).href;
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const client of list) {
      if (client.url.startsWith(self.location.origin) && 'focus' in client) {
        client.navigate(target).catch(() => undefined);
        return client.focus();
      }
    }
    return self.clients.openWindow(target);
  }));
});
