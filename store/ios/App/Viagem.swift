#if !ESCOLA && !EDUCACAO
import ActivityKit
import Foundation
import UIKit

/// O cartão da viagem na tela bloqueada e na Ilha Dinâmica. O servidor abre e atualiza; o app só apresenta os endereços à Apple.
@MainActor
final class Viagem {
    static let unica = Viagem()
    private var ouvindo = Set<String>()

    func escuta() {
        guard ActivityAuthorizationInfo().areActivitiesEnabled else { return }
        for a in Activity<ViagemAttributes>.activities { acompanha(a) }
        Task { for await a in Activity<ViagemAttributes>.activityUpdates { self.acompanha(a) } }
        if #available(iOS 17.2, *) { Task { for await t in Activity<ViagemAttributes>.pushToStartTokenUpdates { Aparelho.unico.inicio = t.hex; Aparelho.unico.conta() } } }
    }

    private func acompanha(_ a: Activity<ViagemAttributes>) {
        guard ouvindo.insert(a.id).inserted else { return }
        // Dois cartões da mesma viagem: fica o mais novo.
        for outra in Activity<ViagemAttributes>.activities where outra.id != a.id && outra.attributes.id == a.attributes.id { Task { await outra.end(nil, dismissalPolicy: .immediate) } }
        Task { await self.baixaFotos(a) }
        Task {
            for await t in a.pushTokenUpdates {
                for espera in [0, 2, 8, 30] as [UInt64] { // sem sinal agora: tenta de novo
                    try? await Task.sleep(nanoseconds: espera * 1_000_000_000)
                    if let (r, _) = try? await Aparelho.manda("/api/aparelho/viagem", ["segredo": Aparelho.unico.segredo, "cartao": a.attributes.id, "token": t.hex]), r < 500 { break }
                }
            }
        }
    }

    private func baixaFotos(_ a: Activity<ViagemAttributes>) async {
        for (quem, caminho) in [("crianca", a.attributes.foto), ("motorista", a.attributes.fotoMotorista)] {
            guard let caminho, caminho.hasPrefix("/"), !caminho.hasPrefix("//"), let url = URL(string: Config.casa + caminho), let onde = Fotos.arquivo(a.attributes.id, quem),
                  let (d, r) = try? await URLSession.shared.data(from: url), (r as? HTTPURLResponse)?.statusCode == 200, let i = UIImage(data: d) else { continue }
            // O cartão tem pouca memória: a foto entra pequena.
            let lado: CGFloat = 180, k = lado / min(i.size.width, i.size.height), forma = UIGraphicsImageRendererFormat(); forma.scale = 1
            let p = UIGraphicsImageRenderer(size: CGSize(width: lado, height: lado), format: forma).image { _ in i.draw(in: CGRect(x: (lado - i.size.width * k) / 2, y: (lado - i.size.height * k) / 2, width: i.size.width * k, height: i.size.height * k)) }
            try? p.jpegData(compressionQuality: 0.85)?.write(to: onde, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
        }
        await a.update(a.content) // redesenha já com as fotos
    }

    func fechaTudo() { for a in Activity<ViagemAttributes>.activities { Task { await a.end(nil, dismissalPolicy: .immediate) } } }

    #if MOTORISTA
    private var primeira: Date?
    /// O motorista está com o app na mão: o cartão anda na hora, sem esperar o aviso da Apple.
    func mostra(_ c: [String: Any]) {
        guard let id = c["id"] as? String, let estado = Self.estado(c) else { return }
        let conteudo = ActivityContent(state: estado, staleDate: Date().addingTimeInterval(300))
        if let a = Activity<ViagemAttributes>.activities.first(where: { $0.attributes.id == id && $0.activityState == .active }) { if a.content.state != estado { Task { await a.update(conteudo) } }; return }
        // O servidor abre o cartão pela Apple. Se em 15 s ele não veio, o app abre sozinho, uma vez por trajeto.
        if primeira == nil { primeira = Date() }
        guard let desde = primeira, Date().timeIntervalSince(desde) > 15, desde != .distantFuture, UIApplication.shared.applicationState == .active, ActivityAuthorizationInfo().areActivitiesEnabled else { return }
        func t(_ k: String) -> String { c[k] as? String ?? "" }
        let quem = ViagemAttributes(id: id, viagem: t("viagem"), para: t("para"), destino: t("destino"), nome: t("nome"), tipo: t("tipo"), motorista: t("motorista"), placa: t("placa"), modelo: t("modelo"))
        if let a = try? Activity.request(attributes: quem, content: conteudo, pushType: .token) { primeira = .distantFuture; acompanha(a) }
    }
    func trajetoNovo() { primeira = nil }
    private static func estado(_ c: [String: Any]) -> ViagemAttributes.ContentState? {
        guard let titulo = c["titulo"] as? String, let pct = c["pct"] as? NSNumber, let chegada = c["chegada"] as? NSNumber else { return nil }
        return .init(titulo: titulo, texto: c["texto"] as? String ?? "", selo: c["selo"] as? String ?? "", pct: pct.intValue, chegada: chegada.intValue, antes: (c["antes"] as? NSNumber)?.intValue ?? 0)
    }
    #endif
}
#endif
