/* ELO Criança — service worker mínimo e seguro.
 * - Navegação: rede primeiro; sem rede, abre o app salvo ("/").
 * - /assets/* (arquivos com hash): cache primeiro.
 * - /api/*, /vendas e qualquer outra coisa: direto na rede, nunca em cache.
 * Para forçar a troca do cache em todos os aparelhos, aumente a versão abaixo.
 */
const VERSION = 'v1';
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
