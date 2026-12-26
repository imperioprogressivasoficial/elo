import { EventEmitter } from "node:events";
import type { Request, Response } from "express";

/** Posição da van no instante em que o GPS do motorista chega. */
export type Posicao = { vanId: number; code: string; lat: number; lng: number; heading: number | null; speed: number | null; locationAt: string; /** Ainda na garagem: só o motorista e a empresa dele recebem a posição. */ garagem?: boolean };

const canal = new EventEmitter();
canal.setMaxListeners(0);
export const emitePosicao = (p: Posicao) => canal.emit("van", p);
/** Algo mudou para esta pessoa (embarque, aviso novo): o app aberto busca na hora. */
export const emiteMudanca = (userId: number) => canal.emit("pessoa", userId);

/** Conexão aberta com o app: o servidor empurra a posição, sem o app ficar perguntando. */
export async function abreVivo(req: Request, res: Response, quais: () => Promise<number[]>, userId?: number, garagem = false) {
  let vans = new Set(await quais());
  if (req.destroyed || res.destroyed) return; // o app saiu enquanto a lista era montada
  res.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" });
  const manda = (nome: string, dado: unknown) => { if (!res.writableEnded && res.writableLength < 65_536) res.write(`event: ${nome}\ndata: ${JSON.stringify(dado)}\n\n`); };
  res.write("retry: 2000\n\n"); manda("pronto", {});
  const renova = () => { quais().then((v) => { vans = new Set(v); }).catch(() => undefined); };
  const van = (p: Posicao) => { if (vans.has(p.vanId) && (garagem || !p.garagem)) { const { vanId, garagem: _g, ...resto } = p; manda("van", { id: vanId, ...resto }); } };
  const pessoa = (id: number) => { if (id === userId) { manda("muda", {}); renova(); } };
  canal.on("van", van); canal.on("pessoa", pessoa);
  const pulso = setInterval(() => { if (!res.writableEnded) res.write(": oi\n\n"); }, 20_000), troca = setInterval(renova, 30_000);
  const fim = () => { clearInterval(pulso); clearInterval(troca); canal.off("van", van); canal.off("pessoa", pessoa); };
  req.on("close", fim); res.on("error", fim);
}
