/** De onde a pessoa veio: a página de vendas guarda na chegada e o cadastro manda junto. */
export const origem = () => { try { return new URLSearchParams(location.search).get('utm_source') || localStorage.getItem('elo.origem') || undefined; } catch { return undefined; } };
const FEITO = 'elo.instalou';
/** Conta uma vez por aparelho quando o app abre instalado. Sem nome nem conta: só o tipo do app e do celular. */
export function contaInstalacao() {
  const manda = () => { try {
    const app = document.documentElement.dataset.app || 'pais', chave = `${FEITO}.${app}`; if (localStorage.getItem(chave)) return;
    const u = navigator.userAgent, sistema = /android/i.test(u) ? 'android' : /iphone|ipad|ipod/i.test(u) || (/mac/i.test(u) && navigator.maxTouchPoints > 1) ? 'ios' : 'computador';
    fetch('/api/instalou', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ app, sistema, aparelho: crypto.randomUUID() }) }).then(r => { if (r.ok) localStorage.setItem(chave, '1'); }).catch(() => undefined);
  } catch { /* modo privado */ } };
  if (matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone) manda();
  window.addEventListener('appinstalled', manda);
}
