import SwiftUI
import UIKit
import WebKit
import WidgetKit

struct TelaDoSite: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> Site { Site.unico }
    func updateUIViewController(_ v: Site, context: Context) {}
}

/// O app do ELO dentro do iPhone. O site fala com o app pela ponte "elo"; o app responde em window.eloApp.
final class Site: UIViewController, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
    static let unico = Site()
    private var web: WKWebView!
    private var pendente: URL?
    private let semRede = UIStackView()
    private lazy var gps = Localizacao(site: self)

    override func loadView() {
        let c = WKWebViewConfiguration()
        c.allowsInlineMediaPlayback = true; c.mediaTypesRequiringUserActionForPlayback = []; c.applicationNameForUserAgent = "EloApp/1"
        c.userContentController.add(Fraco(self), name: "elo")
        // A localização vem do app: a pessoa responde à permissão uma vez só.
        c.userContentController.addUserScript(WKUserScript(source: Localizacao.ponte, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        web = WKWebView(frame: .zero, configuration: c)
        web.navigationDelegate = self; web.uiDelegate = self; web.allowsBackForwardNavigationGestures = true
        web.scrollView.bounces = false; web.scrollView.contentInsetAdjustmentBehavior = .never; web.isOpaque = false; web.backgroundColor = .systemBackground
        view = web; montaSemRede()
    }
    override func viewDidLoad() { super.viewDidLoad(); web.load(URLRequest(url: pendente ?? URL(string: Config.casa + Config.inicio)!)); pendente = nil }

    func abre(_ url: URL) { guard url.scheme == "https", url.host == Config.dominio else { return }; if isViewLoaded { web.load(URLRequest(url: url)) } else { pendente = url } }
    func chama(_ js: String, _ dados: [String: Any]) { guard isViewLoaded, web.url?.host == Config.dominio else { return }; web.callAsyncJavaScript(js, arguments: dados, in: nil, in: .page, completionHandler: nil) }

    // MARK: ponte
    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) {
        guard m.frameInfo.isMainFrame, m.frameInfo.securityOrigin.host == Config.dominio, let d = m.body as? [String: Any] else { return }
        switch d["tipo"] as? String {
        case "oi": Aparelho.unico.conta()
        case "permissao": Aparelho.unico.pede()
        case "entrou": WidgetCenter.shared.reloadAllTimelines()
        case "gps": gps.pedido(d)
        #if MOTORISTA
        case "trajeto": Percurso.unico.comeca(codigo: d["codigo"] as? String ?? "", chave: d["chave"] as? String ?? "")
        case "saiu": Percurso.unico.para(); Viagem.unica.fechaTudo(); WidgetCenter.shared.reloadAllTimelines()
        #elseif PAIS
        case "saiu": Viagem.unica.fechaTudo(); WidgetCenter.shared.reloadAllTimelines()
        #else
        case "saiu": WidgetCenter.shared.reloadAllTimelines()
        #endif
        default: break
        }
    }

    // MARK: navegação
    func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = a.request.url else { decisionHandler(.cancel); return }
        let dentro = url.host == Config.dominio || url.scheme == "about" || url.scheme == "blob" || a.targetFrame?.isMainFrame == false
        if dentro { decisionHandler(.allow); return }
        decisionHandler(.cancel); UIApplication.shared.open(url) // telefone, WhatsApp, mapa e outros sites abrem fora
    }
    func webView(_ w: WKWebView, createWebViewWith c: WKWebViewConfiguration, for a: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = a.request.url { if url.host == Config.dominio { w.load(URLRequest(url: url)) } else { UIApplication.shared.open(url) } }
        return nil
    }
    func webView(_ w: WKWebView, requestMediaCapturePermissionFor o: WKSecurityOrigin, initiatedByFrame f: WKFrameInfo, type: WKMediaCaptureType, decisionHandler: @escaping (WKPermissionDecision) -> Void) { decisionHandler(o.host == Config.dominio ? .grant : .deny) }
    func webView(_ w: WKWebView, runJavaScriptAlertPanelWithMessage m: String, initiatedByFrame f: WKFrameInfo, completionHandler: @escaping () -> Void) { pergunta(m, nao: false) { _ in completionHandler() } }
    func webView(_ w: WKWebView, runJavaScriptConfirmPanelWithMessage m: String, initiatedByFrame f: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) { pergunta(m, nao: true, completionHandler) }
    private func pergunta(_ m: String, nao: Bool, _ fim: @escaping (Bool) -> Void) {
        let a = UIAlertController(title: nil, message: m, preferredStyle: .alert)
        if nao { a.addAction(UIAlertAction(title: "Cancelar", style: .cancel) { _ in fim(false) }) }
        a.addAction(UIAlertAction(title: "OK", style: .default) { _ in fim(true) }); present(a, animated: true)
    }
    func webViewWebContentProcessDidTerminate(_ w: WKWebView) { w.reload() }

    // MARK: sem internet
    func webView(_ w: WKWebView, didFinish n: WKNavigation!) { semRede.isHidden = true }
    func webView(_ w: WKWebView, didFailProvisionalNavigation n: WKNavigation!, withError e: Error) { if (e as NSError).code != NSURLErrorCancelled { semRede.isHidden = false } }
    private func montaSemRede() {
        let t = UILabel(); t.text = "Sem internet"; t.font = .systemFont(ofSize: 24, weight: .bold)
        let b = UIButton(configuration: .filled(), primaryAction: UIAction(title: "Tentar de novo") { [weak self] _ in guard let self else { return }; self.web.load(URLRequest(url: self.web.url ?? URL(string: Config.casa + Config.inicio)!)) }); b.tintColor = UIColor(named: "Marca")
        semRede.axis = .vertical; semRede.alignment = .center; semRede.spacing = 18; semRede.addArrangedSubview(t); semRede.addArrangedSubview(b); semRede.isHidden = true
        semRede.translatesAutoresizingMaskIntoConstraints = false; web.addSubview(semRede)
        NSLayoutConstraint.activate([semRede.centerXAnchor.constraint(equalTo: web.centerXAnchor), semRede.centerYAnchor.constraint(equalTo: web.centerYAnchor)])
    }
}

/// O WebKit segura quem recebe as mensagens; assim ele não prende a tela na memória.
private final class Fraco: NSObject, WKScriptMessageHandler {
    weak var alvo: WKScriptMessageHandler?
    init(_ alvo: WKScriptMessageHandler) { self.alvo = alvo }
    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) { alvo?.userContentController(c, didReceive: m) }
}
