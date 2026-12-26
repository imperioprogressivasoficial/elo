/** Nem todo transporte é van: o motorista escolhe, e os textos e desenhos seguem o que ele usa. */
export type Veiculo = "van" | "carro" | "onibus";
export const veiculoDe = (v: unknown): Veiculo | undefined => (v === "van" || v === "carro" || v === "onibus" ? v : undefined);
const FRASES = {
  van: { nome: "van", O: "A van", o: "a van", no: "na van", outro: "outra van" },
  carro: { nome: "carro", O: "O carro", o: "o carro", no: "no carro", outro: "outro carro" },
  onibus: { nome: "ônibus", O: "O ônibus", o: "o ônibus", no: "no ônibus", outro: "outro ônibus" },
};
export const falaVeiculo = (van: { tipo?: Veiculo | null } | null | undefined) => FRASES[van?.tipo ?? "van"] ?? FRASES.van;
/** As cores que o motorista escolhe no cadastro. O desenho do veículo sai pintado nelas (public/mapa e public/avisos). */
export const CORES = ["Branco", "Prata", "Cinza", "Preto", "Amarelo", "Azul", "Vermelho", "Verde"];
/** Nome do desenho na cor cadastrada: "van-azul". A cor de fábrica não leva sufixo. */
export const pintura = (van: { tipo?: Veiculo | null; cor?: string | null }) => { const t = van.tipo ?? "van", c = van.cor && CORES.includes(van.cor) ? van.cor.toLowerCase() : "", f = t === "onibus" ? "amarelo" : "branco"; return c && c !== f ? `${t}-${c}` : t; };
