// Gera os ícones dos 4 apps do ELO (Pais, Motorista, Escola e Educação): o mesmo símbolo, uma cor em cada um.
// Uso (na raiz do repositório, com Playwright instalado): node store/tools/gerar-icones.cjs "$PWD"
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const ROOT = process.argv[2], PUB = path.join(ROOT, 'artifacts/elo-crianca/public'), STORE = path.join(ROOT, 'store');
const simbolo = fs.readFileSync(path.join(PUB, 'brand/elo-simbolo.svg'), 'utf8').match(/ d="([^"]+)"/)[1];
// O de Pais já existe na raiz e não muda (public/icon-*.png, store/android/play-icon-512.png, store/ios/app-icon-1024.png).
// Fundo (degradê) e cor do símbolo.
const APPS = { motorista: ['#1B1D1E', '#050505', '#04C6BF'], escola: ['#FF5C87', '#DB1F56', '#fff'], educacao: ['#FFC81F', '#F9A800', '#fff'] };
const icone = ([a, b, cor], lado, raio, parte) => { const w = lado * parte, k = w / 305.9; return `<svg xmlns="http://www.w3.org/2000/svg" width="${lado}" height="${lado}" viewBox="0 0 ${lado} ${lado}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="${lado}" height="${lado}" rx="${Math.round(lado * raio)}" fill="url(#g)"/><path transform="translate(${((lado - w) / 2).toFixed(2)} ${((lado - 140.9 * k) / 2).toFixed(2)}) scale(${k.toFixed(5)})" fill="${cor}" fill-rule="evenodd" d="${simbolo}"/></svg>`; };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ deviceScaleFactor: 1 });
  for (const [app, cores] of Object.entries(APPS)) {
    const dir = path.join(PUB, 'apps', app); fs.mkdirSync(dir, { recursive: true });
    for (const [arq, lado, raio, parte] of [
      [path.join(dir, 'icon-192.png'), 192, .2246, .74], [path.join(dir, 'icon-512.png'), 512, .2246, .74],
      [path.join(dir, 'icon-maskable-512.png'), 512, 0, .58], [path.join(dir, 'apple-touch-icon.png'), 180, 0, .74],
      [path.join(STORE, 'android', app, 'play-icon-512.png'), 512, 0, .74], [path.join(STORE, 'ios', app, 'app-icon-1024.png'), 1024, 0, .74],
    ]) {
      fs.mkdirSync(path.dirname(arq), { recursive: true }); await p.setViewportSize({ width: lado, height: lado });
      await p.setContent(`<body style="margin:0;background:transparent">${icone(cores, lado, raio, parte)}</body>`);
      await p.screenshot({ path: arq, omitBackground: raio > 0 });
    }
    fs.writeFileSync(path.join(dir, 'icon.svg'), icone(cores, 512, .2246, .74) + '\n');
  }
  await b.close();
})();
