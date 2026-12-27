/* Páginas de venda: a porta que abre com o gesto, o mapa vivo do topo e os blocos que a pessoa toca. */
(function () {
  'use strict';
  var $ = function (s, e) { return (e || document).querySelector(s); }, $$ = function (s, e) { return [].slice.call((e || document).querySelectorAll(s)); };
  var raiz = document.documentElement, qual = document.body.dataset.p, calmo = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var SETA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>', OK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6.5 9.5 17 4.5 12"/></svg>';
  function hhmm(m) { m = Math.round(m); return ('0' + Math.floor(m / 60)).slice(-2) + ':' + ('0' + m % 60).slice(-2); }

  /* ---- trilho: arrasta para o lado ---- */
  function trilho(b, op) {
    var texto = b.textContent.trim(), de = null, x = 0, livre = true, falso = false;
    b.innerHTML = '<span class="c"></span><span class="t"></span><span class="b">' + SETA + '</span>';
    var t = $('.t', b), bola = $('.b', b); t.textContent = texto; b.classList.add('solto');
    function fim() { return Math.max(1, b.clientWidth - b.clientHeight); }
    function vai(v) { x = v; b.style.setProperty('--x', v + 'px'); if (op.move) op.move(v / fim()); }
    function volta() { de = null; b.classList.remove('puxa'); b.classList.add('solto'); vai(0); if (op.solta) op.solta(); }
    function conclui() { if (!livre) return; livre = false; de = null; b.classList.remove('puxa'); b.classList.add('solto', 'feito'); vai(fim()); bola.innerHTML = OK; if (api.tocou && navigator.vibrate) try { navigator.vibrate(18); } catch (e) { /* sem vibração */ } op.fim(); }
    b.addEventListener('pointerdown', function (e) { falso = e.width === 0 && e.height === 0; if (!livre || falso || (e.pointerType === 'mouse' && e.button)) return; toca(); b.classList.remove('so', 'solto'); de = e.clientX - x; b.classList.add('puxa'); try { b.setPointerCapture(e.pointerId); } catch (_) { /* segue sem captura */ } });
    b.addEventListener('pointermove', function (e) { if (de === null) return; vai(Math.min(fim(), Math.max(0, e.clientX - de))); if (x >= fim() * .985) conclui(); });
    b.addEventListener('pointerup', function () { if (de === null) return; if (x >= fim() * .6) conclui(); else volta(); });
    b.addEventListener('pointercancel', function () { if (de !== null) volta(); });
    b.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    b.addEventListener('click', function (e) { if (e.detail === 0 || falso) { falso = false; toca(); conclui(); } });
    function toca() { api.tocou = true; if (op.toca) op.toca(); }
    var api = { tocou: false,
      so: function (ms) { if (!livre || de !== null) return; b.classList.add('solto', 'so'); vai(fim()); setTimeout(function () { if (b.classList.contains('so')) { b.classList.remove('so'); conclui(); } }, calmo ? 0 : ms || 1050); },
      novo: function (s) { b.classList.remove('feito', 'so', 'puxa'); bola.innerHTML = SETA; t.textContent = s; livre = true; vai(0); },
      diz: function (s) { t.textContent = s; } };
    return api;
  }

  /* ---- mapa ---- */
  var NS = 'http://www.w3.org/2000/svg';
  function el(n, a, pai) { var e = document.createElementNS(NS, n); for (var k in a) e.setAttribute(k, a[k]); if (pai) pai.appendChild(e); return e; }
  var pequeno = matchMedia('(max-width:960px)'), svg = $('.mapa svg.m'), rotas = JSON.parse(($('#rotas') || { textContent: '{}' }).textContent), base = document.body.dataset.mapa;
  /* O desenho do mapa vai de x -300 a 1700 e de y 0 a 1000. No computador a rota fica entre o texto e o celular. */
  function quadro() {
    var p = pequeno.matches, W = svg.clientWidth || 1280, A = svg.clientHeight || 800, e, x, y;
    if (p) { e = Math.max(W / 700, A / 1000); x = 1020 - W / e / 2; y = 0; }
    else { e = Math.max(A / 1000, W / 1950, .8); var esq = $('.txt').getBoundingClientRect().left; x = Math.max(-300, Math.min(1700 - W / e, 690 - (esq + +(document.body.dataset.rota || 505)) / e)); y = Math.max(0, Math.min(1000 - A / e, 500 - A / e / 2)); }
    svg.setAttribute('viewBox', [x, y, W / e, A / e].map(function (n) { return n.toFixed(1); }).join(' ')); var im = $('image.f', svg), u = '/vendas/img/mapa/' + base + (p ? '-m' : '') + '.webp?v=2';
    if (im.getAttribute('href') !== u) im.setAttribute('href', u); im.setAttribute('x', p ? 620 : -300); im.setAttribute('y', 0); im.setAttribute('width', p ? 780 : 2000); im.setAttribute('height', 1000);
  }
  function monta() { el('image', { 'class': 'f', preserveAspectRatio: 'none' }, svg); quadro(); addEventListener('resize', quadro); }
  function caminho(d, cor) { var g = el('g', cor ? { style: 'color:' + cor } : {}, svg), f = el('path', { 'class': 'rt f', d: d }, g), v = el('path', { 'class': 'rt v', d: d }, g), a = el('path', { 'class': 'rt a', d: d }, g), L = a.getTotalLength();
    return { g: g, muda: function (n) { [f, v, a].forEach(function (p) { p.setAttribute('d', n); }); L = a.getTotalLength(); this.anda(0); }, anda: function (t) { a.setAttribute('stroke-dasharray', (L * t) + ' ' + (L * 2)); a.style.opacity = t < .004 ? 0 : 1; }, em: function (t) { var p = a.getPointAtLength(L * t), q = a.getPointAtLength(Math.min(L, L * t + 9)), r = a.getPointAtLength(Math.max(0, L * t - 9)); return { x: p.x, y: p.y, g: Math.atan2(q.x - r.x, r.y - q.y) * 180 / Math.PI }; } }; }
  function van(rosto) {
    var T = 118, g = el('g', { 'class': 'van' }, svg), s = el('svg', { width: T, height: T, x: -T / 2, y: -T / 2 - 6, viewBox: '0 0 192 192' }, g), ang = null; el('image', { href: '/mapa/van.webp', width: 1152, height: 1152 }, s);
    var r = null; if (rosto) { r = el('g', { style: 'transition:opacity .4s;opacity:0' }, g); el('circle', { cx: 0, cy: -72, r: 27, fill: '#fff' }, r); el('path', { d: 'M-8-49 0-38 8-49z', fill: '#fff' }, r); var id = 'rs' + Math.round(performance.now()); var c = el('clipPath', { id: id }, r); el('circle', { cx: 0, cy: -72, r: 23 }, c); el('image', { href: rosto, x: -23, y: -95, width: 46, height: 46, 'clip-path': 'url(#' + id + ')', preserveAspectRatio: 'xMidYMid slice' }, r); }
    return { g: g, rosto: function (on) { if (r) r.style.opacity = on ? 1 : 0; }, poe: function (p, seco) { if (ang === null || seco) ang = p.g; else { var d = ((p.g - ang) % 360 + 540) % 360 - 180; ang += d * .22; } var i = ((Math.round(ang / 10) % 36) + 36) % 36; s.setAttribute('viewBox', (i % 6 * 192) + ' ' + (Math.floor(i / 6) * 192) + ' 192 192'); g.setAttribute('transform', 'translate(' + p.x.toFixed(1) + ' ' + p.y.toFixed(1) + ')'); } };
  }
  function ponto(p, tipo) { var g = el('g', { 'class': 'pn ' + (tipo || ''), transform: 'translate(' + p[0] + ' ' + p[1] + ')' }, svg); el('circle', { r: tipo ? 21 : 10 }, g);
    if (tipo) el('path', { 'class': 'ic-m', transform: 'translate(-12 -12)', d: tipo === 'casa' ? 'M3.5 11 12 4l8.5 7M6 9.5V20h12V9.5M10 20v-5h4v5' : 'M12 3.5 21 8l-9 4.5L3 8zM6.5 10v5.5c3 2.6 8 2.6 11 0V10M21 8v6' }, g); return g; }
  function roda(ms, passo, fim) { var t0 = 0, vivo = true; function f(t) { if (!vivo) return; if (!t0) t0 = t; var k = Math.min(1, (t - t0) / ms); passo(k); if (k < 1) requestAnimationFrame(f); else if (fim) fim(); } requestAnimationFrame(f); return function () { vivo = false; }; }

  /* ---- topo: o trilho conduz as telas reais do app e a van no mapa ---- */
  function viagem() {
    var P = JSON.parse($('#passos').textContent), cel = $('#cel'), g = $('#guia'), tit = $('#st b'), hora = $('#st time'), pos = 0, atual = -1, para = null, espera = 0, S = P.passos, K = P.van;
    var telas = $$('img', cel), c, pts = [], v, outras = [], perna = 0, rotaDe = P.rota;
    if (P.outras) P.outras.forEach(function (o) { var k = caminho(rotas[o.r].d), w = van(); k.g.style.opacity = .4; w.g.style.opacity = .8; outras.push({ k: k, w: w, a: o.a, b: o.b }); });
    c = caminho(rotas[rotaDe].d); if (P.volta) ponto(rotas[rotaDe].w[1], 'escola'); else pts = rotas['31'].w.map(function (p, i) { return i === 0 ? null : ponto(p, i === P.casa ? 'casa' : i === 6 ? 'escola' : ''); }); v = van(P.rosto);
    function lugar(t) { for (var i = 1; i < K.length; i++) if (t <= K[i][0]) return K[i - 1][1] + (K[i][1] - K[i - 1][1]) * (t - K[i - 1][0]) / Math.max(.0001, K[i][0] - K[i - 1][0]); return K[K.length - 1][1]; }
    function troca(i) { var s = S[i]; atual = i; telas.forEach(function (m) { m.classList.toggle('on', m.dataset.n === s.n); }); tit.textContent = s.b; hora.textContent = s.h || ''; cel.dataset.passo = i; g.setAttribute('aria-valuetext', (s.h ? s.h + '. ' : '') + s.b); if (P.rosto) v.rosto(!!s.rosto); }
    function mostra(t, seco) {
      pos = t; g.value = Math.round(t * 1000); g.style.setProperty('--n', t); var i = 0; S.forEach(function (s, k) { if (t >= s.t - .0005) i = k; }); if (P.escolha && i > P.escolha[0].i && rotaDe !== P.rota) escolhe(0); if (i !== atual) troca(i);
      var x = lugar(t); if (P.volta) { var ida = x <= 1, n = ida ? 0 : 1; if (n !== perna) { perna = n; c.muda(rotas[ida ? rotaDe : P.volta].d); } x = ida ? x : x - 1; }
      c.anda(x); v.poe(c.em(x), seco); var f = rotas[rotaDe].f; if (!P.volta) { var q = rotas[rotaDe].q; pts.forEach(function (p, k) { if (p && k < 6 && k !== P.casa) p.classList.toggle('ok', q[k] !== undefined && x >= f[q[k]] - .002); }); }
      outras.forEach(function (o) { var y = o.a + (o.b - o.a) * t; o.k.anda(y); o.w.poe(o.k.em(y), seco); });
    }
    function ordem() { for (var k in rotas) if (/^\d+$/.test(k)) { var q = {}, n = 1; for (var i = 0; i < 5; i++) if (k & (1 << i)) q[i + 1] = n++; rotas[k].q = q; } }
    function anda() { var de = pos; para = roda(P.ms * (1 - de), function (k) { mostra(de + (1 - de) * k); }, function () { para = null; espera = setTimeout(function () { mostra(0, true); anda(); }, 3800); }); }
    function pega() { if (para) para(); para = null; clearTimeout(espera); }
    ordem(); g.addEventListener('pointerdown', pega); g.addEventListener('keydown', pega); g.addEventListener('input', function () { pega(); mostra(g.value / 1000); });
    /* motorista: com todos ou sem um aluno, a rota do mapa e a tela da rota mudam juntas. Depois da rota, as telas são da viagem com todos. */
    function escolhe(i) { var e = P.escolha[i]; $$('#falta button').forEach(function (o, k) { o.setAttribute('aria-pressed', k === i); }); rotaDe = e.rota; S[e.i].n = e.n; S[e.i].b = e.b; pts.forEach(function (p, k) { if (p && k < 6) p.classList.toggle('fora', rotas[rotaDe].q[k] === undefined); }); c.muda(rotas[rotaDe].d); atual = -1; }
    $$('#falta button').forEach(function (b, i) { b.addEventListener('click', function () { pega(); escolhe(i); mostra(S[P.escolha[i].i].t + .001, true); }); });
    mostra(calmo ? S[Math.min(2, S.length - 1)].t : 0, true); return function () { if (!calmo) anda(); };
  }

  /* ---- porta ---- */
  function porta(depois) {
    var p = $('#porta'), foi = false; if (!raiz.classList.contains('fechada')) { if (p) p.remove(); depois(); return; }
    function abre() { if (foi) return; foi = true; clearTimeout(rel); p.classList.remove('solta'); p.classList.add('abre'); raiz.classList.remove('fechada'); p.style.display = 'block'; setTimeout(depois, 420); setTimeout(function () { p.remove(); }, 1050); ['wheel', 'touchmove', 'keydown'].forEach(function (n) { removeEventListener(n, tecla); }); }
    var tr = trilho($('.tr', p), { toca: function () { clearTimeout(rel); p.classList.remove('solta'); rel = setTimeout(abre, 9000); }, move: function (k) { p.style.setProperty('--p', k); }, solta: function () { p.classList.add('solta'); }, fim: function () { setTimeout(abre, 170); } });
    function tecla(e) { if (e.type === 'touchmove' && e.target.closest && e.target.closest('.tr')) return; if (e.type === 'keydown' && /^(Tab|Shift|Control|Alt|Meta)$/.test(e.key)) return; if (e.type === 'keydown' && /^(Enter| )$/.test(e.key) && e.target.closest('.tr')) return; abre(); }
    p.addEventListener('click', function (e) { if (!e.target.closest('.tr')) abre(); });
    addEventListener('wheel', tecla, { passive: true }); addEventListener('touchmove', tecla, { passive: true }); addEventListener('keydown', tecla);
    var rel = setTimeout(function () { p.classList.add('solta'); tr.so(1050); }, 3000);
  }

  /* ---- blocos ---- */
  $$('.per').forEach(function (p) { var bs = $$(':scope>button', p); bs.forEach(function (b) { b.addEventListener('click', function () { bs.forEach(function (o) { var on = o === b; o.setAttribute('aria-expanded', on); $('#' + o.getAttribute('aria-controls')).hidden = !on; }); if (pequeno.matches) { var y = b.getBoundingClientRect().top; if (y < 70 || y > innerHeight * .6) scrollTo({ top: scrollY + y - 84, behavior: calmo ? 'auto' : 'smooth' }); } }); }); });
  $$('[data-seg]').forEach(function (s) { var bs = $$('button', s); bs.forEach(function (b, i) { b.addEventListener('click', function () { bs.forEach(function (o) { o.setAttribute('aria-pressed', o === b); }); $$('[data-de="' + s.dataset.seg + '"]').forEach(function (e, j) { e.hidden = j !== i; if (i === j) { e.classList.remove('novo'); void e.offsetWidth; e.classList.add('novo'); } }); }); }); });
  var qt = $('#qtd'); if (qt) $$('button', qt).forEach(function (b, i) { b.addEventListener('click', function () { $$('button', qt).forEach(function (o) { o.setAttribute('aria-pressed', o === b); }); $('#total').textContent = 'R$\u00a0' + (19.9 * (i + 1)).toFixed(2).replace('.', ','); $('#porq').textContent = i ? 'por mês, para ' + (i + 1) + ' crianças' : 'por mês, para 1 criança'; }); });

  /* ---- barra, botão fixo e formulário ---- */
  var nav = $('nav'), fixo = $('.fixo'), noFim = false; function rola() { nav.classList.toggle('cheia', scrollY > 30); if (fixo) fixo.classList.toggle('on', scrollY > innerHeight && !noFim); } addEventListener('scroll', rola, { passive: true }); rola();
  if ('IntersectionObserver' in window) new IntersectionObserver(function (e) { noFim = e[0].isIntersecting; rola(); }).observe($('#contato'));
  var form = $('#lead'); if (form) form.addEventListener('submit', function (e) {
    e.preventDefault(); var f = new FormData(form), g = function (n) { return (f.get(n) || '').trim(); }, msg = $('#msg'), b = $('button[type=submit]', form), nome = g('nome'), tel = g('tel').replace(/\D/g, ''), esc = (new URLSearchParams(location.search).get('escola') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    form.nome.setAttribute('aria-invalid', !nome); form.tel.setAttribute('aria-invalid', tel.length < 10); msg.classList.remove('err');
    if (!nome || tel.length < 10) { msg.classList.add('err'); msg.textContent = 'Preencha seu nome e um WhatsApp com DDD.'; (nome ? form.tel : form.nome).focus(); return; }
    var c = { nome: nome, telefone: tel, perfil: form.dataset.perfil, origem: form.dataset.origem }; if (form.empresa) c.empresa = g('empresa') + (esc ? ' (indicado pela escola ' + esc + ')' : ''); if (form.veiculos) c.veiculos = g('veiculos'); if (form.alunos) c.veiculos = g('alunos') ? g('alunos') + ' alunos' : '';
    b.disabled = true; msg.textContent = 'Enviando';
    fetch('/api/leads', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(c) }).then(function (r) { if (!r.ok) throw r.status; form.reset(); msg.textContent = 'Recebido, ' + nome + '. A gente chama você no WhatsApp.'; }).catch(function () { msg.classList.add('err'); msg.textContent = 'Não foi possível enviar agora. Tente de novo em instantes.'; }).then(function () { b.disabled = false; });
  });
  var q = new URLSearchParams(location.search), ref = q.get('ref'), ce = (q.get('escola') || '').toUpperCase(); try { if (ref && /^[A-Za-z0-9]{6}$/.test(ref)) localStorage.setItem('elo.ref', ref.toUpperCase()); } catch (e) { /* sem armazenamento */ }
  var ind = $('#escolaInd'); if (ind && /^[A-Z0-9]{6}$/.test(ce)) { $$('[data-criar]').forEach(function (a) { a.href = '/motorista?criar=1&escola=' + ce; }); fetch('/api/escolas/' + ce + '/nome').then(function (r) { return r.ok ? r.json() : null; }).then(function (e) { if (e) { ind.textContent = 'Convite de ' + e.name; ind.hidden = false; } }).catch(function () { /* sem nome, segue */ }); }

  monta(); porta(viagem());
})();
