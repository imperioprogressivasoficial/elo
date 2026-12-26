/* Cartão da viagem no aviso do celular (Android): a barra que anda, desenhada no próprio aparelho.
 * A foto da criança só existe aqui: ela não vai dentro do aviso nem passa por outro serviço.
 * Também roda em uma página comum, para conferir o desenho. */
self.eloCartao = (() => {
  const L = 1440, A = 720, imagens = new Map();
  const F = (peso, px) => `${peso} ${px}px Inter, Roboto, "Google Sans", system-ui, sans-serif`;
  async function imagem(url) {
    if (!url) return null; if (imagens.has(url)) return imagens.get(url);
    const p = fetch(url, { credentials: 'include' }).then((r) => (r.ok && (r.headers.get('content-type') || '').startsWith('image/') ? r.blob() : null)).then((b) => (b ? createImageBitmap(b) : null)).catch(() => null);
    const img = await Promise.race([p, new Promise((ok) => setTimeout(() => ok(null), 2500))]);
    if (img) { if (imagens.size > 12) imagens.clear(); imagens.set(url, img); } return img;
  }
  const hora = (s) => new Date(s * 1000).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Bahia' });
  function cabe(x, texto, largura) { if (x.measureText(texto).width <= largura) return texto; let t = texto; while (t.length > 3 && x.measureText(`${t}\u2026`).width > largura) t = t.slice(0, -1); return `${t.trimEnd()}\u2026`; }
  const faltam = (n) => (n > 1 ? `Faltam ${n} paradas` : n === 1 ? 'Falta 1 parada' : 'Próxima parada');
  /** Casa ou escola em traço simples, no fim da rua. */
  function destino(x, cx, cy, escola, cor, k) {
    x.save(); x.translate(cx, cy); x.scale(k, k); x.strokeStyle = cor; x.lineWidth = 6.5; x.lineJoin = x.lineCap = 'round'; x.beginPath();
    if (escola) { x.moveTo(-26, 22); x.lineTo(-26, -4); x.lineTo(0, -20); x.lineTo(26, -4); x.lineTo(26, 22); x.closePath(); x.moveTo(0, -20); x.lineTo(0, -34); x.lineTo(14, -30); x.lineTo(0, -26); x.moveTo(-7, 22); x.lineTo(-7, 6); x.lineTo(7, 6); x.lineTo(7, 22); }
    else { x.moveTo(-26, -2); x.lineTo(0, -25); x.lineTo(26, -2); x.moveTo(-19, -7); x.lineTo(-19, 22); x.lineTo(19, 22); x.lineTo(19, -7); x.moveTo(-6, 22); x.lineTo(-6, 7); x.lineTo(6, 7); x.lineTo(6, 22); }
    x.stroke(); x.restore();
  }
  /** Foto redonda com um aro fino. Sem foto, a inicial. */
  function rosto(x, img, nome, cx, cy, r, fundo, aro) {
    if (aro) { x.fillStyle = aro; x.beginPath(); x.arc(cx, cy, r + 6, 0, 7); x.fill(); } x.save(); x.beginPath(); x.arc(cx, cy, r, 0, 7); x.clip();
    if (img) { const k = Math.max((2 * r) / img.width, (2 * r) / img.height); x.drawImage(img, cx - (img.width * k) / 2, cy - (img.height * k) * 0.5, img.width * k, img.height * k); }
    else { x.fillStyle = fundo; x.fillRect(cx - r, cy - r, 2 * r, 2 * r); x.fillStyle = '#fff'; x.font = F(700, r); x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText((nome || 'E').trim()[0].toUpperCase(), cx, cy + r * 0.07); }
    x.restore();
  }
  // Uma cor por app: fundo, tinta do texto, tinta do detalhe, linha que falta e linha andada.
  const CORES = {
    pais: { a: '#1FD3CB', b: '#04B0AA', texto: '#03282B', fraco: '#06373B', falta: 'rgba(3,40,43,.22)', feito: '#03282B', miolo: '#0CBBB5', icone: '#fff' },
    motorista: { a: '#262D2F', b: '#0B0E0F', texto: '#fff', fraco: '#B4BEC0', falta: 'rgba(255,255,255,.2)', feito: '#19D3CB', miolo: '#121617', icone: '#0B0E0F' },
  };
  // Comprimento de cada veículo na rua. A foto tem 4% de folga de cada lado e o chão a 3,5% do fim, onde fica a sombra.
  const TAM = { van: 540, carro: 490, onibus: 640 };
  async function desenha(c, tela) {
    const x = tela.getContext('2d'), motorista = c.para === 'motorista', tipo = TAM[c.tipo] ? c.tipo : 'van', M = 76, cor = CORES[motorista ? 'motorista' : 'pais'];
    const [van, filho, dirige] = await Promise.all([imagem(`/avisos/${/^(van|carro|onibus)(-[a-z]+)?$/.test(c.pintura ?? '') ? c.pintura : tipo}.webp`), motorista ? null : imagem(c.foto), motorista ? null : imagem(c.fotoMotorista)]);
    x.imageSmoothingQuality = 'high'; const g = x.createLinearGradient(0, 0, L * 0.2, A); g.addColorStop(0, cor.a); g.addColorStop(1, cor.b); x.fillStyle = g; x.fillRect(0, 0, L, A);
    const escreve = (t, px, py, peso, tam, tinta, onde = 'left', junto = 0, larg = 0) => { x.font = F(peso, tam); x.letterSpacing = `${junto}px`; x.fillStyle = tinta; x.textAlign = onde; x.textBaseline = 'alphabetic'; const d = larg ? cabe(x, t, larg) : t; x.fillText(d, px, py); const w = x.measureText(d).width; x.letterSpacing = '0px'; return w; };

    // A hora é o que a pessoa procura primeiro.
    if (c.fim) { escreve(c.titulo, M, 176, 700, 92, cor.texto, 'left', -3, L - 2 * M); if (c.texto) escreve(c.texto, M, 250, 400, 52, cor.fraco, 'left', 0, L - 2 * M); }
    else {
      const quem = c.nome || 'Seu filho', inteiro = `${quem} chega ${c.destino === 'escola' ? 'na escola' : 'em casa'} às`; x.font = F(400, 52);
      escreve(motorista ? 'Fim do trajeto às' : x.measureText(inteiro).width > 690 ? `${quem} chega às` : inteiro, M, 116, 400, 52, cor.fraco, 'left', 0, 690);
      const h = escreve(hora(c.chegada), M - 8, 270, 700, 172, cor.texto, 'left', -7);
      if (!motorista) escreve(faltam(c.antes || 0), M + h + 26, 270, 400, 50, cor.fraco);
    }
    if (motorista && !c.fim) {
      const [n, t] = String(c.selo).split(' de '), lt = t ? escreve(`/${t}`, L - M, 270, 700, 84, cor.fraco, 'right', -2) : 0;
      escreve('Parada', L - M, 116, 400, 52, cor.fraco, 'right'); escreve(n, L - M - lt - 4, 270, 700, 172, cor.feito, 'right', -7);
    } else if (!c.fim && c.motorista) {
      // Quem dirige, em que veículo e a placa: a família confere antes de a criança subir.
      const r = 58, cx = L - M - r, dir = cx - r - 26; rosto(x, dirige, c.motorista, cx, 126, r, cor.feito); escreve(c.motorista, dir, c.placa ? 114 : 143, 700, 52, cor.texto, 'right', -0.5, 430);
      if (c.placa) { const lp = escreve(c.placa, dir, 176, 700, 46, cor.texto, 'right', 1.5); if (c.modelo) escreve(c.modelo, dir - lp - 16, 176, 400, 46, cor.fraco, 'right', 0, 300); }
    }

    // A rua de ponta a ponta: o que já andou, as paradas que faltam e a chegada.
    const y = A - 112, vL = TAM[tipo], fim = L - M - 104, ini = 44, anda = ini + vL / 2 + (fim - 22 - vL - ini) * (Math.max(0, Math.min(100, c.fim ? 100 : c.pct)) / 100), frente = anda + vL / 2;
    x.fillStyle = cor.falta; x.fillRect(anda, y - 5, L - M - 52 - anda, 10); x.fillStyle = cor.feito; x.fillRect(0, y - 5, anda, 10);
    const n = c.fim ? 0 : Math.min(6, c.antes || 0), vao = fim - frente;
    if (vao > n * 44) for (let i = 1; i <= n; i++) { x.beginPath(); x.arc(frente + (vao * i) / (n + 1), y, 13, 0, 7); x.fillStyle = cor.miolo; x.fill(); x.lineWidth = 7; x.strokeStyle = cor.feito; x.stroke(); }
    x.fillStyle = cor.feito; x.beginPath(); x.arc(L - M - 52, y, 52, 0, 7); x.fill(); destino(x, L - M - 52, y + (c.destino === 'escola' ? 5 : 1), c.destino === 'escola', cor.icone, 0.92);
    const chao = y + 14, larg = vL * 1.08, alt = van ? (larg * van.height) / van.width : 0; if (van) x.drawImage(van, anda - larg / 2, chao + vL * 0.035 - alt, larg, alt);
    // O rosto da criança em cima do veículo, como no mapa.
    if (!motorista && !c.fim) rosto(x, filho, c.nome, anda, chao + vL * 0.035 - alt - 34, 48, '#EE3A6B', '#fff');
    return tela;
  }
  async function imagemDoAviso(c) {
    try {
      const t = await desenha(c, new OffscreenCanvas(L, A)), b = await t.convertToBlob({ type: 'image/jpeg', quality: 0.93 });
      return await new Promise((ok) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = () => ok(''); f.readAsDataURL(b); });
    } catch { return ''; }
  }
  return { desenha, imagemDoAviso, L, A };
})();
