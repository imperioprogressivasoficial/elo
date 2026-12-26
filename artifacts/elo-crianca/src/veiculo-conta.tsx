import { useState } from 'react';
import { BusFront, Check, FileText, IdCard } from 'lucide-react';
import { Field } from '@/components/elo-ui';
import { Passos, useFotos } from '@/identidade';
import { tocar } from '@/som';
import { api } from '@/trajeto';
import { EscolheVeiculo, fala, type Veiculo } from '@/veiculo';

export type EstadoVeiculo = { status: 'nova' | 'analise' | 'aprovado' | 'recusado'; desde: string | null; motivo: string | null; prazo?: string | null; empresa: boolean; foto: string | null; dados: { tipo: Veiculo; plate: string; model: string; cor: string; ano: number | null; lugares: number | null } };
export const CORES: [string, string][] = [['Branco', '#f7f8f8'], ['Prata', '#c3c8cb'], ['Cinza', '#73797d'], ['Preto', '#151718'], ['Amarelo', '#f7c21b'], ['Azul', '#2258b8'], ['Vermelho', '#c62828'], ['Verde', '#2e7d4f']];
/** As cores do veículo: a escolhida aparece no mapa, nos avisos e no convite. */
export const Cores = ({ valor, onMuda }: { valor: string; onMuda: (c: string) => void }) => <fieldset className="vc-cor"><legend>Cor</legend><div role="radiogroup" aria-label="Cor">{CORES.map(([n, c]) => <button key={n} type="button" role="radio" aria-checked={valor === n} aria-label={n} onClick={() => { tocar('toque'); onMuda(n); }} data-testid={`cor-${n}`}><i style={{ background: c }}>{valor === n && <Check size={18} strokeWidth={3.4} color={['Branco', 'Prata', 'Amarelo'].includes(n) ? '#0b1f1e' : '#fff'} />}</i><span>{n}</span></button>)}</div></fieldset>;
const LUGARES: Record<Veiculo, number> = { van: 16, carro: 5, onibus: 44 }, so = (v: string) => v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 7);

/** Cadastro do veículo: dados, foto com a placa e os papéis. Vale para van, carro e ônibus. */
export function EnvioVeiculo({ code, estado, onClose, onFeito }: { code: string; estado: EstadoVeiculo; onClose: () => void; onFeito: () => void }) {
  const d = estado.dados, base = `/driver/${code}`, [passo, setPasso] = useState(0), [erro, setErro] = useState(''), [busy, setBusy] = useState(false), [aceite, setAceite] = useState(false), [tipo, setTipo] = useState<Veiculo>(d.tipo);
  const [f, setF] = useState({ model: d.model, plate: so(d.plate), ano: d.ano ? String(d.ano) : '', cor: d.cor, lugares: d.lugares ? String(d.lugares) : '' }), fotos = useFotos<'foto' | 'documento' | 'autorizacao'>(base, setErro), x = fotos.f, v = fala(tipo);
  const campo = (k: 'model' | 'plate' | 'ano' | 'lugares', label: string, p: Omit<React.ComponentProps<typeof Field>, 'label'> = {}) => <Field label={label} value={f[k]} onChange={e => setF({ ...f, [k]: k === 'plate' ? so(e.target.value) : k === 'model' ? e.target.value : e.target.value.replace(/\D/g, '') })} data-testid={`veiculo-${k}`} {...p} />;
  const ok = [f.model.trim().length > 1 && f.plate.length === 7 && f.ano.length === 4 && !!f.cor && +f.lugares > 1, !!x.foto?.path, !!x.documento?.path && (!x.autorizacao || !!x.autorizacao.path) && aceite][passo];
  const segue = async () => {
    if (passo < 2) { setErro(''); setPasso(passo + 1); return; } setBusy(true); setErro('');
    try { await api(`${base}/veiculo`, { method: 'POST', body: JSON.stringify({ ...f, tipo, ano: +f.ano, lugares: +f.lugares, foto: x.foto?.path, documento: x.documento?.path, autorizacao: x.autorizacao?.path, aceite }) }); tocar('sucesso'); onFeito(); }
    catch (e) { setErro((e as Error).message); setBusy(false); }
  };
  return <Passos rotulo="Cadastrar veículo" passo={passo} total={3} onVoltar={() => (passo ? setPasso(passo - 1) : onClose())} erro={erro} test="veiculo-envio" botao={<button className="fol-b" disabled={!ok || busy} onClick={() => void segue()} data-testid="veiculo-segue">{busy ? 'Enviando…' : passo < 2 ? 'Continuar' : <><Check size={19} strokeWidth={3} />Enviar para análise</>}</button>}>
    {fotos.campo}
    {passo === 0 && <><h2>Seu veículo</h2><p>{estado.empresa ? 'Tipo, modelo e placa são os que a empresa cadastrou.' : 'Os dados precisam estar iguais aos do documento.'}</p>
      <EscolheVeiculo valor={tipo} cor={f.cor} onMuda={t => { setTipo(t); if (!f.lugares || +f.lugares === LUGARES[tipo]) setF({ ...f, lugares: String(LUGARES[t]) }); }} disabled={estado.empresa} />
      {campo('model', 'Marca e modelo', { placeholder: 'Ex.: Renault Master', maxLength: 60, disabled: estado.empresa })}
      <div className="grid grid-cols-[1.35fr_1fr_1fr] gap-2.5">{campo('plate', 'Placa', { placeholder: 'ABC1D23', autoCapitalize: 'characters', disabled: estado.empresa })}{campo('ano', 'Ano', { inputMode: 'numeric', placeholder: '2020', maxLength: 4 })}{campo('lugares', 'Lugares', { inputMode: 'numeric', placeholder: String(LUGARES[tipo]), maxLength: 2 })}</div>
      <Cores valor={f.cor} onMuda={cor => setF({ ...f, cor })} /></>}
    {passo === 1 && <><h2>Foto {v.do}</h2><p>De frente, inteiro e com a placa legível. É esta foto que os pais vão ver.</p>{fotos.quadro('foto', 'Tirar a foto', `${v.nome} de frente, com a placa ${f.plate}`, BusFront)}</>}
    {passo === 2 && <><h2>Documentos {v.do}</h2><p>Só quem confere abre. Depois da decisão, são apagados.</p>{fotos.quadro('documento', 'CRLV', `O documento ${v.do}, no papel ou na tela`, FileText)}{fotos.quadro('autorizacao', 'Autorização de transporte escolar', 'Se a sua cidade exige, mande também', IdCard)}
      <label className="id-aceite"><input type="checkbox" checked={aceite} onChange={e => setAceite(e.target.checked)} data-testid="veiculo-aceite" /><span>Os dados são verdadeiros e eu posso usar este veículo no transporte das crianças.</span></label></>}
  </Passos>;
}
