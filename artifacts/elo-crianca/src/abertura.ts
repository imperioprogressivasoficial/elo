/** Tira a tela de abertura do index.html quando já há o que mostrar. */
export const pronto = () => (window as unknown as { __eloPronto?: () => void }).__eloPronto?.();
