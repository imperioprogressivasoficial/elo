/** Memória do navegador sem susto: com o armazenamento bloqueado, o app segue sem lembrar em vez de parar. */
const de = (s: 'local' | 'sessao') => (s === 'local' ? window.localStorage : window.sessionStorage);
export const lembra = (k: string, s: 'local' | 'sessao' = 'local') => { try { return de(s).getItem(k); } catch { return null; } };
export const esquece = (k: string, s: 'local' | 'sessao' = 'local') => { try { de(s).removeItem(k); } catch { /* bloqueado */ } };
export const guarda = (k: string, v: string, s: 'local' | 'sessao' = 'local') => { try { de(s).setItem(k, v); } catch { /* bloqueado ou sem espaço */ } };
