import { tocar } from '@/som';
import '@/veiculo.css';

/** Nem todo transporte é van: o motorista escolhe, e o mapa, os textos e os avisos seguem o que ele usa. */
export type Veiculo = 'van' | 'carro' | 'onibus';
const FRASES = {
  van: { nome: 'Van', O: 'A van', o: 'a van', no: 'na van', do: 'da van' },
  carro: { nome: 'Carro', O: 'O carro', o: 'o carro', no: 'no carro', do: 'do carro' },
  onibus: { nome: 'Ônibus', O: 'O ônibus', o: 'o ônibus', no: 'no ônibus', do: 'do ônibus' },
};
const TIPOS = ['van', 'carro', 'onibus'] as const;
export const fala = (t?: Veiculo | null) => FRASES[t ?? 'van'] ?? FRASES.van;

const TINTAS: Record<string, string> = { Branco: 'branco', Prata: 'prata', Cinza: 'cinza', Preto: 'preto', Amarelo: 'amarelo', Azul: 'azul', Vermelho: 'vermelho', Verde: 'verde' }, FABRICA = { van: 'branco', carro: 'branco', onibus: 'amarelo' };
/** O desenho do veículo na cor que o motorista cadastrou. A faixa escolar continua. Sem cor cadastrada, vale o desenho padrão. */
export const pintado = (tipo?: Veiculo | null, cor?: string | null) => { const t = tipo ?? 'van', c = TINTAS[cor ?? '']; return c && c !== FABRICA[t] ? `${t}-${c}` : t; };

export function EscolheVeiculo({ valor, cor, onMuda, disabled }: { valor: Veiculo; cor?: string | null; onMuda: (v: Veiculo) => void; disabled?: boolean }) {
  return <fieldset disabled={disabled} className="vei"><legend>Seu transporte é</legend><div>{TIPOS.map(t => <label key={t} className={valor === t ? 'on' : ''}>
    <input type="radio" name="tipo-veiculo" value={t} checked={valor === t} onChange={() => { tocar('toque'); onMuda(t); }} data-testid={`tipo-${t}`} /><img src={`/avisos/${pintado(t, cor)}.webp`} alt="" /><b>{FRASES[t].nome}</b></label>)}</div></fieldset>;
}
/** Quem leva a criança: foto do motorista, o veículo e a placa, para conferir na calçada. */
export function QuemLeva({ foto, nome, tipo, cor, modelo, placa, onAbre, children }: { foto?: string | null; nome: string; tipo?: Veiculo | null; cor?: string | null; modelo?: string | null; placa?: string | null; onAbre?: () => void; children?: React.ReactNode }) {
  return <button type="button" className="qleva" onClick={onAbre} aria-label={`Ver quem leva: ${nome}`} data-testid="card-driver">
    {foto ? <img src={foto} alt="" className="qleva-f" /> : <span className="qleva-f">{nome.slice(0, 1).toUpperCase()}</span>}
    <div className="qleva-t"><b>{nome}</b><small>{modelo || fala(tipo).nome}</small>{children}</div>
    <div className="qleva-v"><img src={`/avisos/${pintado(tipo, cor)}.webp`} alt={fala(tipo).nome} />{placa && <span className="placa" data-testid="placa">{placa}</span>}</div>
  </button>;
}
