import { createRoot } from 'react-dom/client';

import App from './App';
import { ErrorBoundary } from '@/components/error-boundary';

import './index.css';
import './tema.css';
import { comecaApp } from './app-loja';
import { contaInstalacao } from './origem';
import { prepararSom } from './som';

// Saiu versão nova com o app aberto: a parte que faltava carregar mudou de nome. Abre a versão nova, uma vez, no mesmo lugar.
window.addEventListener('vite:preloadError', e => {
  const k = 'elo.recarregou', antes = Number(sessionStorage.getItem(k)) || 0;
  if (!navigator.onLine || Date.now() - antes < 20_000) return;
  e.preventDefault(); sessionStorage.setItem(k, String(Date.now())); window.location.reload();
});

comecaApp();
prepararSom();
// Foto que não carregou some, em vez do ícone de imagem quebrada. Carregou depois, volta.
for (const [tipo, sumir] of [['error', true], ['load', false]] as const) window.addEventListener(tipo, e => { if (e.target instanceof HTMLImageElement) e.target.classList.toggle('sem-foto', sumir); }, true);
contaInstalacao();

// iPhone ignora user-scalable=no: bloqueia o pinça-zoom e o toque duplo na página.
// O mapa (MapLibre) continua com o próprio zoom.
const inMap = (t: EventTarget | null) => t instanceof Element && !!t.closest('.maplibregl-map');
const noZoom = (e: Event) => { if (!inMap(e.target)) e.preventDefault(); };
for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(ev, noZoom, { passive: false });
document.addEventListener('touchmove', (e) => { if (e.touches.length > 1 && !inMap(e.target)) e.preventDefault(); }, { passive: false });
let lastTouch = 0;
document.addEventListener('touchend', (e) => {
  const now = Date.now();
  if (now - lastTouch < 300 && !inMap(e.target) && !(e.target instanceof Element && e.target.closest('input,textarea,select,button,a,[role="button"]'))) e.preventDefault();
  lastTouch = now;
}, { passive: false });

createRoot(document.getElementById('root')!, {
  // Keeps caught errors off reportError(), which would raise the dev overlay.
  onCaughtError: (error, errorInfo) => {
    console.error(error, errorInfo.componentStack);
  },
}).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
);
