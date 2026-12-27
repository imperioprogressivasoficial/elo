import { useEffect, useState } from 'react';
import { BellRing, Check, MapPinned, Watch } from 'lucide-react';
import { useLocation, useParams } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { getGetCurrentUserQueryKey, getListChildrenQueryKey, useGetCurrentUser, useListChildren } from '@workspace/api-client-react';
import { Button, Logo } from '@/components/elo-ui';
import { esqueceConvite, guardaConvite, segueConvite, type Convite } from '@/convite-dados';
import { marcarVisto } from '@/inicio';
import { NotaMedia } from '@/nota';
import { real } from '@/plano';
import { SeloConta } from '@/selo';
import { tocar } from '@/som';
import { api, esquecerViagens, Face, kidName, type Kid } from '@/trajeto';
import { fala, pintado } from '@/veiculo';
import '@/convite.css';

type Ligado = Record<number, { code: string; driverName: string } | null>;
const junta = (n: string[]) => (n.length > 1 ? `${n.slice(0, -1).join(', ')} e ${n[n.length - 1]}` : n[0] ?? '');

/** A família toca no link do motorista e cai aqui: vê quem é, e com um toque o filho fica conectado. */
export function ConvitePage() {
  const { code = '' } = useParams<{ code: string }>(), [, go] = useLocation(), qc = useQueryClient();
  const [c, setC] = useState<Convite | null>(null), [falha, setFalha] = useState<'' | 'nao' | 'rede'>(''), [vez, setVez] = useState(0);
  const { data: user, isPending } = useGetCurrentUser({ query: { queryKey: getGetCurrentUserQueryKey(), retry: false } });
  const pais = !!user && user.role !== 'caregiver', { data } = useListChildren({ query: { queryKey: getListChildrenQueryKey(), enabled: pais } }), kids = data as Kid[] | undefined;
  const [ligado, setLigado] = useState<Ligado | null>(null), [quem, setQuem] = useState<number[]>([]), [busy, setBusy] = useState(false), [erro, setErro] = useState(''), [feito, setFeito] = useState<Kid[] | null>(null), [semPulseira, setSemPulseira] = useState(false), [deNovo, setDeNovo] = useState(0);
  useEffect(() => { api<Convite>(`/convite/${code}`).then(r => { setC(r); setFalha(''); guardaConvite(r); document.title = `${r.motorista} · ELO`; }).catch(e => setFalha((e as { status?: number }).status === 404 ? 'nao' : 'rede')); }, [code, vez]);
  useEffect(() => { if (falha !== 'rede') return; const t = window.setTimeout(() => setVez(n => n + 1), 4000); return () => clearTimeout(t); }, [falha, vez]);
  useEffect(() => {
    if (!kids || !c) return; let vivo = true, t = 0;
    void Promise.all(kids.map(k => api<{ van: { code: string; driverName: string } | null }>(`/children/${k.id}/van`).then(r => [k.id, r.van] as const)))
      .then(r => { if (!vivo) return; const l = Object.fromEntries(r); setLigado(l); setQuem(kids.filter(k => !l[k.id]).map(k => k.id)); })
      // Sem saber o transporte de agora, a tela não oferece a troca: tenta de novo.
      .catch(() => { if (vivo) t = window.setTimeout(() => setDeNovo(n => n + 1), 3000); });
    return () => { vivo = false; clearTimeout(t); };
  }, [kids, c, deNovo]);

  if (falha === 'nao') return <Fora><h1 className="brand-font">Este convite não vale mais</h1><p>Peça ao motorista para mandar o link de novo.</p><Button className="cv-bt" onClick={() => go('/')}>Abrir o ELO</Button></Fora>;
  if (!c) return <Fora>{falha === 'rede' ? <p role="status">Sem internet. Tentando de novo…</p> : <span className="cv-gira" aria-label="Carregando" />}</Fora>;

  const nome = c.motorista.trim().split(/\s+/)[0], faltam = kids && ligado ? kids.filter(k => ligado[k.id]?.code !== c.code) : null, carrega = isPending || (pais && !faltam);
  const conectar = async () => {
    setBusy(true); setErro('');
    try {
      const escolhidos = (kids ?? []).filter(k => quem.includes(k.id));
      for (const k of escolhidos) await api(`/children/${k.id}/van`, { method: 'PUT', body: JSON.stringify({ code: c.code }) });
      esqueceConvite(); esquecerViagens(); void qc.invalidateQueries(); tocar('sucesso'); setFeito(escolhidos); window.scrollTo(0, 0);
      api<{ aCaminho?: number; children: { id: number; state: string }[] }>('/plano').then(p => setSemPulseira(p.children.some(x => quem.includes(x.id) && x.state === 'sem') && p.children.filter(x => x.state === 'sem').length > (p.aCaminho ?? 0))).catch(() => undefined);
    } catch (e) { setErro((e as Error).message); } finally { setBusy(false); }
  };
  const sai = (para: string) => () => { segueConvite(); marcarVisto(); tocar('toque'); go(para); };

  return <div className="cv" data-testid="convite">
    <header className="cv-topo"><div className="cv-marca"><Logo semLink light /></div>
      <div className="cv-cena" aria-hidden="true"><span className="cv-rua" /><img className="cv-veic" data-tipo={c.tipo} src={`/avisos/${pintado(c.tipo, c.cor)}.webp`} alt="" /></div></header>
    <main className="cv-corpo">
      <div className="cv-quem"><span className="cv-rosto">{c.foto ? <img src={c.foto} alt={`Foto de ${c.motorista}`} /> : nome.slice(0, 1)}</span>
        <div className="min-w-0"><b>{c.motorista}</b><small>{[c.empresa, c.modelo || fala(c.tipo).nome].filter(Boolean).join(' · ')}</small></div>{c.placa && <span className="placa">{c.placa}</span>}</div>
      <div className="cv-selos"><SeloConta ok={c.verificado} analise={c.analise} />{c.nota && <NotaMedia nota={c.nota} />}</div>

      {feito ? <section data-testid="convite-pronto"><h1 className="brand-font">Pronto, tudo conectado</h1><p>{junta(feito.map(kidName))} {feito.length > 1 ? 'aparecem' : 'aparece'} agora na lista de {nome}. Quando o trajeto começar, você recebe o aviso.</p>
        {semPulseira ? <><Preco c={c} /><a className="cv-bt principal" href={`/vendas/carrinho${c.ref ? `?ref=${c.ref}` : ''}`} data-testid="convite-pedir">Pedir a pulseira</a><button className="cv-bt" onClick={() => go('/trajeto')} data-testid="convite-mapa">Abrir o mapa</button></> : <button className="cv-bt principal" onClick={() => go('/trajeto')} data-testid="convite-mapa">Abrir o mapa</button>}</section>
      : carrega ? <div className="skeleton mt-6 h-56 rounded-[24px]" />
      : !user ? <section><h1 className="brand-font">Acompanhe seu filho com {nome}</h1>
        <ul className="cv-lista"><li><BellRing /><span>Aviso no celular quando ele embarca e quando desce</span></li><li><MapPinned /><span>{fala(c.tipo).O} no mapa, com o tempo que falta até a sua parada</span></li><li><Watch /><span>A pulseira dele registra tudo, sem bateria</span></li></ul>
        <Preco c={c} /><button className="cv-bt principal" onClick={sai('/cadastro')} data-testid="convite-criar">Criar minha conta</button><button className="cv-bt" onClick={sai(`/login?volta=${encodeURIComponent(`/convite/${c.code}`)}`)} data-testid="convite-entrar">Já tenho conta</button></section>
      : !pais ? <section><h1 className="brand-font">Peça ao responsável</h1><p>Só o pai, a mãe ou o responsável pela conta pode conectar a criança ao transporte. Mande este link para essa pessoa.</p><button className="cv-bt" onClick={() => go('/')}>Abrir o ELO</button></section>
      : !kids?.length ? <section><h1 className="brand-font">Agora, cadastre seu filho</h1><p>{nome} já fica como transporte dele. Você não precisa digitar nenhum código.</p><button className="cv-bt principal" onClick={() => { marcarVisto(); go('/onboarding'); }} data-testid="convite-cadastrar">Cadastrar meu filho</button></section>
      : !faltam!.length ? <section data-testid="convite-ja"><h1 className="brand-font">Vocês já estão conectados</h1><p>{junta(kids.map(kidName))} {kids.length > 1 ? 'vão' : 'vai'} com {nome}.</p><button className="cv-bt principal" onClick={() => { esqueceConvite(); go('/trajeto'); }}>Abrir o mapa</button></section>
      : <section><h1 className="brand-font">Quem vai com {nome}?</h1>
        <div className="cv-kids" role="group" aria-label="Crianças">{faltam!.map(k => { const on = quem.includes(k.id), outro = ligado?.[k.id]; return <button key={k.id} type="button" role="checkbox" aria-checked={on} onClick={() => { tocar('toque'); setErro(''); setQuem(q => (on ? q.filter(i => i !== k.id) : [...q, k.id])); }} data-testid={`convite-kid-${k.id}`}><Face kid={k} size={52} /><span><b>{kidName(k)}</b>{outro && <small>Hoje vai com {outro.driverName}. Marque para trocar.</small>}</span><i>{on && <Check size={17} strokeWidth={3} />}</i></button>; })}</div>
        {erro && <p className="cv-erro" role="alert">{erro}</p>}<button className="cv-bt principal" disabled={!quem.length || busy} onClick={() => void conectar()} data-testid="convite-conectar">{busy ? 'Conectando…' : quem.length ? `Conectar ${junta(faltam!.filter(k => quem.includes(k.id)).map(kidName))}` : 'Escolha a criança'}</button><button className="cv-bt" onClick={() => { esqueceConvite(); go('/'); }}>Agora não</button></section>}
    </main>
  </div>;
}
const Preco = ({ c }: { c: Convite }) => <p className="cv-preco"><b>{real(c.precos.primeiro)}</b> no primeiro mês de cada criança, com a pulseira e o frete. Depois, <b>{real(c.precos.mensal)}</b> por mês.</p>;
const Fora = ({ children }: { children: React.ReactNode }) => <div className="cv cv-fora"><Logo semLink />{children}</div>;
