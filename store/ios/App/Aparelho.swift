import Foundation
import Security
import UIKit
import UserNotifications

/// Este iPhone: o segredo que prova quem ele é e os endereços que a Apple dá para avisos e cartões.
@MainActor
final class Aparelho {
    static let unico = Aparelho()
    var token: String?
    var inicio: String?
    private var permitiu: Bool?

    let segredo: String = {
        // Fica na pasta que o app divide com o widget, que pergunta ao servidor por conta própria.
        let g = UserDefaults(suiteName: Fotos.grupo) ?? .standard
        if let s = g.string(forKey: "segredo") { return s }
        var b = [UInt8](repeating: 0, count: 24); precondition(SecRandomCopyBytes(kSecRandomDefault, b.count, &b) == errSecSuccess)
        let s = Data(b).base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_")
        g.set(s, forKey: "segredo"); return s
    }()

    /// Já respondeu à permissão antes? Então pede o endereço da Apple sem perguntar de novo.
    func confere() {
        UNUserNotificationCenter.current().getNotificationSettings { s in
            let resposta: Bool? = s.authorizationStatus == .notDetermined ? nil : s.authorizationStatus != .denied
            DispatchQueue.main.async {
                self.permitiu = resposta
                if self.permitiu == true { UIApplication.shared.registerForRemoteNotifications() }
                self.conta()
            }
        }
    }
    func pede() {
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge]) { _, _ in DispatchQueue.main.async { self.confere() } }
    }
    /// Entrega ao site, que cadastra na conta de quem entrou.
    func conta() {
        var d: [String: Any] = ["app": Config.app, "ios": true, "s": segredo]
        if let token { d["t"] = token }
        if let inicio { d["inicio"] = inicio }
        if let permitiu { d["permitiu"] = permitiu }
        #if DEBUG
        d["teste"] = true
        #endif
        Site.unico.chama("window.eloApp && window.eloApp(dados)", ["dados": d])
    }

    nonisolated static func manda(_ caminho: String, _ corpo: [String: Any], chave: String = "") async throws -> (Int, [String: Any]) {
        var p = URLRequest(url: URL(string: Config.casa + caminho)!, timeoutInterval: 8)
        p.httpMethod = "POST"; p.httpBody = try JSONSerialization.data(withJSONObject: corpo)
        p.setValue("application/json", forHTTPHeaderField: "Content-Type"); p.setValue(Config.app, forHTTPHeaderField: "x-elo-app")
        if !chave.isEmpty { p.setValue(chave, forHTTPHeaderField: "x-driver-key") }
        let (d, r) = try await URLSession.shared.data(for: p)
        return ((r as? HTTPURLResponse)?.statusCode ?? 0, (try? JSONSerialization.jsonObject(with: d) as? [String: Any]) ?? [:])
    }
}
