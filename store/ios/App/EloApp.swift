import SwiftUI
import UserNotifications
import WidgetKit

@main
struct EloApp: App {
    @UIApplicationDelegateAdaptor(Entrada.self) private var entrada
    var body: some Scene { WindowGroup { TelaDoSite().ignoresSafeArea().onOpenURL { Site.unico.abre($0) }.onContinueUserActivity(NSUserActivityTypeBrowsingWeb) { a in if let u = a.webpageURL { Site.unico.abre(u) } } } }
}

/// Avisos da Apple e o cartão da viagem, que podem acordar o app com ele fechado.
final class Entrada: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    func application(_ app: UIApplication, didFinishLaunchingWithOptions opcoes: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        Aparelho.unico.confere()
        // Guardou o app: o widget já mostra o que mudou.
        NotificationCenter.default.addObserver(forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main) { _ in WidgetCenter.shared.reloadAllTimelines() }
        #if !ESCOLA && !EDUCACAO
        Viagem.unica.escuta()
        #endif
        return true
    }
    func application(_ app: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken token: Data) { Aparelho.unico.token = token.hex; Aparelho.unico.conta() }
    func userNotificationCenter(_ c: UNUserNotificationCenter, didReceive r: UNNotificationResponse) async {
        guard let caminho = r.notification.request.content.userInfo["url"] as? String, caminho.hasPrefix("/"), !caminho.hasPrefix("//"), let url = URL(string: Config.casa + caminho) else { return }
        await MainActor.run { Site.unico.abre(url) }
    }
    // Com o app aberto, quem avisa é a própria tela.
    func userNotificationCenter(_ c: UNUserNotificationCenter, willPresent n: UNNotification) async -> UNNotificationPresentationOptions { [] }
}

extension Data { var hex: String { map { String(format: "%02x", $0) }.joined() } }
