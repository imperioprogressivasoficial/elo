/** Tira a tela de abertura do index.html quando já há o que mostrar. */
export const pronto = () => (window as unknown as { __eloPronto?: () => void }).__eloPronto?.();

/** Saída da conta: a logo cobre a tela com suavidade, o app troca por trás e a tela de entrada aparece. */
export async function saida(troca: () => Promise<void>) {
  const tela = document.createElement('div'); tela.id = 'abre'; tela.className = 'sai'; tela.setAttribute('aria-hidden', 'true');
  tela.innerHTML = '<div><span class="l"><img src="/brand/elo-simbolo.svg" alt="" height="38"><img src="/brand/elo-nome.svg" alt="" height="28"></span></div>';
  document.getElementById('abre')?.remove(); document.body.append(tela);
  const espera = (ms: number) => new Promise(r => setTimeout(r, ms));
  try { await espera(340); await Promise.all([troca(), espera(620)]); } finally { tela.classList.add('vai'); setTimeout(() => tela.remove(), 420); }
}
