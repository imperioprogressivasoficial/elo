import { Falar } from '@/falar';
import { getGetCurrentUserQueryKey, useGetCurrentUser } from '@workspace/api-client-react';
import { Link } from 'wouter';
import { Banners } from '@/banners';
import { Obj, ObjLink, type Objeto } from '@/objetos';
import { PageHeader } from '@/components/elo-ui';

type Item = [Objeto, string, string];
const TRANSPORTE: Item[] = [['mapa', '/trajeto', 'Mapa'], ['historico', '/rotina', 'Histórico'], ['enderecos', '/enderecos', 'Lugares'], ['embarque', '/embarque', 'Embarque']];
const FAMILIA: Item[] = [['documentos', '/documentos', 'Documentos'], ['pessoas', '/pessoas', 'Pessoas'], ['ajuda', '/ajuda', 'Ajuda'], ['indique', '/indique', 'Indique']];
const CUIDADOR = ['mapa', 'historico'];
const Grande = ({ nome, href, label }: { nome: Objeto; href: string; label: string }) => <Link href={href} className="grande" data-testid={`opcao-${nome}`}>{label}<Obj nome={nome} /></Link>;
const Grupo = ({ titulo, itens }: { titulo: string; itens: Item[] }) => <section><h2 className="mb-3 text-[18px] font-bold tracking-[-.025em]">{titulo}</h2><div className="objs">{itens.map(([nome, href, label]) => <ObjLink key={nome} nome={nome} href={href} label={label} test={`opcao-${nome}`} />)}</div></section>;

export function OpcoesPage() {
  const { data: me } = useGetCurrentUser({ query: { queryKey: getGetCurrentUserQueryKey(), retry: false } });
  const cuidador = me?.role === 'caregiver';
  return <div className="max-w-4xl" data-testid="opcoes"><h1 className="mb-5 text-[30px] font-bold leading-none tracking-[-.04em]">Opções</h1>
    <div className="space-y-8"><div className={cuidador ? '' : 'dois'}><Grande nome="criancas" href="/criancas" label="Crianças" />{!cuidador && <Grande nome="plano" href="/plano" label="Plano" />}</div>
      <Grupo titulo="Transporte" itens={cuidador ? TRANSPORTE.filter(i => CUIDADOR.includes(i[0])) : TRANSPORTE} />
      {!cuidador && <><Banners quais={['mapa', 'pessoas', 'indique']} /><Grupo titulo="Família" itens={FAMILIA} /></>}</div>
  </div>;
}

const AJUDA: [string, string][] = [
  ['Como sei que meu filho embarcou?', 'Quando seu filho entra no transporte, o motorista arrasta para o lado no app dele e o aviso chega no seu celular na hora. Na descida é a mesma coisa.'],
  ['Precisa comprar algum aparelho?', 'Não. Funciona no seu celular e no do motorista. A criança não usa nada.'],
  ['O mapa está vazio', 'O mapa mostra a van só durante o trajeto, quando o motorista inicia a rota. Se ele está rodando e nada aparece, confira com ele se o app está aberto.'],
  ['Como conecto a van?', 'Peça o convite ao motorista. Ele manda um link pelo WhatsApp, e ao tocar nele seu filho já fica conectado. Se preferir digitar, abra Mapa, escolha a criança e coloque o código de 6 letras.'],
  ['As notificações não chegam', 'Abra Conta e depois Notificações. No iPhone é preciso adicionar o ELO à Tela de Início e abrir pelo ícone.'],
  ['Hoje ele não vai para a escola', 'No Início, toque em "Hoje não vai". O motorista vê na lista dele e não precisa parar na sua casa.'],
  ['Quero que o pai ou a avó também acompanhe', 'Abra Pessoas e crie um acesso. Cada um entra com o próprio e-mail e senha.'],
  ['Como cancelo a assinatura?', 'Pelo e-mail que chegou na compra, em gerenciar assinatura. Excluir a conta do app não cancela a cobrança sozinha.'],
];
export function AjudaPage() {
  return <div className="max-w-2xl"><PageHeader title="Ajuda" /><section className="mb-8"><h2 className="mb-3 text-[19px] font-bold tracking-[-.02em]">Falar com o ELO</h2><Falar url="/ajuda" /></section><h2 className="text-[19px] font-bold tracking-[-.02em]">Perguntas comuns</h2><div className="divide-y divide-foreground/10">{AJUDA.map(([p, r]) => <details key={p} className="ajuda py-4"><summary className="flex cursor-pointer items-center justify-between gap-4 text-[17px] font-semibold tracking-[-.015em]">{p}<span aria-hidden="true" className="mais" /></summary><p className="mt-2.5 text-[16px] leading-relaxed text-foreground/80">{r}</p></details>)}</div></div>;
}
