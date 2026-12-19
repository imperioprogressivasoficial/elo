// Gera os ícones do ELO (PWA, Play Store, App Store) a partir do SVG da marca.
// Uso (na raiz do repositório, com Playwright instalado): node store/tools/gerar-icones.cjs "$PWD"
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const ROOT = process.argv[2];
const PUB = path.join(ROOT, 'artifacts/elo-crianca/public');
const STORE = path.join(ROOT, 'store');

// Marca ELO: dois anéis entrelaçados ligados por uma ponte (mesma geometria do <Logo>, 54x32).
function mark(scale, cx, cy, stroke = 3.4, color = '#FFFFFF') {
  const w = 54 * scale, h = 32 * scale, x0 = cx - w / 2, y0 = cy - h / 2;
  const s = stroke * scale, r = 16 * scale - s / 2;
  return `<g fill="none" stroke="${color}" stroke-width="${s}">
    <circle cx="${x0 + 16 * scale}" cy="${y0 + 16 * scale}" r="${r}"/>
    <circle cx="${x0 + 38 * scale}" cy="${y0 + 16 * scale}" r="${r}"/>
  </g>
  <rect x="${x0 + 23 * scale}" y="${cy - s / 2}" width="${8 * scale}" height="${s}" fill="${color}"/>`;
}
const tidy = (svg) => svg.replace(/(\d+\.\d{3,})/g, (n) => String(Math.round(Number(n) * 100) / 100));
function icon(size, { rounded, markRatio }) {
  const rx = rounded ? size * 0.2237 : 0;
  const scale = (size * markRatio) / 54;
  return tidy(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#36CDB6"/>
      <stop offset="1" stop-color="#1F9C8A"/>
    </linearGradient>
    <radialGradient id="h" cx="0.3" cy="0.18" r="0.8">
      <stop offset="0" stop-color="#FFFFFF" stop-opacity="0.18"/>
      <stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="${size}" height="${size}" rx="${rx}" fill="url(#g)"/>
  <rect width="${size}" height="${size}" rx="${rx}" fill="url(#h)"/>
  ${mark(scale, size / 2, size / 2)}
</svg>`);
}
const outputs = [
  // [arquivo, tamanho, opções, transparente]
  [path.join(PUB, 'icon-192.png'), 192, { rounded: true, markRatio: 0.62 }, true],
  [path.join(PUB, 'icon-512.png'), 512, { rounded: true, markRatio: 0.62 }, true],
  [path.join(PUB, 'icon-maskable-512.png'), 512, { rounded: false, markRatio: 0.5 }, false],
  [path.join(PUB, 'apple-touch-icon.png'), 180, { rounded: false, markRatio: 0.58 }, false],
  [path.join(STORE, 'android/play-icon-512.png'), 512, { rounded: false, markRatio: 0.58 }, true], // Play pede PNG 32 bits,
  [path.join(STORE, 'ios/app-icon-1024.png'), 1024, { rounded: false, markRatio: 0.58 }, false], // App Store: sem transparência,
];
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  for (const [file, size, opts, transparent] of outputs) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<html><body style="margin:0;background:transparent">${icon(size, opts)}</body></html>`);
    await page.screenshot({ path: file, omitBackground: transparent, clip: { x: 0, y: 0, width: size, height: size } });
    console.log('ok', file);
  }
  fs.writeFileSync(path.join(PUB, 'favicon.svg'), icon(180, { rounded: true, markRatio: 0.66 }).replace(/\n\s*/g, '') + '\n');
  fs.writeFileSync(path.join(PUB, 'icon.svg'), icon(512, { rounded: false, markRatio: 0.58 }) + '\n');
  await browser.close();
})();
