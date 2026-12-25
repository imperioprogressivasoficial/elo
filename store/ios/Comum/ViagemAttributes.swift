import ActivityKit
import Foundation

/// O que o servidor manda em artifacts/api-server/src/lib/cartao.ts. Nome e campos precisam ser iguais lá e aqui.
struct ViagemAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        var titulo: String
        var texto: String
        var selo: String
        /// Quanto da perna atual já foi, de 0 a 100.
        var pct: Int
        /// Chegada prevista, em segundos.
        var chegada: Int
        /// Paradas que ainda vêm antes.
        var antes: Int
    }

    var id: String
    var viagem: String
    var para: String
    var destino: String
    var nome: String
    var tipo: String
    var motorista: String
    var placa: String
    var modelo: String
    /// Endereços de curta duração: o app baixa e guarda no celular, porque o cartão não acessa a internet.
    var foto: String?
    var fotoMotorista: String?
}

/// Pasta que o app e o cartão dividem.
enum Fotos {
    static var grupo: String {
        let pacote = Bundle.main.bundleIdentifier ?? ""
        return "group." + (pacote.hasSuffix(".cartao") ? String(pacote.dropLast(7)) : pacote)
    }
    static func arquivo(_ id: String, _ quem: String) -> URL? {
        FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: grupo)?.appendingPathComponent("\(quem)-\(id.replacingOccurrences(of: ":", with: "-")).jpg")
    }
}

enum Hora {
    private static let forma: DateFormatter = { let f = DateFormatter(); f.dateFormat = "HH:mm"; f.locale = Locale(identifier: "pt_BR"); f.timeZone = TimeZone(identifier: "America/Bahia"); return f }()
    static func de(_ segundos: Int) -> String { forma.string(from: Date(timeIntervalSince1970: TimeInterval(segundos))) }
}
