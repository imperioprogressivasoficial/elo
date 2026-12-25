/// O que muda entre os três apps.
enum Config {
    static let dominio = "elo.imperioacademyoficial.com"
    static let casa = "https://elo.imperioacademyoficial.com"
    #if PAIS
    static let app = "pais", inicio = "/"
    #elseif MOTORISTA
    static let app = "motorista", inicio = "/motorista"
    #else
    static let app = "escola", inicio = "/painel"
    #endif
}
