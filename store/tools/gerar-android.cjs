// Símbolo do ELO para os 3 apps Android: frente do ícone, tela de abertura e ícone do aviso.
// Uso (na raiz do repositório, com Playwright instalado): node store/tools/gerar-android.cjs "$PWD"
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const ROOT = process.argv[2], RES = path.join(ROOT, 'store/android/app/src');
const d = fs.readFileSync(path.join(ROOT, 'artifacts/elo-crianca/public/brand/elo-simbolo.svg'), 'utf8').match(/ d="([^"]+)"/)[1];
const COR = { pais: '#fff', motorista: '#04C6BF', escola: '#fff' };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ deviceScaleFactor: 1 });
  const faz = async (arq, lado, parte, cor) => { const k = (lado * parte) / 305.9; fs.mkdirSync(path.dirname(arq), { recursive: true }); await p.setViewportSize({ width: lado, height: lado });
    await p.setContent(`<body style="margin:0"><svg width="${lado}" height="${lado}"><path fill="${cor}" fill-rule="evenodd" transform="translate(${(lado - 305.9 * k) / 2} ${(lado - 140.9 * k) / 2}) scale(${k})" d="${d}"/></svg></body>`); await p.screenshot({ path: arq, omitBackground: true }); };
  // Ícone adaptável: 108 dp, e só os 66 dp do meio aparecem sempre.
  for (const [app, cor] of Object.entries(COR)) { await faz(path.join(RES, app, 'res/drawable-nodpi/icone_frente.png'), 432, 0.5, cor); await faz(path.join(RES, app, 'res/drawable-nodpi/abertura.png'), 480, 0.62, cor); }
  await faz(path.join(RES, 'main/res/drawable-nodpi/aviso.png'), 96, 0.96, '#fff');
  // Android 7 não tem ícone adaptável: usa o quadrado pronto do site.
  for (const app of Object.keys(COR)) { const de = path.join(ROOT, 'artifacts/elo-crianca/public', app === 'pais' ? '' : `apps/${app}`, 'icon-192.png'), para = path.join(RES, app, 'res/mipmap-xxxhdpi/icone.png'); fs.mkdirSync(path.dirname(para), { recursive: true }); fs.copyFileSync(de, para); }
  await b.close();
})();
