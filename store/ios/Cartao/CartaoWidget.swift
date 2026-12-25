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
    static let tiffany = Color(0x19D3CB)
}

/// Uma cor por app: fundo, tinta do texto, tinta do detalhe, linha que falta, linha andada, miolo da parada e ícone. As mesmas do Android (Desenho.kt).
struct Cores {
    let a: Color, b: Color, texto: Color, fraco: Color, falta: Color, feito: Color, miolo: Color, icone: Color
    static let pais = Cores(a: Color(0x1FD3CB), b: Color(0x04B0AA), texto: Color(0x03282B), fraco: Color(0x06373B), falta: Color(0x03282B).opacity(0.22), feito: Color(0x03282B), miolo: Color(0x0CBBB5), icone: .white)
    static let motorista = Cores(a: Color(0x262D2F), b: Color(0x0B0E0F), texto: .white, fraco: Color(0xB4BEC0), falta: Color.white.opacity(0.2), feito: .tiffany, miolo: Color(0x121617), icone: Color(0x0B0E0F))
    static let escola = Cores(a: Color(0xDB2A64), b: Color(0xB9184B), texto: .white, fraco: Color(0xFFEAF0), falta: Color.white.opacity(0.3), feito: .white, miolo: Color(0xCE245B), icone: Color(0xB9184B))
    var fundo: LinearGradient { LinearGradient(colors: [a, b], startPoint: .top, endPoint: UnitPoint(x: 0.2, y: 1)) }
}
/// A viagem de agora, venha do cartão da tela bloqueada ou do widget da tela inicial: os dois usam o mesmo desenho.
struct Contexto {
    let attributes: ViagemAttributes
    let state: ViagemAttributes.ContentState
    /// Na ilha do iPhone o fundo é sempre preto.
    var ilha = false

    var cores: Cores { motorista || ilha ? .motorista : .pais }
    var faltam: String { state.antes > 1 ? "Faltam \(state.antes) paradas" : state.antes == 1 ? "Falta 1 parada" : "Próxima parada" }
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
            NaTela(c: c).activityBackgroundTint(c.cores.b).activitySystemActionForegroundColor(c.cores.texto).widgetURL(c.abre)
        } dynamicIsland: { a in
            let c = Contexto(attributes: a.attributes, state: a.state, ilha: true)
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) { Chegada(c: c, tamanho: 30).padding(.leading, 6) }
                DynamicIslandExpandedRegion(.trailing) { Quem(c: c, foto: 36).padding(.trailing, 4) }
                DynamicIslandExpandedRegion(.bottom) { Rua(c: c, escala: 0.72, pe: 16, margem: 6).frame(height: 72) }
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
        VStack(spacing: 0) {
            HStack(alignment: .top) { Chegada(c: c, tamanho: 40); Spacer(minLength: 8); Quem(c: c, foto: 30) }.padding(.horizontal, 18)
            Rua(c: c, escala: 0.86, pe: 20).frame(height: 88)
        }
        .padding(.top, 13).background(c.cores.fundo)
    }
}

/// A hora é o que a pessoa procura primeiro.
struct Chegada: View {
    let c: Contexto; let tamanho: CGFloat
    private var rotulo: String { c.motorista ? "Fim do trajeto às" : c.ilha ? "Chega às" : "\(c.attributes.nome) chega \(c.attributes.destino == "escola" ? "na escola" : "em casa") às" }
    var body: some View {
        if c.fim {
            VStack(alignment: .leading, spacing: 3) {
                Text(c.state.titulo).font(.system(size: tamanho * 0.55, weight: .bold)).tracking(-0.6).foregroundStyle(c.cores.texto).lineLimit(2).minimumScaleFactor(0.8)
                Text(c.state.texto).font(.system(size: 13)).foregroundStyle(c.cores.fraco).lineLimit(1)
            }
        } else {
            VStack(alignment: .leading, spacing: -3) {
                Text(rotulo).font(.system(size: 13)).foregroundStyle(c.cores.fraco).lineLimit(1).minimumScaleFactor(0.8)
                HStack(alignment: .firstTextBaseline, spacing: 7) {
                    Text(c.hora).font(.system(size: tamanho, weight: .bold)).monospacedDigit().tracking(-1.6).foregroundStyle(c.cores.texto).contentTransition(.numericText()).fixedSize()
                    if !c.motorista && !c.ilha { Text(c.faltam).font(.system(size: 13)).contentTransition(.numericText()).foregroundStyle(c.cores.fraco).lineLimit(1).minimumScaleFactor(0.8) }
                }
            }
        }
    }
}

/// Para os pais, quem dirige, em que veículo e a placa. Para o motorista, em que parada ele está.
struct Quem: View {
    let c: Contexto; let foto: CGFloat
    var body: some View {
        if c.motorista {
            if !c.fim {
                let p = c.state.selo.components(separatedBy: " de ")
                VStack(alignment: .trailing, spacing: -3) {
                    Text("Parada").font(.system(size: 13)).foregroundStyle(c.cores.fraco)
                    HStack(alignment: .firstTextBaseline, spacing: 1) {
                        Text(p[0]).font(.system(size: foto * 1.33, weight: .bold)).tracking(-1.6).foregroundStyle(c.cores.feito).contentTransition(.numericText())
                        if p.count > 1 { Text("/" + p[1]).font(.system(size: foto * 0.66, weight: .bold)).foregroundStyle(c.cores.fraco) }
                    }.monospacedDigit().fixedSize()
                }
            }
        } else if !c.fim {
            HStack(spacing: 8) {
                VStack(alignment: .trailing, spacing: 1) {
                    Text(c.attributes.motorista).font(.system(size: 14, weight: .bold)).foregroundStyle(c.cores.texto)
                    HStack(spacing: 5) {
                        if !c.attributes.modelo.isEmpty && !c.ilha { Text(c.attributes.modelo).font(.system(size: 12.5)).foregroundStyle(c.cores.fraco) }
                        if !c.attributes.placa.isEmpty { Text(c.attributes.placa).font(.system(size: 12.5, weight: .bold)).tracking(0.4).foregroundStyle(c.cores.texto).fixedSize() }
                    }
                }.lineLimit(1)
                Rosto(id: c.attributes.id, quem: "motorista", nome: c.attributes.motorista, fundo: Color(0x03282B)).frame(width: foto, height: foto)
            }
        }
    }
}

struct Rosto: View {
    let id: String; let quem: String; let nome: String; let fundo: Color
    /// Aro branco, para a foto que fica por cima de outra coisa.
    var aro: CGFloat = 0
    var body: some View {
        GeometryReader { g in
            ZStack {
                if let a = Fotos.arquivo(id, quem), let i = UIImage(contentsOfFile: a.path) { Image(uiImage: i).resizable().scaledToFill() }
                else { fundo; Text(nome.prefix(1).uppercased()).font(.system(size: g.size.height * 0.46, weight: .bold)).foregroundColor(.white) }
            }.frame(width: g.size.width, height: g.size.height).clipShape(Circle()).overlay(Circle().stroke(.white, lineWidth: aro))
        }
    }
}

/// A rua de ponta a ponta: o que já andou, as paradas que faltam, o veículo com o rosto da criança em cima e a chegada.
struct Rua: View {
    let c: Contexto
    var cores: Cores? = nil
    var escala: CGFloat = 1
    /// Distância da linha até o fim da área e folga da chegada até a borda.
    var pe: CGFloat = 20
    var margem: CGFloat = 18
    /// No widget pequeno: sem rosto e sem a chegada, só o veículo andando.
    var pequena = false

    /// A foto do veículo tem 4% de folga de cada lado e o chão a 3,5% do fim, onde fica a sombra.
    private var largura: CGFloat { (c.veiculo == "onibus" ? 153 : c.veiculo == "carro" ? 117 : 129) * escala }
    private var alturaDaFoto: CGFloat { largura * 1.08 * (c.veiculo == "onibus" ? 0.333 : c.veiculo == "carro" ? 0.379 : 0.434) }
    var body: some View {
        GeometryReader { g in
            let k: Cores = cores ?? c.cores
            let y: CGFloat = g.size.height - pe
            let chegada: CGFloat = g.size.width - margem - 13
            let fim: CGFloat = pequena ? g.size.width - 10 : chegada - 18
            let parte: CGFloat = CGFloat(min(100, max(0, c.state.pct))) / 100
            let anda: CGFloat = 10 + largura / 2 + max(0, fim - largura - 10) * parte
            let de: CGFloat = anda + largura / 2
            let vao: CGFloat = max(0, fim - de)
            let n: Int = c.fim || pequena ? 0 : min(6, c.state.antes)
            let baixo: CGFloat = y + 3.4 + largura * 0.035
            ZStack(alignment: .topLeading) {
                Rectangle().fill(k.falta).frame(width: max(0, (pequena ? g.size.width : chegada) - anda), height: 2.4).offset(x: anda, y: y - 1.2)
                Rectangle().fill(k.feito).frame(width: anda, height: 2.4).offset(x: 0, y: y - 1.2)
                if n > 0, vao > CGFloat(n) * 11 {
                    ForEach(1...n, id: \.self) { i in Circle().fill(k.miolo).overlay(Circle().stroke(k.feito, lineWidth: 1.8)).frame(width: 6.6, height: 6.6).position(x: de + vao * CGFloat(i) / CGFloat(n + 1), y: y) }
                }
                if !pequena {
                    Circle().stroke(k.feito.opacity(0.35), lineWidth: 1.6).frame(width: 34, height: 34).scaleEffect(c.state.pct % 2 == 0 ? 1 : 0.8).position(x: n > 0 ? de + vao / CGFloat(n + 1) : chegada, y: y)
                    Circle().fill(k.feito).frame(width: 26, height: 26).position(x: chegada, y: y)
                    Image(systemName: c.attributes.destino == "escola" ? "graduationcap.fill" : "house.fill").font(.system(size: 11.5, weight: .bold)).foregroundColor(k.icone).position(x: chegada, y: y)
                }
                Image(c.veiculo).resizable().frame(width: largura * 1.08, height: alturaDaFoto).position(x: anda, y: baixo - alturaDaFoto / 2)
                if !c.motorista && !c.fim && !pequena { Rosto(id: c.attributes.id, quem: "crianca", nome: c.attributes.nome, fundo: Color(0xEE3A6B), aro: 1.6).frame(width: 24, height: 24).position(x: anda, y: baixo - alturaDaFoto - 7) }
            }
            // O iPhone anima a troca de um estado para o outro (até 2 segundos): o veículo anda até o ponto novo.
            .animation(.timingCurve(0.25, 0.6, 0.3, 1, duration: 1.9), value: c.state.pct)
        }
    }
}
