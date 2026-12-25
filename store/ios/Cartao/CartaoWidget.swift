import ActivityKit
import SwiftUI
import WidgetKit

@main
struct Cartoes: WidgetBundle {
    var body: some Widget {
        WidgetDoElo()
        #if !ESCOLA
        CartaoDaViagem()
        #endif
    }
}

extension Color {
    init(_ h: UInt32) { self.init(red: Double(h >> 16 & 255) / 255, green: Double(h >> 8 & 255) / 255, blue: Double(h & 255) / 255) }
    static let tiffany = Color(0x04C6BF)
}
/// A viagem de agora, venha do cartão da tela bloqueada ou do widget da tela inicial: os dois usam o mesmo desenho.
struct Contexto {
    let attributes: ViagemAttributes
    let state: ViagemAttributes.ContentState

    var motorista: Bool { attributes.para == "motorista" }
    var fim: Bool { state.pct >= 100 }
    var veiculo: String { ["carro", "onibus"].contains(attributes.tipo) ? attributes.tipo : "van" }
    var hora: String { Hora.de(state.chegada) }
    var abre: URL? { URL(string: "https://elo.imperioacademyoficial.com" + (motorista ? "/motorista" : "/trajeto")) }
}

struct CartaoDaViagem: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: ViagemAttributes.self) { a in
            let c = Contexto(attributes: a.attributes, state: a.state)
            NaTela(c: c).activityBackgroundTint(c.motorista ? Color(0x0B0E0F) : Color(0x067C82)).activitySystemActionForegroundColor(.white).widgetURL(c.abre)
        } dynamicIsland: { a in
            let c = Contexto(attributes: a.attributes, state: a.state)
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) { Chegada(c: c, tamanho: 30).padding(.leading, 6) }
                DynamicIslandExpandedRegion(.trailing) { Quem(c: c, foto: 36).padding(.trailing, 4) }
                DynamicIslandExpandedRegion(.bottom) { Rua(c: c).frame(height: 72).padding(.horizontal, 6) }
            } compactLeading: { Image(c.veiculo).resizable().scaledToFit().frame(width: 38, height: 22) }
            compactTrailing: { Text(c.fim ? "Chegou" : c.hora).font(.system(size: 15, weight: .bold)).monospacedDigit().foregroundStyle(Color.tiffany) }
            minimal: { Image("Simbolo").renderingMode(.template).resizable().scaledToFit().padding(4).foregroundStyle(Color.tiffany) }
            .keylineTint(Color.tiffany).widgetURL(c.abre)
        }
    }
}

/// O cartão da tela bloqueada, com o mesmo desenho do Android.
private struct NaTela: View {
    let c: Contexto
    var body: some View {
        VStack(spacing: 6) {
            HStack(alignment: .top) { Chegada(c: c, tamanho: 40); Spacer(minLength: 8); Quem(c: c, foto: 42) }
            Rua(c: c).frame(height: 78)
        }
        .padding(.horizontal, 16).padding(.top, 13).padding(.bottom, 10).foregroundStyle(.white)
        .background(LinearGradient(colors: c.motorista ? [Color(0x2A3437), Color(0x0B0E0F)] : [Color(0x0BB3AD), Color(0x04666D)], startPoint: .topLeading, endPoint: .bottomTrailing))
    }
}

/// A hora é o que a pessoa procura primeiro.
struct Chegada: View {
    let c: Contexto; let tamanho: CGFloat
    var body: some View {
        if c.fim { VStack(alignment: .leading, spacing: 2) { Text(c.state.titulo).font(.system(size: tamanho * 0.55, weight: .heavy)).lineLimit(2).minimumScaleFactor(0.8); Text(c.state.texto).font(.system(size: 13)).opacity(0.85).lineLimit(1) } }
        else { VStack(alignment: .leading, spacing: -3) { Text(c.motorista ? "Fim do trajeto" : "Chega às").font(.system(size: 13, weight: .medium)).opacity(0.85); Text(c.hora).font(.system(size: tamanho, weight: .heavy)).monospacedDigit().tracking(-1).contentTransition(.numericText()) } }
    }
}

/// Para os pais, quem dirige e a placa. Para o motorista, em que parada ele está.
struct Quem: View {
    let c: Contexto; let foto: CGFloat
    var body: some View {
        if c.motorista {
            if !c.fim {
                let p = c.state.selo.components(separatedBy: " de ")
                VStack(alignment: .trailing, spacing: -3) { Text("Parada").font(.system(size: 13, weight: .medium)).opacity(0.75); (Text(p[0]).font(.system(size: foto * 0.95, weight: .heavy)).foregroundColor(.tiffany) + Text(p.count > 1 ? "/\(p[1])" : "").font(.system(size: foto * 0.45, weight: .bold)).foregroundColor(.white.opacity(0.5))).monospacedDigit() }
            }
        } else if !c.fim {
            HStack(spacing: 9) {
                VStack(alignment: .trailing, spacing: 4) {
                    Text(c.attributes.motorista).font(.system(size: 15, weight: .bold)).lineLimit(1)
                    HStack(spacing: 6) { if !c.attributes.modelo.isEmpty { Text(c.attributes.modelo).font(.system(size: 12)).opacity(0.88).lineLimit(1) }; if !c.attributes.placa.isEmpty { Placa(texto: c.attributes.placa) } }
                }
                Rosto(id: c.attributes.id, quem: "motorista", nome: c.attributes.motorista, fundo: Color(0x0B2F33)).frame(width: foto, height: foto)
            }
        }
    }
}

private struct Placa: View {
    let texto: String
    var body: some View {
        Text(texto).font(.system(size: 13, weight: .heavy)).monospacedDigit().tracking(0.6).foregroundColor(Color(0x0B1F1E)).padding(.horizontal, 7).padding(.top, 5).padding(.bottom, 2)
            .background(alignment: .top) { ZStack(alignment: .top) { Color.white; Color(0x1A4FA3).frame(height: 4) } }.clipShape(RoundedRectangle(cornerRadius: 4)).fixedSize()
    }
}

struct Rosto: View {
    let id: String; let quem: String; let nome: String; let fundo: Color
    var body: some View {
        ZStack {
            if let a = Fotos.arquivo(id, quem), let i = UIImage(contentsOfFile: a.path) { Image(uiImage: i).resizable().scaledToFill() }
            else { fundo; Text(nome.prefix(1).uppercased()).font(.system(size: 17, weight: .bold)).foregroundColor(.white) }
        }.clipShape(Circle()).overlay(Circle().stroke(.white, lineWidth: 2))
    }
}

/// A rua: o que já andou, as paradas que faltam, o veículo com o rosto da criança em cima e a chegada.
struct Rua: View {
    let c: Contexto
    /// No widget pequeno: sem rosto e sem a chegada, só o veículo andando.
    var pequena = false
    private var largura: CGFloat { (c.veiculo == "onibus" ? 122 : c.veiculo == "carro" ? 88 : 100) * (pequena ? 0.64 : 1) }
    var body: some View {
        GeometryReader { g in
            let chao: CGFloat = g.size.height - 11
            let fim: CGFloat = g.size.width - (pequena ? 0 : 44)
            let parte: CGFloat = CGFloat(min(100, max(0, c.state.pct))) / 100
            let livre: CGFloat = max(0, fim - largura - 4)
            let anda: CGFloat = largura / 2 + livre * parte
            let de: CGFloat = anda + largura / 2
            let vao: CGFloat = max(0, fim - de)
            let n: Int = c.fim || pequena ? 0 : min(6, c.state.antes)
            ZStack(alignment: .topLeading) {
                Capsule().fill(c.motorista ? Color(0x050707) : Color(0x04474D)).frame(width: g.size.width, height: 14).offset(y: chao - 6)
                Capsule().fill(c.motorista ? Color.tiffany : .white).frame(width: max(8, anda), height: 4).offset(x: 6, y: chao - 1)
                Path { p in p.move(to: CGPoint(x: de + 4, y: chao + 1)); p.addLine(to: CGPoint(x: max(de + 4, fim), y: chao + 1)) }.stroke(.white.opacity(0.5), style: StrokeStyle(lineWidth: 2.4, lineCap: .round, dash: [0.1, 7]))
                if n > 0, vao > CGFloat(n) * 14 { ForEach(1...n, id: \.self) { i in Circle().fill(.white).frame(width: 9, height: 9).position(x: de + vao * CGFloat(i) / CGFloat(n + 1), y: chao + 1) } }
                Image(c.veiculo).resizable().scaledToFit().frame(width: largura).shadow(color: .black.opacity(0.35), radius: 3, y: 3).position(x: anda, y: chao - (pequena ? 8 : 13))
                if !c.motorista && !c.fim && !pequena { Rosto(id: c.attributes.id, quem: "crianca", nome: c.attributes.nome, fundo: Color(0xEE3A6B)).frame(width: 28, height: 28).shadow(color: .black.opacity(0.3), radius: 3, y: 2).position(x: anda, y: 15) }
                if !pequena { Image(systemName: c.attributes.destino == "escola" ? "graduationcap.fill" : "house.fill").font(.system(size: 15, weight: .bold)).foregroundColor(c.motorista ? .black : Color(0x067C82)).frame(width: 34, height: 34).background(Circle().fill(.white)).shadow(color: .black.opacity(0.3), radius: 4, y: 2).position(x: g.size.width - 19, y: chao - 8) }
            }
        }
    }
}
