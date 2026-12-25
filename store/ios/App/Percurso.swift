#if MOTORISTA
import CoreLocation
import UIKit

/// Com a tela apagada ou outro app aberto, os pais continuam vendo a van. O servidor diz quando o trajeto acabou.
@MainActor
final class Percurso: NSObject, CLLocationManagerDelegate {
    static let unico = Percurso()
    private let gps = CLLocationManager()
    private var codigo = "", chave = "", desde = Date.distantPast, ultimo = Date.distantPast, ocupado = false, ligado = false

    override init() {
        super.init(); gps.delegate = self; gps.desiredAccuracy = kCLLocationAccuracyBestForNavigation; gps.activityType = .automotiveNavigation; gps.pausesLocationUpdatesAutomatically = false; gps.showsBackgroundLocationIndicator = true
    }
    func comeca(codigo c: String, chave k: String) {
        guard c.range(of: "^[A-Z0-9]{4,12}$", options: .regularExpression) != nil else { return }
        codigo = c; chave = k; desde = Date(); ligado = true; UIApplication.shared.isIdleTimerDisabled = true; Viagem.unica.trajetoNovo(); anda()
    }
    func para() { ligado = false; gps.stopUpdatingLocation(); gps.allowsBackgroundLocationUpdates = false; UIApplication.shared.isIdleTimerDisabled = false }

    private func anda() {
        guard ligado else { return }
        switch gps.authorizationStatus {
        case .notDetermined: gps.requestWhenInUseAuthorization()
        case .denied, .restricted: para()
        default: gps.allowsBackgroundLocationUpdates = true; gps.startUpdatingLocation()
        }
    }
    func locationManagerDidChangeAuthorization(_ m: CLLocationManager) { anda() }
    func locationManager(_ m: CLLocationManager, didFailWithError e: Error) {}
    func locationManager(_ m: CLLocationManager, didUpdateLocations l: [CLLocation]) {
        if Date().timeIntervalSince(desde) > 6 * 3600 { para(); return } // esqueceu ligado: o celular do motorista não é rastreado o dia todo
        guard ligado, !ocupado, Date().timeIntervalSince(ultimo) >= 2, let p = l.last else { return }
        ocupado = true; ultimo = Date(); let trajeto = desde
        let corpo: [String: Any] = ["lat": p.coordinate.latitude, "lng": p.coordinate.longitude, "heading": p.course >= 0 ? p.course : NSNull(), "speed": p.speed >= 0 ? p.speed : NSNull()]
        Task {
            defer { ocupado = false }
            guard let (r, j) = try? await Aparelho.manda("/api/driver/\(codigo)/location", corpo, chave: chave), ligado, trajeto == desde else { return }
            // No primeiro minuto o site ainda pode estar abrindo o trajeto.
            if (j["fim"] as? Bool == true && Date().timeIntervalSince(desde) > 60) || [401, 403, 404].contains(r) { para() } else if let c = j["cartao"] as? [String: Any] { Viagem.unica.mostra(c) }
        }
    }
}
#endif
