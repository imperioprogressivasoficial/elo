/// O que muda entre os quatro apps.
enum Config {
    static let dominio = "elo.imperioacademyoficial.com"
    static let casa = "https://elo.imperioacademyoficial.com"
    #if PAIS
    static let app = "pais", inicio = "/"
    #elseif MOTORISTA
    static let app = "motorista", inicio = "/motorista"
    #elseif EDUCACAO
    static let app = "educacao", inicio = "/educacao"
    #else
    static let app = "escola", inicio = "/painel"
    #endif
}
