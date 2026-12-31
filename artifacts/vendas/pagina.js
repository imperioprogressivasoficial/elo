/* Páginas de venda: a porta que abre com o gesto, o botão fixo e o formulário. */
(function () {
  'use strict';
  var $ = function (s, e) { return (e || document).querySelector(s); }, $$ = function (s, e) { return [].slice.call((e || document).querySelectorAll(s)); };
  var raiz = document.documentElement, calmo = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var SETA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>', OK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6.5 9.5 17 4.5 12"/></svg>';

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

  /* ---- porta ---- */
  function porta(depois) {
    var p = $('#porta'), foi = false; if (!raiz.classList.contains('fechada')) { if (p) p.remove(); depois(); return; }
    function abre() { if (foi) return; foi = true; clearTimeout(rel); p.classList.add('abre'); raiz.classList.remove('fechada'); p.style.display = 'block'; setTimeout(depois, 420); setTimeout(function () { p.remove(); }, 480); ['wheel', 'touchmove', 'keydown'].forEach(function (n) { removeEventListener(n, tecla); }); }
    var tr = trilho($('.tr', p), { toca: function () { clearTimeout(rel); rel = setTimeout(abre, 9000); }, fim: function () { setTimeout(abre, 170); } });
    function tecla(e) { if (e.type === 'touchmove' && e.target.closest && e.target.closest('.tr')) return; if (e.type === 'keydown' && /^(Tab|Shift|Control|Alt|Meta)$/.test(e.key)) return; if (e.type === 'keydown' && /^(Enter| )$/.test(e.key) && e.target.closest('.tr')) return; abre(); }
    p.addEventListener('click', function (e) { if (!e.target.closest('.tr')) abre(); });
    addEventListener('wheel', tecla, { passive: true }); addEventListener('touchmove', tecla, { passive: true }); addEventListener('keydown', tecla);
    ['touchstart', 'touchmove'].forEach(function (n) { $('.tr', p).addEventListener(n, function (e) { if (e.cancelable && (n === 'touchmove' || e.touches[0].clientX < 48)) e.preventDefault(); }, { passive: false }); }); /* só a barrinha anda: o navegador não arrasta a tela junto */
    var rel = setTimeout(function () { tr.so(1050); }, 3000);
  }

  /* ---- botão fixo, contato e formulário ---- */
  var fixo = $('.fixo'), noFim = false; function rola() { fixo.classList.toggle('on', scrollY > innerHeight * .9 && !noFim); } addEventListener('scroll', rola, { passive: true }); rola();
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

  porta(function () { /* a página já está pronta */ });
})();

/* A turma dos Elos: cada personagem se apresenta com a própria voz. */
(() => {
  let som = null, quem = null; const para = () => { if (som) som.pause(); if (quem) quem.classList.remove('fala'); som = quem = null; };
  document.querySelectorAll('[data-voz]').forEach(b => b.addEventListener('click', () => { const mesmo = quem === b; para(); if (mesmo) return; quem = b; b.classList.add('fala'); som = new Audio(`/edu/som/${b.dataset.voz}.m4a`); som.onended = som.onerror = para; som.play().catch(para); }));
})();
