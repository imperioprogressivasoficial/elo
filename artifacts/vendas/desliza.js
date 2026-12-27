/* Arrastar para a direita com um dedo: o mesmo gesto do app, para experimentar na página. */
(function () {
  var SETA = '<svg viewBox="0 0 24 24"><path d="m9 18 6-6-6-6"/></svg>', OK = '<svg viewBox="0 0 24 24"><path d="M20 6 9 17l-5-5"/></svg>', BASTA = 0.72;
  var calmo = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function liga(b, aoFim) {
    var txt = b.textContent.trim(), de = null, x = 0, id = 0, livre = true, falso = false;
    b.innerHTML = '<span class="dz-cheio"></span><span class="dz-alvo"></span><span class="dz-t"></span><span class="dz-f"></span><span class="dz-anel">' + SETA + '</span><span class="dz-dedo"></span>';
    var t = b.querySelector('.dz-t'), f = b.querySelector('.dz-f'), anel = b.querySelector('.dz-anel');
    t.textContent = txt; b.classList.add('dz', 'solto');
    function fim() { return b.clientWidth - b.clientHeight; }
    function vai(v) { x = v; b.style.setProperty('--x', v + 'px'); b.style.setProperty('--p', v / Math.max(1, fim())); }
    function volta() { de = null; b.classList.remove('puxa', 'basta', 'auto'); vai(0); }
    function conclui() {
      if (!livre) return; livre = false; de = null; b.classList.remove('puxa', 'basta'); vai(fim()); b.classList.remove('solto'); b.classList.add('feito'); anel.innerHTML = OK;
      if (navigator.vibrate) try { navigator.vibrate(20); } catch (e) { /* sem vibração */ }
      aoFim();
    }
    b.addEventListener('pointerdown', function (e) {
      falso = e.width === 0 && e.height === 0; if (!livre || falso || (e.pointerType === 'mouse' && e.button)) return;
      b.classList.remove('auto'); de = e.clientX; id = e.pointerId; b.setPointerCapture(id); b.classList.add('puxa'); api.tocou = true;
    });
    b.addEventListener('pointermove', function (e) {
      if (de === null || e.pointerId !== id) return; var max = fim(), v = Math.min(max, Math.max(0, e.clientX - de));
      b.classList.toggle('basta', v >= max * BASTA); vai(v); if (v >= max * 0.985) conclui();
    });
    b.addEventListener('pointerup', function (e) {
      if (de === null || e.pointerId !== id) return; if (x >= fim() * BASTA) return conclui();
      if (x < 8) { b.classList.add('dica'); setTimeout(function () { b.classList.remove('dica'); }, 720); } volta();
    });
    b.addEventListener('pointercancel', volta); b.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    b.addEventListener('click', function (e) { if (e.detail === 0 || falso) { falso = false; api.tocou = true; conclui(); } });
    var api = {
      tocou: false,
      /** Mostra o caminho uma vez, com um dedo desenhado. */
      mostra: function () { if (!livre || api.tocou) return; b.classList.add('auto'); setTimeout(function () { if (!api.tocou && livre) { vai(fim()); setTimeout(function () { if (!api.tocou && livre) { b.classList.remove('auto'); conclui(); } }, 1200); } }, 380); },
      feito: function (s) { f.textContent = s; },
      novo: function (s, tom) { t.textContent = s; b.classList.remove('feito', 'fim', 'ir'); if (tom) b.classList.add(tom); b.classList.add('solto'); anel.innerHTML = SETA; livre = true; volta(); }
    };
    return api;
  }

  document.querySelectorAll('.pv').forEach(function (pv) {
    var fonte = pv.querySelector('script[type="application/json"]'); if (!fonte) return;
    var passos = JSON.parse(fonte.textContent), i = 0, espera = 0;
    var n = pv.querySelector('.pv-n'), nome = pv.querySelector('.pv-q b'), sub = pv.querySelector('.pv-q small'), com = [].slice.call(pv.querySelectorAll('.pv-com button')), quem = com.length ? com[0].dataset.nome : '';
    com.forEach(function (c) { c.addEventListener('click', function () { quem = c.dataset.nome; com.forEach(function (o) { o.setAttribute('aria-pressed', o === c); }); if (dz) dz.novo(poe(passos[i].desliza), passos[i].tom); }); });
    function poe(s) { return s.replace('{com}', quem); }
    var dz = liga(pv.querySelector('button.dz'), function () {
      var p = passos[i]; dz.feito(p.feito || '');
      n.classList.add('sai');
      setTimeout(function () {
        n.classList.remove('on', 'sai'); n.querySelector('b').textContent = poe(p.aviso); n.querySelector('small').textContent = poe(p.sub); var h = n.querySelector('time'); if (h) h.textContent = p.hora;
        void n.offsetWidth; n.classList.add('on');
      }, n.classList.contains('on') ? 200 : 60);
      clearTimeout(espera);
      espera = setTimeout(function () {
        i = (i + 1) % passos.length; var q = passos[i]; pv.classList.add('troca');
        setTimeout(function () { nome.textContent = q.nome; sub.textContent = poe(q.onde); pv.classList.toggle('pv-rota', !!q.van); pv.classList.remove('troca'); dz.novo(poe(q.desliza), q.tom); if (i === 0) n.classList.add('sai'); }, 200);
      }, p.fica || 1700);
    });
    pv.classList.toggle('pv-rota', !!passos[0].van); dz.novo(poe(passos[0].desliza), passos[0].tom);
    if (!calmo && 'IntersectionObserver' in window) { var o = new IntersectionObserver(function (es) { if (es[0].isIntersecting) { o.disconnect(); setTimeout(dz.mostra, 2200); } }, { threshold: 0.9 }); o.observe(pv.querySelector('.pv-c')); }
  });
})();
