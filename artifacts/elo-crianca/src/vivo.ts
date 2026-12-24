/** Tempo real: o servidor empurra a posição da van assim que o GPS do motorista chega. Uma conexão só por tela aberta. */
export type Posicao = { id: number; code: string; lat: number; lng: number; heading: number | null; speed: number | null; locationAt: string };
type Ouvinte = { van?: (p: Posicao) => void; muda?: () => void };

function canal(url: string) {
  const ouvintes = new Set<Ouvinte>(); let fonte: EventSource | null = null, ouvido = 0;
  const fecha = () => { fonte?.close(); fonte = null; };
  const abre = () => {
    if (fonte || document.hidden || !ouvintes.size || !('EventSource' in window)) return;
    const f = new EventSource(url, { withCredentials: true }); fonte = f;
    f.addEventListener('van', e => { ouvido = Date.now(); const p = JSON.parse((e as MessageEvent).data) as Posicao; ouvintes.forEach(o => o.van?.(p)); });
    f.addEventListener('muda', () => ouvintes.forEach(o => o.muda?.()));
    // Queda de rede: o navegador tenta de novo sozinho. Se ele desistir, abre outra.
    f.onerror = () => { if (f.readyState === EventSource.CLOSED && fonte === f) { fonte = null; window.setTimeout(abre, 5000); } };
  };
  const tela = () => { if (document.hidden) fecha(); else { abre(); ouvintes.forEach(o => o.muda?.()); } };
  return {
    /** Recebendo posições agora mesmo. */
    ligado: () => !!fonte && Date.now() - ouvido < 6000,
    ouve(o: Ouvinte) {
      if (!ouvintes.size) document.addEventListener('visibilitychange', tela);
      ouvintes.add(o); abre();
      return () => { ouvintes.delete(o); if (!ouvintes.size) { document.removeEventListener('visibilitychange', tela); fecha(); } };
    },
  };
}
export const vivoFamilia = canal('/api/vivo');
export const vivoPainel = canal('/api/painel/vivo');
