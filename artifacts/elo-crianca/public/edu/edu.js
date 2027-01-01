/* Tela da criança. Dentro do app fala com o Android pela ponte "Elo"; no navegador roda uma demonstração, sem bloquear nada. */
(function () {
  const $ = document.getElementById('t'), q = new URLSearchParams(location.search), demo = !window.Elo;
  const h = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const NOMES = { biblia: 'Bíblia', familia: 'Família', valores: 'Valores', emocoes: 'Emoções', dinheiro: 'Dinheiro', matematica: 'Matemática', portugues: 'Português', ciencias: 'Ciências', ingles: 'Inglês', logica: 'Raciocínio lógico', digital: 'Segurança digital', crescer: 'Crescer bem', conversa: 'Conversar', protecao: 'Proteção' };
  /* A turma: nome, objeto, jeito, o que a criança descobre com cada um e a cor do balão. */
  const ELOS = { leo: ['Léo', 'lápis', 'Criativo e comunicativo', 'Eba! Vamos pôr para fora o que a gente sente?', '#fff0b8'], malu: ['Malu', 'mochila', 'Carinhosa e protetora', 'Vem cá! Aqui sempre cabe mais um.', '#d3f6f3'], beto: ['Beto', 'livro', 'Curioso e perguntador', 'Por quê? Essa é a minha pergunta preferida!', '#dce9ff'], duda: ['Duda', 'borracha', 'Segura e determinada', 'Errei? Conserto. Não gostei? Digo não.', '#e6edf5'], cica: ['Ciça', 'laboratório', 'Inventiva e corajosa', 'E se a gente testar?', '#f0e0ff'], rafa: ['Rafa', 'maçã', 'Alegre e gentil', 'Tô com você!', '#ffe0e1'], dani: ['Dani', 'giz de cera', 'Corajosa e persistente', 'Mais uma vez!', '#ffe6cc'], lia: ['Lia', 'capelo', 'Sonhadora e inspiradora', 'Imagina só até onde você vai!', '#eadfff'], theo: ['Theo', 'calculadora', 'Organizado e responsável', 'Vamos contar antes de decidir?', '#e2f5d3'], gabi: ['Gabi', 'globo', 'Exploradora e inclusiva', 'Bom dia, mundo! Qual é o seu jeito?', '#d9efff'] };
  /* Quem comemora com a criança em cada matéria. */
  const DONO = { matematica: 'theo', logica: 'theo', dinheiro: 'theo', portugues: 'beto', ciencias: 'cica', ingles: 'gabi', digital: 'duda', familia: 'malu', valores: 'rafa', emocoes: 'leo', crescer: 'dani', conversa: 'leo', protecao: 'malu' };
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
  /* ---------- Vozes ----------
     Cada personagem tem a sua, gravada em som/. O código do arquivo sai da voz e do texto (o mesmo de store/tools/aulas/grava.py). Sem gravação, quem lê é a voz do celular. */
  /* Só números que cabem em 32 bits com sinal: no navegador embutido de alguns Androids, Math.imul erra com número maior, e a gravação não era achada. */
  const cod = t => { let a = -559038737, b = 0x41c6ce57; for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); a = Math.imul(a ^ c, -1640531535); b = Math.imul(b ^ c, 1597334677); } a = Math.imul(a ^ (a >>> 16), -2048144789) ^ Math.imul(b ^ (b >>> 13), -1028477387); b = Math.imul(b ^ (b >>> 16), -2048144789) ^ Math.imul(a ^ (a >>> 13), -1028477387); return (4294967296 * (2097151 & b) + (a >>> 0)).toString(16); };
  let vez = 0, som = null; const cala = () => { vez++; if (som) som.pause(); som = null; document.body.classList.remove('falando'); E.calar(); };
  const diz = async l => {
    cala(); const eu = vez;
    for (let i = 0; i < l.length; i++) {
      let foi = false;
      try {
        const r = await fetch(`som/${cod(l[i].join('|'))}.m4a`); if (eu !== vez) return;
        if (r.ok && !/text|html/.test(r.headers.get('content-type') || '')) { const u = URL.createObjectURL(await r.blob()); if (eu !== vez) return; const a = som = new Audio(u); document.body.classList.toggle('falando', l[i][0] !== 'narra'); await new Promise((ok, no) => { a.onended = ok; a.onerror = no; a.play().catch(no); }); URL.revokeObjectURL(u); foi = true; }
      } catch { /* sem gravação: segue com a voz do celular */ }
      if (eu !== vez) return; document.body.classList.remove('falando');
      if (!foi) { E.falar(l.slice(i).map(x => x[1]).join(' ')); return; }
    }
  };
  window.eloCala = cala; document.addEventListener('visibilitychange', () => { if (document.hidden) cala(); });

  const poe = (nome, html, entra = true) => { tela = nome; cala(); $.innerHTML = `<div class="t ${entra ? 'entra' : ''} ${nome}">${html}</div>`; };
  const ao = (sel, f) => $.querySelectorAll(sel).forEach(b => b.addEventListener('click', () => f(b)));
  const min = s => Math.max(1, Math.ceil(s / 60)), minutos = m => (m < 60 ? `${m} ${m === 1 ? 'minuto' : 'minutos'}` : `${Math.floor(m / 60)}h${m % 60 ? String(m % 60).padStart(2, '0') : ''}`);
  const tempo = s => { const m = Math.round(s / 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)}h${m % 60 ? String(m % 60).padStart(2, '0') : ''}`; };
  const lapis = p => `<div class="lapis" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(p * 100)}"><i style="width:${Math.max(3, Math.min(100, p * 100))}%"></i><b></b></div>`;

  /* ---------- De quem é o celular ---------- */
  // O mesmo aplicativo da loja serve para os dois lados.
  let daCrianca = false, depoisLiga = false;
  function quem() {
    poe('dono', `<h1>De quem é este celular?</h1><p class="p">O ELO Educação fica nos dois: no seu e no da criança.</p>${amigo('grupo')}<div class="fim"><button class="bt" data-a="pais">É meu, sou o responsável</button><button class="bt claro" data-a="filho">É da criança</button></div>`);
    ao('[data-a=pais]', () => E.pais()); ao('[data-a=filho]', () => { daCrianca = true; ligar(estado()); });
  }
  /* ---------- Ligar o aparelho ---------- */
  function ligar(e) {
    poe('ligar', `<h1>Ligar este celular</h1><p class="p">No celular dos pais, abra o ELO Educação e toque em Ligar o celular. Escreva aqui o código que aparecer.</p>
      <input class="cod" maxlength="6" placeholder="ABC123" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-label="Código de 6 letras e números" value="${h(e.codigo || '')}"><p class="erro" role="alert"></p>${amigo('grupo')}<div class="fim"><p class="p" style="margin:0 0 14px;font-size:15.5px">Ao ligar, os nomes dos aplicativos deste celular e o tempo de uso de cada um vão para a conta dos pais, para eles escolherem as regras.</p><button class="bt" disabled>Ligar</button></div>`);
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
    const r = e.regras, s = e.situacao, f = min(e.falta), fr = { aula: 'Hora de uma aula', limite: 'Por hoje, o tempo acabou', horario: `Os aplicativos abrem às ${r.inicio}`, pais: 'Seus pais pausaram o celular' }[s];
    poe('ini', `<h1>Oi${e.crianca ? `, ${h(e.crianca)}` : ''}</h1><p class="p">${s ? fr : 'Você pode usar os aplicativos por mais'}</p>
      ${amigo(s === 'aula' ? 'leo' : { limite: 'theo', horario: 'malu', pais: 'duda' }[s] || doDia())}<div class="resta">${s ? '' : `<strong>${f >= 100 ? tempo(e.falta) : f}${f >= 100 ? '' : '<small>min</small>'}</strong>${lapis(e.falta / (r.uso * 60))}`}<p class="hoje"><span>Uso hoje <b>${tempo(e.hoje)}</b></span>${r.limite ? `<span>Limite <b>${tempo(r.limite * 60)}</b></span>` : ''}</p></div>
      ${e.protecao ? '' : '<div class="aviso"><b>O bloqueio está desligado</b>Peça para um adulto ligar de novo.<br><button>Ligar</button></div>'}
      ${doElo(e).length ? `<div class="turma"><p>A turma dos Elos</p><div>${Object.keys(ELOS).filter(k => doElo(e, k).length).map(k => `<button data-k="${k}"><img src="turma/${k}.webp" alt="">${ELOS[k][0]}</button>`).join('')}</div></div>` : ''}
      <div class="fim"><button class="bt">${s === 'aula' ? 'Começar a aula' : 'Fazer uma aula'}</button></div>`, entra);
    ao('.turma button', b => umElo(b.dataset.k));
    ao('.aviso button', () => { depoisLiga = false; proteger(e); }); ao('.bt', () => comeca());
  }

  /** As histórias da turma para a idade, só nas matérias que os pais deixaram ligadas. */
  const doElo = (e, k) => aulas.filter(a => a.k && (!k || a.k === k) && a.f === e.regras.faixa && (!e.regras.temas.length || e.regras.temas.includes(a.t)));
  function umElo(k) {
    const e = estado(), [nome, , jeito, fala] = ELOS[k], vistas = new Set(e.feitas.map(x => x.aula)), l = doElo(e, k);
    poe('elo', `<div class="elz"><img src="turma/${k}.webp" alt=""></div><h1>${nome}</h1><p class="quem">${jeito}</p><p class="balao" style="--c:${ELOS[k][4]}">${fala}</p><div class="fim">${l.map((a, i) => `<button class="bt ${i ? 'claro' : ''}" data-i="${i}">${h(a.n)}${vistas.has(a.id) ? OK : ''}</button>`).join('')}<button class="bt2">Voltar</button></div>`);
    diz([[k, `Oi! Eu sou ${/^(leo|beto|theo)$/.test(k) ? 'o' : 'a'} ${nome}. ${fala}`]]);
    ao('[data-i]', b => { comeca(l[Number(b.dataset.i)]); }); ao('.bt2', () => { tela = ''; roteia(true); });
  }

  /* Cada momento tem um amigo da turma. No início, um por dia. */
  const amigo = k => `<div class="elz"><img src="turma/${k}.webp" alt=""></div>`, doDia = () => Object.keys(ELOS)[Math.floor((Date.now() - 108e5) / 864e5) % 10];

  /* ---------- Fechado ---------- */
  function capa(e) {
    const r = e.regras, falta = Math.max(1, Math.ceil((r.aula * 60 - e.aula) / 60)), app = e.app ? h(e.app) : 'O aplicativo';
    const [t, p] = { aula: ['Hora de aprender', e.aula ? `Você já começou. ${falta === 1 ? 'Falta' : 'Faltam'} ${minutos(falta)} de aula para o celular voltar.` : `${r.uso === 1 ? 'Foi' : 'Foram'} ${minutos(r.uso)} de uso. Agora é uma aula de ${minutos(r.aula)}, e o celular volta por mais ${minutos(r.uso)}.`], limite: ['Por hoje, chega de tela', 'O tempo de uso acabou. Amanhã tem mais.'], horario: ['Agora não é hora de tela', `Os aplicativos funcionam das ${r.inicio} às ${r.fim}.`], pais: ['Seus pais pausaram o celular', 'Quando eles liberarem, abre sozinho.'], fechado: [`${app} está fechado`, 'Seus pais escolheram deixar este aplicativo fechado.'] }[e.motivo];
    poe('capa', `${amigo(e.motivo === 'aula' ? (e.aula ? 'dani' : 'leo') : { limite: 'theo', horario: 'malu', pais: 'duda' }[e.motivo] || 'duda')}<h1>${t}</h1><p class="p">${p}</p><div class="fim"><button class="bt">${e.motivo === 'aula' ? (e.aula ? 'Continuar' : 'Começar') : 'Fazer uma aula'}</button><button class="bt2">Ir para o início do celular</button></div>`);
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
  function comeca(qual) {
    const e = estado(), a = qual || escolhe(e), f = e.regras.faixa, pausa = e.situacao === 'aula', meta = e.regras.aula * 60, ja = pausa ? e.aula : 0;
    let seg = 0, marco = Date.now(), perguntas = [], fila = [], acertos = 0, total = 0, erros = [];
    // Parada na mesma tela conta no máximo 45 segundos: deixar o celular de lado não vale como aula.
    const soma = () => { seg += Math.min(45, Math.round((Date.now() - marco) / 1000)); marco = Date.now(); };
    const passos = a.c.length + a.q.length; let feito = 0;
    const barra = () => (pausa ? Math.min(.97, (ja + seg) / meta) : feito / passos);
    const falaBt = () => `<button class="redondo ${lendo ? 'on' : ''}" aria-label="Ouvir">${SOM}</button>`;
    const quadro = (nome, corpo) => { poe('aula', `<div class="cab">${lapis(barra())}${falaBt()}</div><section class="folha f${f}"><div class="corpo">${corpo}</div><button class="bt" disabled>Continuar</button></section>`, false); $.firstChild.dataset.p = nome; marco = Date.now(); };
    const D = a.k || DONO[a.t] || 'narra', voz = l => { const b = $.querySelector('.redondo'); b.addEventListener('click', () => { lendo = !lendo; b.classList.toggle('on', lendo); if (lendo) diz(l); else cala(); }); if (lendo) diz(l); };

    // História sempre começa com as vozes da turma, e quem ainda não lê ouve tudo desde o começo. Um toque no som desliga.
    if (f === 0 || a.k) lendo = true;

    /** Cena da história: narração, fala de um Elo ou uma escolha. A escolha não vale ponto: a criança vê o que acontece. */
    function cena(i) {
      const x = a.c[i], quem = x.k || a.k, segue = () => { soma(); feito++; if (i + 1 < a.c.length) cartao(i + 1); else pergunta(); }, foto = k => `<div class="ator"><img src="turma/${k}.webp" alt=""></div>`, topo = i ? '' : `<p class="tema">${NOMES[a.t]}</p><h2>${h(a.n)}</h2>`;
      if (x.e) {
        const ops = EX.mistura(x.o); quadro('escolha', `<h2 class="perg" style="margin:0">${h(x.e)}</h2><div class="ops">${ops.map((o, n) => `<button class="op" data-n="${n}">${h(o[0])}</button>`).join('')}</div><p class="balao conta" style="--c:${ELOS[a.k][4]}" hidden></p>${foto(a.k)}`); voz([x.e, ...ops.map(o => `${o[0]}.`)].map(y => ['narra', y])); const b = $.querySelector('.bt');
        ao('.op', o => { if (!b.disabled || $.querySelector('.op.foi')) return; soma(); const r = ops[Number(o.dataset.n)]; $.querySelectorAll('.op').forEach(k => k.classList.add(k === o ? 'foi' : 'some')); const p = $.querySelector('.balao'); p.hidden = false; p.textContent = r[1]; if (r[1].length > 130) p.classList.add('longo'); $.querySelector('.ator').classList.add('depois'); p.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); if (lendo) diz([['narra', r[1]]]); setTimeout(() => { b.disabled = false; }, demo && q.get('rapido') ? 50 : Math.min(7000, 1000 + r[1].length * 34)); });
        b.addEventListener('click', segue); return;
      }
      const t = x.k ? x.f : x; quadro('cena', x.k ? `${topo}<p class="balao" style="--c:${ELOS[quem][4]}"><b>${ELOS[quem][0]}</b>${h(t)}</p>${foto(quem)}` : `${topo}<p class="texto ${t.length > 110 ? 'longo' : ''}">${h(t)}</p>${foto(quem)}`); voz([...(i ? [] : [['narra', `${a.n}.`]]), [x.k || 'narra', t]]);
      const b = $.querySelector('.bt'); setTimeout(() => { b.disabled = false; }, demo && q.get('rapido') ? 50 : Math.min(8000, 900 + t.length * 36)); b.addEventListener('click', segue);
    }
    function cartao(i) {
      if (a.k) { cena(i); return; }
      const t = a.c[i]; quadro('cartao', `<p class="tema">${NOMES[a.t]}</p><h2>${h(a.n)}</h2><p class="texto ${t.length > 150 ? 'longo' : ''}">${h(t)}</p>`); voz([...(i ? [] : [[D, `${a.n}.`]]), [D, t]]);
      const b = $.querySelector('.bt'), aqui = b; setTimeout(() => { aqui.disabled = false; }, demo && q.get('rapido') ? 50 : Math.min(9000, 1200 + t.length * 38));
      b.addEventListener('click', () => { soma(); feito++; if (i + 1 < a.c.length) cartao(i + 1); else pergunta(); });
    }
    function pergunta() {
      const x = fila[0], certa = x.r[0], ops = EX.mistura(x.r); quadro('pergunta', `<h2 class="perg" style="margin:0">${h(x.p)}</h2><div class="ops">${ops.map(o => `<button class="op">${h(o)}</button>`).join('')}</div><div class="porque" hidden></div>`);
      voz([[D, x.p], ...ops.map(o => [D, `${o}.`])]); const b = $.querySelector('.bt');
      ao('.op', o => {
        if (!b.disabled) return; const ok = o.textContent === certa; soma();
        $.querySelectorAll('.op').forEach(k => { if (k.textContent === certa) { k.classList.add('certa'); k.insertAdjacentHTML('beforeend', OK); } else if (k === o) { k.classList.add('errada'); k.insertAdjacentHTML('beforeend', X); } else k.classList.add('apaga'); });
        fila.shift(); if (!x.volta) { total++; if (ok) acertos++; else erros.push({ p: x.p, m: o.textContent, c: certa }); } if (ok) feito++; else fila.push({ ...x, volta: true });
        const p = $.querySelector('.porque'), t = ok ? 'Isso mesmo!' : 'Ainda não.'; p.hidden = false; p.innerHTML = `<img src="turma/${ok ? a.k || DONO[a.t] || 'rafa' : 'beto'}.webp" alt=""><b>${t}</b>${h(x.e)}${ok ? '' : ' Essa pergunta volta no final.'}`; p.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        if (lendo) diz([[D, t], [D, x.e], ...(ok ? [] : [[D, 'Essa pergunta volta no final.']])]); setTimeout(() => { b.disabled = false; }, ok ? 500 : demo && q.get('rapido') ? 50 : 2600);
      });
      b.addEventListener('click', () => { soma(); if (fila.length) pergunta(); else fecha(); });
    }
    function fecha() {
      // Menos da metade de primeira: a aula recomeça, com calma. Isso evita passar só clicando.
      if (a.c.length && acertos / total < .5 && !a.revista) { a.revista = true; feito = 0; acertos = 0; total = 0; erros = []; fila = a.q.slice(); poe('capa', `${amigo('beto')}<h1>Vamos ver de novo?</h1><p class="p">Esta aula é mais difícil. Leia com calma e tente outra vez.</p><div class="fim"><button class="bt">Ver de novo</button></div>`); ao('.bt', () => cartao(0)); return; }
      const livre = E.terminou(JSON.stringify({ chave: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`, aula: a.id, titulo: a.n, tema: a.t, acertos, total, erros, segundos: Math.max(1, seg) }));
      const d = estado(), resto = Math.max(1, Math.ceil((meta - d.aula) / 60)), ponto = `Você acertou ${acertos} de ${total} de primeira.`;
      const [t, p, b1, b2] = livre ? ['Celular liberado', `${ponto} Você tem mais ${minutos(min(d.falta))}.`, d.app ? `Voltar para ${h(d.app)}` : 'Voltar', 'Fazer outra aula'] : pausa ? ['Aula concluída', `${ponto} ${resto === 1 ? 'Falta 1 minuto' : `Faltam ${minutos(resto)}`} de aula para o celular voltar.`, 'Próxima aula', ''] : ['Aula concluída', ponto, 'Fazer outra aula', 'Ir para o início'];
      poe('capa', `${amigo(a.k || DONO[a.t] || 'rafa')}<h1>${t}</h1><p class="p">${p}</p>${pausa ? `<div style="margin-top:22px">${lapis(livre ? 1 : d.aula / meta)}</div>` : ''}<div class="fim"><button class="bt">${b1}</button>${b2 ? `<button class="bt2">${b2}</button>` : ''}</div>`);
      $.firstChild.dataset.p = 'fim'; $.firstChild.dataset.m = d.motivo || ''; if (lendo) diz([['narra', `${t}.`], ['narra', ponto]]);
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
    if (tela === 'elo' && !entra) return;
    inicio(e, entra || tela !== 'ini');
  }
  window.eloMudou = () => roteia(false);
  fetch('aulas.json').then(r => r.json()).then(j => { aulas = j.aulas; if (q.get('aula_id')) aulas = aulas.filter(a => a.id === q.get('aula_id')); }).catch(() => {}).finally(() => { roteia(true); setInterval(() => { if (!document.hidden && ['ini', 'capa', 'proteger'].includes(tela)) roteia(false); }, 4000); });
})();
