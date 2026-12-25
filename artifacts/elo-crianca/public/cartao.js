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
  /** Casa ou escola em traço simples, no fim da rua. */
  function destino(x, cx, cy, escola, cor) {
    x.save(); x.translate(cx, cy); x.scale(1.2, 1.2); x.strokeStyle = cor; x.lineWidth = 6; x.lineJoin = x.lineCap = 'round'; x.beginPath();
    if (escola) { x.moveTo(-26, 22); x.lineTo(-26, -4); x.lineTo(0, -20); x.lineTo(26, -4); x.lineTo(26, 22); x.closePath(); x.moveTo(0, -20); x.lineTo(0, -34); x.lineTo(14, -30); x.lineTo(0, -26); x.moveTo(-7, 22); x.lineTo(-7, 6); x.lineTo(7, 6); x.lineTo(7, 22); }
    else { x.moveTo(-26, -2); x.lineTo(0, -25); x.lineTo(26, -2); x.moveTo(-19, -7); x.lineTo(-19, 22); x.lineTo(19, 22); x.lineTo(19, -7); x.moveTo(-6, 22); x.lineTo(-6, 7); x.lineTo(6, 7); x.lineTo(6, 22); }
    x.stroke(); x.restore();
  }
  /** Foto redonda com borda branca. Sem foto, a inicial. */
  function rosto(x, img, nome, cx, cy, r, fundo) {
    x.fillStyle = '#fff'; x.beginPath(); x.arc(cx, cy, r + 6, 0, 7); x.fill(); x.save(); x.beginPath(); x.arc(cx, cy, r, 0, 7); x.clip();
    if (img) { const k = Math.max((2 * r) / img.width, (2 * r) / img.height); x.drawImage(img, cx - (img.width * k) / 2, cy - (img.height * k) * 0.5, img.width * k, img.height * k); }
    else { x.fillStyle = fundo; x.fillRect(cx - r, cy - r, 2 * r, 2 * r); x.fillStyle = '#fff'; x.font = F(700, r); x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText((nome || 'E').trim()[0].toUpperCase(), cx, cy + r * 0.07); }
    x.restore();
  }
  // Comprimento de cada veículo na rua.
  const TAM = { van: 450, carro: 400, onibus: 540 };
  async function desenha(c, tela) {
    const x = tela.getContext('2d'), motorista = c.para === 'motorista', tipo = TAM[c.tipo] ? c.tipo : 'van', M = 72;
    const [van, elo, filho, dirige] = await Promise.all([imagem(`/avisos/${tipo}.webp`), imagem('/avisos/elo.png'), motorista ? null : imagem(c.foto), motorista ? null : imagem(c.fotoMotorista)]);
    x.imageSmoothingQuality = 'high';
    const cor = motorista ? { a: '#2A3437', b: '#0B0E0F', luz: 'rgba(4,198,191,.20)', rua: '#050707', feito: '#04C6BF', ponto: 'rgba(255,255,255,.42)', fraco: 'rgba(255,255,255,.72)' }
      : { a: '#0BB3AD', b: '#04666D', luz: 'rgba(255,255,255,.26)', rua: '#04474D', feito: '#fff', ponto: 'rgba(255,255,255,.55)', fraco: 'rgba(255,255,255,.88)' };
    const g = x.createLinearGradient(0, 0, L * 0.5, A); g.addColorStop(0, cor.a); g.addColorStop(1, cor.b); x.fillStyle = g; x.fillRect(0, 0, L, A);
    const y = 588, fim = L - M - 118, vL = TAM[tipo], vA = van ? Math.round((vL * van.height) / van.width) : 180;
    const ini = M - 8, anda = ini + vL / 2 + (fim - 26 - vL - ini) * (Math.max(0, Math.min(100, c.fim ? 100 : c.pct)) / 100);
    const luz = x.createRadialGradient(anda, y - 90, 20, anda, y - 90, 520); luz.addColorStop(0, cor.luz); luz.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = luz; x.fillRect(0, 0, L, A);

    // A hora é o que a pessoa procura primeiro.
    x.textBaseline = 'alphabetic'; x.textAlign = 'left'; x.fillStyle = '#fff';
    if (c.fim) { x.font = F(800, 96); x.fillText(cabe(x, c.titulo, L - 2 * M), M, 178); }
    else {
      x.font = F(500, 42); x.fillStyle = cor.fraco; x.fillText(motorista ? 'Fim do trajeto' : 'Chega às', M + 4, 104);
      x.fillStyle = '#fff'; x.font = F(800, 168); x.letterSpacing = '-5px'; x.fillText(hora(c.chegada), M - 6, 252); x.letterSpacing = '0px';
    }
    if (motorista) {
      if (!c.fim) { x.textAlign = 'right'; x.font = F(500, 42); x.fillStyle = cor.fraco; x.fillText('Parada', L - M, 104); x.font = F(800, 168); x.letterSpacing = '-5px'; const [n, t] = String(c.selo).split(' de '); x.fillStyle = 'rgba(255,255,255,.5)'; x.font = F(700, 76); const lt = x.measureText(`/${t}`).width; x.fillText(`/${t}`, L - M, 252); x.fillStyle = '#04C6BF'; x.font = F(800, 168); x.fillText(n, L - M - lt - 6, 252); x.letterSpacing = '0px'; x.textAlign = 'left'; }
    } else if (!c.fim && c.motorista) {
      // Quem dirige, em que veículo e a placa: a família confere antes de a criança subir.
      const r = 60, cx = L - M - r; rosto(x, dirige, c.motorista, cx, 118, r, '#0B2F33');
      x.textAlign = 'right'; x.fillStyle = '#fff'; x.font = F(700, 46); x.fillText(cabe(x, c.motorista, 460), cx - r - 30, c.placa ? 98 : 134);
      if (c.placa) {
        x.font = F(800, 38); x.letterSpacing = '2px'; const lp = x.measureText(c.placa).width + 40, px = cx - r - 30 - lp;
        x.fillStyle = '#fff'; x.beginPath(); x.roundRect(px, 120, lp, 64, 10); x.fill(); x.fillStyle = '#1A4FA3'; x.beginPath(); x.roundRect(px, 120, lp, 13, [10, 10, 0, 0]); x.fill();
        x.fillStyle = '#0B1F1E'; x.textAlign = 'center'; x.fillText(c.placa, px + lp / 2 + 1, 173); x.letterSpacing = '0px';
        if (c.modelo) { x.textAlign = 'right'; x.font = F(500, 38); x.fillStyle = cor.fraco; x.fillText(cabe(x, c.modelo, 300), px - 22, 167); }
      }
      x.textAlign = 'left';
    }

    // A rua: o que já andou, as paradas que faltam e a chegada.
    x.fillStyle = cor.rua; x.beginPath(); x.roundRect(M - 30, y - 16, L - 2 * M + 60, 58, 29); x.fill();
    x.lineCap = 'round'; x.lineWidth = 12; x.strokeStyle = cor.feito; x.beginPath(); x.moveTo(M, y + 13); x.lineTo(Math.max(M + 1, anda), y + 13); x.stroke();
    x.strokeStyle = cor.ponto; x.lineWidth = 6; x.setLineDash([2, 22]); x.beginPath(); x.moveTo(anda + vL / 2 + 20, y + 13); if (fim - 30 > anda + vL / 2 + 20) x.lineTo(fim - 30, y + 13); x.stroke(); x.setLineDash([]);
    const n = c.fim ? 0 : Math.min(6, c.antes || 0), de = anda + vL / 2, vao = fim - 20 - de;
    if (vao > n * 40) for (let i = 1; i <= n; i++) { const px = de + (vao * i) / (n + 1); x.fillStyle = cor.rua; x.beginPath(); x.arc(px, y + 13, 24, 0, 7); x.fill(); x.fillStyle = '#fff'; x.beginPath(); x.arc(px, y + 13, 15, 0, 7); x.fill(); }
    // Chegada.
    const dx = L - M - 50; x.save(); x.shadowColor = 'rgba(0,0,0,.35)'; x.shadowBlur = 28; x.shadowOffsetY = 12; x.fillStyle = '#fff'; x.beginPath(); x.arc(dx, y - 26, 66, 0, 7); x.fill(); x.beginPath(); x.moveTo(dx - 24, y + 26); x.lineTo(dx, y + 58); x.lineTo(dx + 24, y + 26); x.fill(); x.restore(); destino(x, dx, y - 22, c.destino === 'escola', motorista ? '#0A0A0A' : '#067C82');
    // Sombra macia no chão e o veículo.
    x.save(); x.translate(anda, y + 6); x.scale(1, 0.09); const so = x.createRadialGradient(0, 0, vL * 0.1, 0, 0, vL * 0.56); so.addColorStop(0, 'rgba(0,0,0,.75)'); so.addColorStop(0.7, 'rgba(0,0,0,.42)'); so.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = so; x.beginPath(); x.arc(0, 0, vL * 0.56, 0, 7); x.fill(); x.restore();
    if (van) x.drawImage(van, anda - vL / 2, y - vA + 14, vL, vA);
    // O rosto da criança em cima, como no mapa.
    if (!motorista && !c.fim) { const r = 50, by = y - vA - r - 6; x.save(); x.shadowColor = 'rgba(0,0,0,.35)'; x.shadowBlur = 22; x.shadowOffsetY = 8; x.fillStyle = '#fff'; x.beginPath(); x.arc(anda, by, r + 6, 0, 7); x.moveTo(anda - 16, by + r); x.lineTo(anda, by + r + 24); x.lineTo(anda + 16, by + r); x.fill(); x.restore(); rosto(x, filho, c.nome, anda, by, r, '#EE3A6B'); }
    // A marca, pequena.
    if (elo) { const lm = 74, am = Math.round((lm * elo.height) / elo.width); x.save(); x.globalAlpha = 0.9; x.drawImage(elo, M, A - am - 22, lm, am); x.restore(); x.font = F(700, 32); x.textAlign = 'left'; x.textBaseline = 'middle'; x.fillStyle = cor.fraco; }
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
