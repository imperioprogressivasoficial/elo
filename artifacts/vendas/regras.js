/* Percentuais da comissão vêm do painel do administrador: mudou lá, muda aqui. */
(function(){
  var set=function(r){
    window.ELO_REGRAS=r;
    document.querySelectorAll('[data-pct]').forEach(function(e){var v=r[e.dataset.pct];if(v!=null)e.textContent=v+'%'});
    document.querySelectorAll('[data-empata]').forEach(function(e){if(r.motorista>0)e.textContent=Math.ceil(4900/(23990/12*r.motorista/100))});
    document.dispatchEvent(new Event('regras'));
  };
  fetch('/api/parceiros/regras').then(function(r){return r.ok?r.json():null}).then(function(r){if(r)set(r)}).catch(function(){});
  /* Convite da escola (?escola=CODIGO) segue até o cadastro da empresa. */
  var e=(new URLSearchParams(location.search).get('escola')||'').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,6);
  if(e)document.querySelectorAll('a[href^="/painel?criar=empresa"]').forEach(function(a){a.href='/painel?criar=empresa&escola='+e});
})();
