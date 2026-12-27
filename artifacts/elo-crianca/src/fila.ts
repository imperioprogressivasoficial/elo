/**
 * Leituras de pulseira: primeiro ficam guardadas no celular, com a hora, e só depois são enviadas, sempre na ordem.
 * Sinal fraco, página fechada no meio ou servidor reiniciando não perdem leitura nem trocam embarque por desembarque.
 */
type Item = { id?: string; at: string };
export type Fim<R> = { tipo: 'ok'; r: R } | { tipo: 'guardada'; hora: string } | { tipo: 'recusada'; erro: Error & { motivo?: string } };
export type Recusa = { dia?: string; hora: string; motivo: string };
/** `fica`: o erro não é da leitura (sem internet, servidor fora, celular sem acesso) e ela continua guardada. `acesso`: a pessoa precisa saber já. */
type Regras<T, R> = { manda: (item: T, sinal: AbortSignal) => Promise<R>; fica: (e: unknown) => boolean; acesso?: (e: unknown) => boolean; prazo?: number };

const hora = (d: Date) => d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const chaveDe = (i: Item) => i.id ?? i.at;
/** O pedido que não responde não segura os outros. */
export const comPrazo = (ms: number) => { const c = new AbortController(); window.setTimeout(() => c.abort(), ms); return c.signal; };

export function criaFila<T extends object, R>(onde: string, regras: () => Regras<T & Item, R>) {
  type I = T & Item;
  let memoria: string | null = null, rodando: Promise<boolean> | null = null; // memoria: navegador com o armazenamento bloqueado
  const espera = new Map<string, (f: Fim<R>) => void>(), ouvem = new Set<() => void>();
  const avisa = () => ouvem.forEach(f => f());
  // A página da pulseira pode ter guardado uma leitura em outra aba.
  window.addEventListener('storage', e => { if (e.key?.startsWith(onde)) avisa(); });
  const pega = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
  const le = (): I[] => { try { return JSON.parse(memoria ?? pega(onde) ?? '[]') as I[]; } catch { return []; } };
  const grava = (q: I[]) => { const v = JSON.stringify(q); try { localStorage.setItem(onde, v); memoria = null; } catch { memoria = v; } avisa(); };
  const hoje = () => new Date().toLocaleDateString('sv');
  // O aviso de leitura recusada vale para o dia dela: de manhã ninguém precisa ver o de ontem.
  const recusas = (): Recusa[] => { try { return (JSON.parse(pega(`${onde}.nao`) ?? '[]') as Recusa[]).filter(r => !r.dia || r.dia === hoje()); } catch { return []; } };
  const anota = (r: Recusa[]) => { try { localStorage.setItem(`${onde}.nao`, JSON.stringify(r.slice(-20))); } catch { /* bloqueado */ } avisa(); };
  const solta = (f: (id: string) => Fim<R>) => { const quem = [...espera]; espera.clear(); quem.forEach(([id, ok]) => ok(f(id))); };

  /** Manda tudo o que está guardado. Devolve `true` quando não sobrou nada. */
  const envia = (): Promise<boolean> => (rodando ??= roda());
  async function roda(): Promise<boolean> {
    await null;
    try {
      for (let item = le()[0]; item; item = le()[0]) {
        const { manda, fica, acesso, prazo = 7000 } = regras(), id = chaveDe(item); let fim: Fim<R>;
        try { fim = { tipo: 'ok', r: await manda(item, comPrazo(prazo)) }; }
        catch (e) {
          if (fica(e)) { avisa(); const at = hora(new Date(item.at)); solta(() => (acesso?.(e) ? { tipo: 'recusada', erro: e as Error } : { tipo: 'guardada', hora: at })); return false; }
          fim = { tipo: 'recusada', erro: e as Error & { motivo?: string } };
        }
        // Lê de novo: enquanto enviava, outra leitura pode ter entrado.
        grava(le().filter(x => chaveDe(x) !== id));
        const quem = espera.get(id); espera.delete(id);
        if (quem) quem(fim); else if (fim.tipo === 'recusada') anota([...recusas(), { dia: hoje(), hora: hora(new Date(item.at)), motivo: fim.erro.message }]);
      }
      return true;
    } finally { rodando = null; }
  }
  /** Guarda e tenta enviar. Sem resposta a tempo, a pessoa segue: a leitura já está a salvo. */
  function entra(dados: T): Promise<Fim<R>> {
    const agora = new Date(), id = `${agora.getTime()}-${Math.random().toString(36).slice(2, 7)}`;
    grava([...le(), { ...dados, id, at: agora.toISOString() } as I]);
    return new Promise(ok => {
      const t = window.setTimeout(() => { if (espera.delete(id)) ok({ tipo: 'guardada', hora: hora(agora) }); }, (regras().prazo ?? 7000) + 500);
      espera.set(id, f => { window.clearTimeout(t); ok(f); });
      void envia();
    });
  }
  return { entra, envia, quantas: () => le().length, recusas, esqueceRecusas: () => anota([]), ouve: (f: () => void) => { ouvem.add(f); return () => { ouvem.delete(f); }; } };
}
