import CoreLocation
import Foundation

/// navigator.geolocation do site, respondido pelo GPS do app.
@MainActor
final class Localizacao: NSObject, CLLocationManagerDelegate {
    nonisolated static let ponte = """
    (() => { const m = o => window.webkit.messageHandlers.elo.postMessage({ tipo: 'gps', ...o }), q = new Map(); let n = 0;
      const pede = (ok, erro, seguir) => { const id = ++n; q.set(id, { ok, erro, seguir }); m({ acao: seguir ? 'segue' : 'uma', id }); return id; };
      const geo = { getCurrentPosition: (ok, erro) => { pede(ok, erro, false); }, watchPosition: (ok, erro) => pede(ok, erro, true), clearWatch: id => { q.delete(id); if (![...q.values()].some(x => x.seguir)) m({ acao: 'para' }); } };
      window.eloGps = d => { for (const [id, x] of [...q]) { if (!x.seguir) q.delete(id); if (d.erro) x.erro && x.erro({ code: d.erro, message: 'gps', PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 }); else x.ok({ timestamp: d.hora, coords: { latitude: d.lat, longitude: d.lng, accuracy: d.erroM, heading: d.rumo, speed: d.passo, altitude: null, altitudeAccuracy: null } }); } };
      Object.defineProperty(navigator, 'geolocation', { value: geo, configurable: true }); })();
    """
    private let gps = CLLocationManager()
    private weak var site: Site?
    private var seguindo = false

    init(site: Site) { self.site = site; super.init(); gps.delegate = self; gps.desiredAccuracy = kCLLocationAccuracyBest }

    func pedido(_ d: [String: Any]) {
        switch d["acao"] as? String {
        case "para": seguindo = false; gps.stopUpdatingLocation()
        case "segue": seguindo = true; anda()
        default: anda()
        }
    }
    private func anda() {
        switch gps.authorizationStatus {
        case .notDetermined: gps.requestWhenInUseAuthorization()
        case .denied, .restricted: conta(["erro": 1])
        default: if seguindo { gps.startUpdatingLocation() } else { gps.requestLocation() }
        }
    }
    func locationManagerDidChangeAuthorization(_ m: CLLocationManager) { if m.authorizationStatus != .notDetermined { anda() } }
    func locationManager(_ m: CLLocationManager, didUpdateLocations l: [CLLocation]) {
        guard let p = l.last else { return }
        conta(["lat": p.coordinate.latitude, "lng": p.coordinate.longitude, "erroM": p.horizontalAccuracy, "rumo": p.course >= 0 ? p.course : NSNull(), "passo": p.speed >= 0 ? p.speed : NSNull(), "hora": p.timestamp.timeIntervalSince1970 * 1000])
    }
    func locationManager(_ m: CLLocationManager, didFailWithError e: Error) { conta(["erro": (e as? CLError)?.code == .denied ? 1 : 2]) }
    private func conta(_ d: [String: Any]) { site?.chama("window.eloGps && window.eloGps(dados)", ["dados": d]) }
}
