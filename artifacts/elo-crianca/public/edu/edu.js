/* Tela da criança. Dentro do app fala com o Android pela ponte "Elo"; no navegador roda uma demonstração, sem bloquear nada. */
(function () {
  const $ = document.getElementById('t'), q = new URLSearchParams(location.search), demo = !window.Elo;
  const h = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const NOMES = { biblia: 'Bíblia', familia: 'Família', valores: 'Valores', emocoes: 'Emoções', dinheiro: 'Dinheiro', matematica: 'Matemática', portugues: 'Português', ciencias: 'Ciências', ingles: 'Inglês', logica: 'Raciocínio lógico', digital: 'Segurança digital', crescer: 'Crescer bem' };
  const ic = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const SOM = ic('<path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/>'), OK = ic('<path d="m5 12.5 4.5 4.5L19 7.5"/>'), X = ic('<path d="M6 6l12 12M18 6 6 18"/>'), OLHO = ic('<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>'), REL = ic('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.2 2"/>'), CAD = ic('<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>');

  /* ---------- Demonstração ---------- */
  if (demo) {
    const sim = { ligado: true, protecao: true, crianca: q.get('nome') || '', motivo: q.get('motivo') || 'aula', situacao: 'aula', falta: 0, hoje: 1800, aula: 0, feitas: [], app: 'YouTube', lojaFora: true, regras: { uso: 30, aula: Number(q.get('aula') || 1), limite: 120, inicio: '07:00', fim: '20:30', faixa: Number(q.get('faixa') ?? 1), temas: q.get('temas') ? q.get('temas').split(',') : Object.keys(NOMES) } };
    if (q.get('tela') === 'inicio') Object.assign(sim, { motivo: null, situacao: null, falta: 1320, hoje: 2280 });
    if (q.get('tela') === 'ligar') Object.assign(sim, { ligado: false, motivo: null });
    if (q.get('tela') === 'proteger') Object.assign(sim, { protecao: false, motivo: null });
    window.Elo = {
      estado: () => JSON.stringify(sim), parear: () => { sim.ligado = true; sim.protecao = false; setTimeout(() => eloPareou(null), 400); }, pin: v => (v === '1234' ? (sim.motivo = null, 'ok') : 'errado'), permitir: () => { sim.protecao = true; eloMudou(); }, detalhes() {}, pais: () => { location.href = '/educacao'; }, voltar: () => { sim.motivo = null; eloMudou(); }, sair() { if (parent !== window) parent.postMessage('elo-edu-fim', location.origin); else history.back(); },
      terminou: j => { const o = JSON.parse(j); sim.feitas.push(o); if (sim.motivo !== 'aula') return false; sim.aula += o.segundos; if (sim.aula < sim.regras.aula * 60) return false; sim.aula = 0; sim.situacao = null; sim.falta = sim.regras.uso * 60; return true; },
      falar: t => { if (!window.speechSynthesis) return false; speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(t); u.lang = 'pt-BR'; u.rate = .95; speechSynthesis.speak(u); return true; }, calar: () => window.speechSynthesis && speechSynthesis.cancel(),
    };
  }
  const E = window.Elo, estado = () => JSON.parse(E.estado());
  let tela = '', aulas = [], lendo = false;
  const poe = (nome, html, entra = true) => { tela = nome; E.calar(); $.innerHTML = `<div class="t ${entra ? 'entra' : ''} ${nome}">${html}</div>`; };
  const ao = (sel, f) => $.querySelectorAll(sel).forEach(b => b.addEventListener('click', () => f(b)));
  const min = s => Math.max(1, Math.ceil(s / 60)), minutos = m => (m < 60 ? `${m} ${m === 1 ? 'minuto' : 'minutos'}` : `${Math.floor(m / 60)}h${m % 60 ? String(m % 60).padStart(2, '0') : ''}`);
  const tempo = s => { const m = Math.round(s / 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)}h${m % 60 ? String(m % 60).padStart(2, '0') : ''}`; };
  const lapis = p => `<div class="lapis" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(p * 100)}"><i style="width:${Math.max(3, Math.min(100, p * 100))}%"></i><b></b></div>`;

  /* ---------- De quem é o celular ---------- */
  // O mesmo aplicativo da loja serve para os dois lados.
  let daCrianca = false, depoisLiga = false;
  function quem() {
    poe('dono', `<h1>De quem é este celular?</h1><p class="p">O ELO Educação fica nos dois: no seu e no da criança.</p>${elozinho('oi')}<div class="fim"><button class="bt" data-a="pais">É meu, sou o responsável</button><button class="bt claro" data-a="filho">É da criança</button></div>`);
    ao('[data-a=pais]', () => E.pais()); ao('[data-a=filho]', () => { daCrianca = true; ligar(estado()); });
  }
  /* ---------- Ligar o aparelho ---------- */
  function ligar(e) {
    poe('ligar', `<h1>Ligar este celular</h1><p class="p">No celular dos pais, abra o ELO Educação e toque em Ligar o celular. Escreva aqui o código que aparecer.</p>
      <input class="cod" maxlength="6" placeholder="ABC123" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-label="Código de 6 letras e números" value="${h(e.codigo || '')}"><p class="erro" role="alert"></p>${elozinho('oi')}<div class="fim"><p class="p" style="margin:0 0 14px;font-size:15.5px">Ao ligar, os nomes dos aplicativos deste celular e o tempo de uso de cada um vão para a conta dos pais, para eles escolherem as regras.</p><button class="bt" disabled>Ligar</button></div>`);
    const c = $.querySelector('.cod'), b = $.querySelector('.bt'), v = () => c.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
    const vai = () => { b.disabled = true; b.textContent = 'Ligando...'; $.querySelector('.erro').textContent = ''; E.parear(v()); };
    c.addEventListener('input', () => { b.disabled = v().length !== 6; }); c.addEventListener('keydown', k => { if (k.key === 'Enter' && v().length === 6) vai(); }); ao('.bt', vai);
    window.eloPareou = erro => { if (!erro) { roteia(true); return; } $.querySelector('.erro').textContent = erro; b.textContent = 'Ligar'; b.disabled = false; };
    if (v().length === 6) vai();
  }
  function proteger(e) {
    poe('proteger', `<h1>Falta ligar o bloqueio</h1><p class="p">Este passo é do adulto. O bloqueio usa o serviço de acessibilidade do Android, e quem autoriza é você.</p>
      <ul class="lista"><li>${OLHO}<span>O ELO passa a saber qual aplicativo está aberto. Não lê mensagens, senhas nem o que aparece na tela.</span></li><li>${REL}<span>Com isso ele conta o tempo de cada aplicativo e abre a aula na hora da pausa. O tempo vai para a conta dos pais e não é usado para mais nada.</span></li><li>${CAD}<span>Depois de ligado, as Configurações e a loja de aplicativos deste celular só abrem com o PIN dos pais.</span></li></ul>
      <div class="fim"><p class="p" style="margin:0 0 14px;font-size:16.5px">Na lista, toque em <b>ELO Educação</b> e ligue a chave.</p><button class="bt">Concordo, ligar o bloqueio</button>${e.lojaFora ? '<button class="bt2" data-a="cinza">A chave está cinza?</button>' : ''}<button class="bt2" data-a="nao">Agora não</button></div>`);
    ao('.bt', () => E.permitir()); ao('[data-a=cinza]', cinza); ao('[data-a=nao]', () => { depoisLiga = true; roteia(false); });
  }
  function cinza() {
    poe('cinza', `<h1>Se a chave estiver cinza</h1><p class="p">O Android segura essa autorização em aplicativos que não vieram da loja. Para soltar:</p>
      <ul class="lista"><li><b>1.</b><span>Toque no botão abaixo para abrir as informações do ELO Educação.</span></li><li><b>2.</b><span>Toque nos três pontinhos, no alto da tela.</span></li><li><b>3.</b><span>Escolha <b>Permitir configurações restritas</b> e confirme.</span></li><li><b>4.</b><span>Volte aqui e ligue o bloqueio.</span></li></ul>
      <div class="fim"><button class="bt">Abrir informações</button><button class="bt2">Voltar</button></div>`);
    ao('.bt', () => E.detalhes()); ao('.bt2', () => roteia(true));
  }

  /* ---------- Início ---------- */
  function inicio(e, entra) {
    const r = e.regras, s = e.situacao, f = min(e.falta), fr = { aula: 'Hora de uma aula', limite: 'Por hoje, o tempo acabou', horario: `A diversão abre às ${r.inicio}`, pais: 'Seus pais pausaram o celular' }[s];
    poe('ini', `<h1>Oi${e.crianca ? `, ${h(e.crianca)}` : ''}</h1><p class="p">${s ? fr : 'Dá para brincar por mais'}</p>
      ${elozinho(s === 'aula' ? 'corre' : s ? 'coracao' : 'pisca')}<div class="resta">${s ? '' : `<strong>${f >= 100 ? tempo(e.falta) : f}${f >= 100 ? '' : '<small>min</small>'}</strong>${lapis(e.falta / (r.uso * 60))}`}<p class="hoje"><span>Diversão hoje <b>${tempo(e.hoje)}</b></span>${r.limite ? `<span>Limite <b>${tempo(r.limite * 60)}</b></span>` : ''}</p></div>
      ${e.protecao ? '' : '<div class="aviso"><b>O bloqueio está desligado</b>Peça para um adulto ligar de novo.<br><button>Ligar</button></div>'}
      <div class="fim"><button class="bt">${s === 'aula' ? 'Começar a aula' : 'Fazer uma aula'}</button></div>`, entra);
    ao('.aviso button', () => { depoisLiga = false; proteger(e); }); ao('.bt', () => comeca());
  }

  /* O Elozinho faz uma cara para cada momento. */
  const elozinho = q => `<div class="elz"><img src="elozinho/${q}.webp" alt=""></div>`;

  /* ---------- Fechado ---------- */
  function capa(e) {
    const r = e.regras, falta = Math.max(1, Math.ceil((r.aula * 60 - e.aula) / 60)), app = e.app ? h(e.app) : 'O aplicativo';
    const [t, p] = { aula: ['Hora de aprender', e.aula ? `Você já começou. Faltam ${minutos(falta)} de aula para o celular voltar.` : `Foram ${minutos(r.uso)} de diversão. Agora é uma aula de ${minutos(r.aula)}, e o celular volta por mais ${minutos(r.uso)}.`], limite: ['Por hoje, chega de tela', 'O tempo de diversão acabou. Amanhã tem mais.'], horario: ['Agora não é hora de tela', `A diversão funciona das ${r.inicio} às ${r.fim}.`], pais: ['Seus pais pausaram o celular', 'Quando eles liberarem, abre sozinho.'], fechado: [`${app} está fechado`, 'Seus pais escolheram deixar este aplicativo fechado.'] }[e.motivo];
    poe('capa', `${elozinho(e.motivo === 'aula' ? (e.aula ? 'corre' : 'oi') : { limite: 'coracao', horario: 'amor', pais: 'oculos' }[e.motivo] || 'pensa')}<h1>${t}</h1><p class="p">${p}</p><div class="fim"><button class="bt">${e.motivo === 'aula' ? (e.aula ? 'Continuar' : 'Começar') : 'Fazer uma aula'}</button><button class="bt2">Ir para o início do celular</button></div>`);
    ao('.bt', () => comeca()); ao('.bt2', () => E.sair());
  }
  function pin() {
    let v = ''; poe('pin', `<div class="capa"><h1>PIN dos pais</h1><p class="p">Esta parte do celular só um adulto abre.</p><div class="pts"></div><p class="erro" role="alert"></p></div><div class="tecl" style="margin-top:auto">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(x => `<button data-n="${x}">${x}</button>`).join('')}<button class="v" data-a="sair">Sair</button><button data-n="0">0</button><button class="v" data-a="apaga">Apagar</button></div><div style="padding-top:12px"><button class="bt" disabled>Entrar</button></div>`);
    const pinta = () => { $.querySelector('.pts').innerHTML = Array.from({ length: Math.max(4, v.length) }, (_, i) => `<i class="${i < v.length ? 'x' : ''}"></i>`).join(''); $.querySelector('.bt').disabled = v.length < 4; }; pinta();
    ao('[data-n]', b => { if (v.length < 6) { v += b.dataset.n; $.querySelector('.erro').textContent = ''; pinta(); } }); ao('[data-a=apaga]', () => { v = v.slice(0, -1); pinta(); }); ao('[data-a=sair]', () => E.sair());
    ao('.bt', () => { const r = E.pin(v); v = ''; pinta(); if (r === 'ok') { E.voltar(); return; } $.querySelector('.erro').textContent = r === 'espere' ? 'Muitas tentativas. Espere 1 minuto.' : 'PIN errado. Tente de novo.'; });
  }

  /* ---------- Escolha da aula ---------- */
  /** Gira pelos temas que os pais ligaram: primeiro o que faz mais tempo que não aparece, com aula nova. Aula já vista só volta quando acabam as novas, e volta a que teve menos acertos. */
  function escolhe(e) {
    const r = e.regras, f = r.faixa, fe = e.feitas, val = r.valores || [], foco = r.foco || []; let minhas = []; try { minhas = JSON.parse(E.minhas ? E.minhas() : '[]'); } catch { /* sem aulas da família */ }
    // Religião é escolha da família: histórias da Bíblia, só o que ela escreveu, ou nada.
    const todas = aulas.filter(a => a.t !== 'biblia' || (r.fe || 'crista') === 'crista').concat(minhas.filter(a => a.t !== 'biblia' || r.fe !== 'nenhuma')), do_ = t => todas.filter(a => a.t === t && a.f === f);
    const temas = (r.temas.length ? r.temas : Object.keys(NOMES)).filter(t => NOMES[t] && (EX.tem(t) || do_(t).length)), vistas = new Set(fe.map(x => x.aula)); if (!temas.length) return EX.cria('matematica', f, f * 2 + 1);
    // Tema em reforço volta na metade do tempo dos outros.
    const espera = t => { const i = fe.map(x => x.tema).lastIndexOf(t), pesa = foco.includes(t) || (t === 'valores' && val.length) ? 2 : 1; return i < 0 ? 1e6 * pesa : (fe.length - i) * pesa; };
    const t = EX.mistura(temas).map(x => [x, espera(x)]).sort((a, b) => b[1] - a[1])[0][0], daqui = do_(t), novas = daqui.filter(a => !vistas.has(a.id)); const nova = novas.find(a => a.id.startsWith('minha-')) || novas.find(a => val.includes(a.v)) || novas[0]; if (nova) return nova;
    if (EX.tem(t)) {
      const ult = fe.filter(x => x.tema === t).slice(-4); let ajuste = 0; for (const x of ult) ajuste += x.acertos / x.total >= .85 ? .5 : x.acertos / x.total < .5 ? -.5 : 0;
      return EX.cria(t, f, Math.max(0, Math.min(7, f * 2 + 1 + Math.round(ajuste))));
    }
    const nota = a => { const i = fe.map(x => x.aula).lastIndexOf(a.id); return fe[i].acertos / fe[i].total + i / 1000; };
    return daqui.sort((a, b) => nota(a) - nota(b))[0] || EX.cria('matematica', f, f * 2 + 1);
  }

  /* ---------- Aula ---------- */
  function comeca() {
    const e = estado(), a = escolhe(e), f = e.regras.faixa, pausa = e.situacao === 'aula', meta = e.regras.aula * 60, ja = pausa ? e.aula : 0;
    let seg = 0, marco = Date.now(), perguntas = [], fila = [], acertos = 0, total = 0, erros = [];
    // Parada na mesma tela conta no máximo 45 segundos: deixar o celular de lado não vale como aula.
    const soma = () => { seg += Math.min(45, Math.round((Date.now() - marco) / 1000)); marco = Date.now(); };
    const passos = a.c.length + a.q.length; let feito = 0;
    const barra = () => (pausa ? Math.min(.97, (ja + seg) / meta) : feito / passos);
    const falaBt = () => `<button class="redondo ${lendo ? 'on' : ''}" aria-label="Ouvir">${SOM}</button>`;
    const quadro = (nome, corpo) => { poe('aula', `<div class="cab">${lapis(barra())}${falaBt()}</div><section class="folha f${f}"><div class="corpo">${corpo}</div><button class="bt" disabled>Continuar</button></section>`, false); $.firstChild.dataset.p = nome; marco = Date.now(); };
    const voz = t => { const b = $.querySelector('.redondo'); b.addEventListener('click', () => { lendo = !lendo; b.classList.toggle('on', lendo); if (lendo) E.falar(t); else E.calar(); }); if (lendo) E.falar(t); };
    // Quem ainda não lê ouve desde o começo.
    if (f === 0) lendo = true;

    function cartao(i) {
      const t = a.c[i]; quadro('cartao', `<p class="tema">${NOMES[a.t]}</p><h2>${h(a.n)}</h2><p class="texto ${t.length > 150 ? 'longo' : ''}">${h(t)}</p>`); voz(i ? t : `${a.n}. ${t}`);
      const b = $.querySelector('.bt'), aqui = b; setTimeout(() => { aqui.disabled = false; }, demo && q.get('rapido') ? 50 : Math.min(9000, 1200 + t.length * 38));
      b.addEventListener('click', () => { soma(); feito++; if (i + 1 < a.c.length) cartao(i + 1); else pergunta(); });
    }
    function pergunta() {
      const x = fila[0], certa = x.r[0], ops = EX.mistura(x.r); quadro('pergunta', `<h2 class="perg" style="margin:0">${h(x.p)}</h2><div class="ops">${ops.map(o => `<button class="op">${h(o)}</button>`).join('')}</div><div class="porque" hidden></div>`);
      voz(`${x.p} ${ops.join('. ')}.`); const b = $.querySelector('.bt');
      ao('.op', o => {
        if (!b.disabled) return; const ok = o.textContent === certa; soma();
        $.querySelectorAll('.op').forEach(k => { if (k.textContent === certa) { k.classList.add('certa'); k.insertAdjacentHTML('beforeend', OK); } else if (k === o) { k.classList.add('errada'); k.insertAdjacentHTML('beforeend', X); } else k.classList.add('apaga'); });
        fila.shift(); if (!x.volta) { total++; if (ok) acertos++; else erros.push({ p: x.p, m: o.textContent, c: certa }); } if (ok) feito++; else fila.push({ ...x, volta: true });
        const p = $.querySelector('.porque'), t = ok ? 'Isso mesmo!' : 'Ainda não.'; p.hidden = false; p.innerHTML = `<img src="elozinho/${ok ? 'oculos' : 'pensa'}.webp" alt=""><b>${t}</b>${h(x.e)}${ok ? '' : ' Essa pergunta volta no final.'}`; p.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        if (lendo) E.falar(`${t} ${x.e}`); setTimeout(() => { b.disabled = false; }, ok ? 500 : demo && q.get('rapido') ? 50 : 2600);
      });
      b.addEventListener('click', () => { soma(); if (fila.length) pergunta(); else fecha(); });
    }
    function fecha() {
      // Menos da metade de primeira: a aula recomeça, com calma. Isso evita passar só clicando.
      if (a.c.length && acertos / total < .5 && !a.revista) { a.revista = true; feito = 0; acertos = 0; total = 0; erros = []; fila = a.q.slice(); poe('capa', `${elozinho('pensa')}<h1>Vamos ver de novo?</h1><p class="p">Esta aula é mais difícil. Leia com calma e tente outra vez.</p><div class="fim"><button class="bt">Ver de novo</button></div>`); ao('.bt', () => cartao(0)); return; }
      const livre = E.terminou(JSON.stringify({ chave: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`, aula: a.id, titulo: a.n, tema: a.t, acertos, total, erros, segundos: Math.max(1, seg) }));
      const d = estado(), resto = Math.max(1, Math.ceil((meta - d.aula) / 60)), ponto = `Você acertou ${acertos} de ${total} de primeira.`;
      const [t, p, b1, b2] = livre ? ['Celular liberado', `${ponto} Agora são mais ${minutos(min(d.falta))} de diversão.`, d.app ? `Voltar para ${h(d.app)}` : 'Voltar', 'Fazer outra aula'] : pausa ? ['Aula concluída', `${ponto} ${resto === 1 ? 'Falta 1 minuto' : `Faltam ${minutos(resto)}`} de aula para o celular voltar.`, 'Próxima aula', ''] : ['Aula concluída', ponto, 'Fazer outra aula', 'Ir para o início'];
      poe('capa', `${elozinho(livre ? 'pisca' : 'senta')}<h1>${t}</h1><p class="p">${p}</p>${pausa ? `<div style="margin-top:22px">${lapis(livre ? 1 : d.aula / meta)}</div>` : ''}<div class="fim"><button class="bt">${b1}</button>${b2 ? `<button class="bt2">${b2}</button>` : ''}</div>`);
      $.firstChild.dataset.p = 'fim'; $.firstChild.dataset.m = d.motivo || ''; if (lendo) E.falar(`${t}. ${ponto}`);
      ao('.bt', () => (livre ? E.voltar() : comeca())); ao('.bt2', () => (livre ? comeca() : (tela = '', roteia(true))));
    }
    perguntas = a.q; fila = EX.mistura(perguntas); if (a.c.length) cartao(0); else pergunta();
  }

  /* ---------- Quem decide a tela ---------- */
  function roteia(entra) {
    const e = estado(), p = $.firstChild && $.firstChild.dataset ? $.firstChild.dataset.p : '';
    if (!e.ligado) { if (tela === 'ligar' && !e.codigo) return; if (daCrianca || e.codigo || demo) ligar(e); else if (tela !== 'dono') quem(); return; }
    // No meio da aula nada troca a tela, a não ser o pedido de PIN.
    if (!entra && e.motivo !== 'pin' && (tela === 'aula' || (p === 'fim' && (e.motivo || '') === $.firstChild.dataset.m))) return;
    if (e.motivo === 'pin') { if (tela !== 'pin' || entra) pin(); return; }
    if (e.motivo) { if (tela !== 'capa' || entra || p === 'fim' || $.dataset.m !== e.motivo) capa(e); $.dataset.m = e.motivo; return; }
    if (e.cobriu && tela === 'capa' && !entra) { E.voltar(); return; }
    if (!e.protecao && !(depoisLiga && !entra)) { if (tela !== 'proteger' && tela !== 'cinza') proteger(e); return; }
    inicio(e, entra || tela !== 'ini');
  }
  window.eloMudou = () => roteia(false);
  fetch('aulas.json').then(r => r.json()).then(j => { aulas = j.aulas; if (q.get('aula_id')) aulas = aulas.filter(a => a.id === q.get('aula_id')); }).catch(() => {}).finally(() => { roteia(true); setInterval(() => { if (!document.hidden && ['ini', 'capa', 'proteger'].includes(tela)) roteia(false); }, 4000); });
})();
