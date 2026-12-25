import ImageIO
import SwiftUI
import UniformTypeIdentifiers
import WidgetKit

/// O widget da tela inicial e da tela bloqueada. O servidor diz o que mostrar (artifacts/api-server/src/routes/widget.ts), o iPhone desenha.
struct WidgetDoElo: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "EloWidget", provider: Fonte()) { e in Quadro(e: e).widgetURL(URL(string: Fonte.casa + e.s.url)) }
            .configurationDisplayName(Marca.nome).description(Marca.descricao)
            .supportedFamilies([.systemSmall, .systemMedium, .systemLarge, .accessoryRectangular])
            .contentMarginsDisabled()
    }
}

private enum Marca {
    #if PAIS
    static let app = "pais", inicio = "/", nome = "ELO Criança", descricao = "Onde seu filho está e a que horas o transporte chega."
    static let cores = Cores.pais
    #elseif MOTORISTA
    static let app = "motorista", inicio = "/motorista", nome = "ELO Motorista", descricao = "Seu próximo trajeto e a parada de agora."
    static let cores = Cores.motorista
    #else
    static let app = "escola", inicio = "/painel", nome = "ELO Escola", descricao = "Quantos alunos já chegaram e onde está cada transporte."
    static let cores = Cores.escola
    #endif
    static let inicial = app == "escola" ? Color(0x7D0B30) : Color(0xEE3A6B)
}

// MARK: o que vem do servidor

struct Linha: Codable, Hashable { var id: String; var nome: String; var texto: String; var foto: String; var tom: String; var hora: String }
struct ViagemDoWidget: Codable, Hashable {
    var id: String; var viagem: String; var para: String; var titulo: String; var texto: String; var selo: String; var pct: Int; var chegada: Int; var destino: String
    var nome: String; var foto: String?; var antes: Int; var tipo: String; var motorista: String; var fotoMotorista: String?; var placa: String; var modelo: String
    var contexto: Contexto {
        Contexto(attributes: ViagemAttributes(id: id, viagem: viagem, para: para, destino: destino, nome: nome, tipo: tipo, motorista: motorista, placa: placa, modelo: modelo, foto: foto, fotoMotorista: fotoMotorista),
                 state: ViagemAttributes.ContentState(titulo: titulo, texto: texto, selo: selo, pct: pct, chegada: chegada, antes: antes))
    }
}
struct Situacao: Codable, Hashable {
    var entrar = true; var url = Marca.inicio; var voltar = 900; var hora = ""; var viagem: ViagemDoWidget?
    var rotulo = ""; var grande = ""; var texto = ""; var depois = ""; var nome = ""; var foto = ""; var linhas: [Linha] = []
}

struct Entrada: TimelineEntry { let date: Date; var s: Situacao }

struct Fonte: TimelineProvider {
    static let casa = "https://elo.imperioacademyoficial.com"
    private static var guarda: UserDefaults? { UserDefaults(suiteName: Fotos.grupo) }

    func placeholder(in c: Context) -> Entrada { Entrada(date: Date(), s: Exemplo.situacao) }
    func getSnapshot(in c: Context, completion: @escaping (Entrada) -> Void) {
        if c.isPreview { completion(Entrada(date: Date(), s: Exemplo.situacao)); return }
        Task { completion(Entrada(date: Date(), s: await Self.busca())) }
    }
    func getTimeline(in c: Context, completion: @escaping (Timeline<Entrada>) -> Void) {
        Task {
            let s = await Self.busca(), agora = Date(); var quando = [Entrada(date: agora, s: s)]
            // O widget só se mexe quando troca de um momento para outro: começa no ponto em que o veículo estava e anda até o de agora.
            if let v = s.viagem {
                let g = Self.guarda, antes = g?.string(forKey: "andou\(c.family.rawValue)")?.components(separatedBy: " ") ?? []
                if antes.count == 2, antes[0] == v.viagem, let p = Int(antes[1]), p < v.pct { var velho = s; velho.viagem?.pct = p; quando = [Entrada(date: agora, s: velho), Entrada(date: agora.addingTimeInterval(1.5), s: s)] }
                g?.set("\(v.viagem) \(v.pct)", forKey: "andou\(c.family.rawValue)")
            }
            // Sem notícia por 20 minutos, a previsão já não vale: fica o último acontecimento, com a hora dele.
            if s.viagem != nil { var velha = s; velha.viagem = nil; quando.append(Entrada(date: agora.addingTimeInterval(20 * 60), s: velha)) }
            completion(Timeline(entries: quando, policy: .after(agora.addingTimeInterval(TimeInterval(max(300, s.voltar))))))
        }
    }

    private static func busca() async -> Situacao {
        guard let g = guarda, let segredo = g.string(forKey: "segredo") else { return Situacao() }
        var p = URLRequest(url: URL(string: casa + "/api/widget")!, timeoutInterval: 10); p.httpMethod = "POST"; p.setValue("application/json", forHTTPHeaderField: "Content-Type")
        p.httpBody = try? JSONSerialization.data(withJSONObject: ["app": Marca.app, "segredo": segredo])
        if let (d, r) = try? await URLSession.shared.data(for: p), (r as? HTTPURLResponse)?.statusCode == 200, let s = try? JSONDecoder().decode(Situacao.self, from: d) {
            g.set(d, forKey: "widget"); g.set(Date(), forKey: "widget-em"); await fotos(s, g); return s
        }
        guard let d = g.data(forKey: "widget"), var s = try? JSONDecoder().decode(Situacao.self, from: d) else { return Situacao() }
        if Date().timeIntervalSince(g.object(forKey: "widget-em") as? Date ?? .distantPast) > 20 * 60 { s.viagem = nil }
        return s
    }

    /// O widget não baixa imagem enquanto desenha: as fotos ficam prontas antes, pequenas, na pasta do app.
    private static func fotos(_ s: Situacao, _ g: UserDefaults) async {
        var lista: [(String, String, String)] = [("widget", "crianca", s.foto)] + s.linhas.map { ("linha-" + $0.id, "crianca", $0.foto) }
        if let v = s.viagem { lista += [(v.id, "crianca", v.foto ?? ""), (v.id, "motorista", v.fotoMotorista ?? "")] }
        for (id, quem, caminho) in lista {
            guard let onde = Fotos.arquivo(id, quem) else { continue }
            let chave = "foto:\(id):\(quem)", qual = caminho.components(separatedBy: "?")[0]
            if qual.isEmpty { try? FileManager.default.removeItem(at: onde); g.removeObject(forKey: chave); continue }
            if g.string(forKey: chave) == qual, FileManager.default.fileExists(atPath: onde.path) { continue }
            guard caminho.hasPrefix("/"), !caminho.hasPrefix("//"), let url = URL(string: casa + caminho), let (d, r) = try? await URLSession.shared.data(from: url), (r as? HTTPURLResponse)?.statusCode == 200,
                  let f = CGImageSourceCreateWithData(d as CFData, nil), let i = CGImageSourceCreateThumbnailAtIndex(f, 0, [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true, kCGImageSourceThumbnailMaxPixelSize: id == "widget" ? 900 : 260] as CFDictionary),
                  let saida = CGImageDestinationCreateWithURL(onde as CFURL, UTType.jpeg.identifier as CFString, 1, nil) else { continue }
            CGImageDestinationAddImage(saida, i, nil); if CGImageDestinationFinalize(saida) { g.set(qual, forKey: chave) }
        }
    }
}

// MARK: desenho

private struct Quadro: View {
    let e: Entrada
    @Environment(\.widgetFamily) private var tamanho
    private var s: Situacao { e.s }
    var body: some View {
        if tamanho == .accessoryRectangular { TelaBloqueada(s: s).fundo(Color.clear) }
        else { conteudo.foregroundStyle(Marca.cores.texto).padding(16).frame(maxWidth: .infinity, maxHeight: .infinity).fundo(Marca.cores.fundo) }
    }
    @ViewBuilder private var conteudo: some View {
        if s.entrar { Entrar() }
        else if tamanho == .systemSmall { Pequeno(s: s) }
        else if let v = s.viagem { ComViagem(s: s, v: v, alto: tamanho == .systemLarge).transition(.push(from: .leading)) }
        else if Marca.app == "pais" { Familia(s: s, cabem: tamanho == .systemLarge ? 5 : 2) }
        else { Lista(s: s, alto: tamanho == .systemLarge) }
    }
}

private extension View {
    @ViewBuilder func fundo<V: View>(_ v: V) -> some View { if #available(iOS 17.0, *) { containerBackground(for: .widget) { v } } else { background(v) } }
}

private struct Entrar: View {
    var body: some View {
        VStack(spacing: 5) {
            Image("Simbolo").renderingMode(.template).resizable().scaledToFit().frame(height: 34).foregroundStyle(Marca.cores.feito).padding(.bottom, 6)
            Text("Entre no app").font(.system(size: 17, weight: .bold)); Text("para acompanhar aqui").font(.system(size: 13)).foregroundStyle(Marca.cores.fraco)
        }.lineLimit(1).minimumScaleFactor(0.8)
    }
}

/// De que hora é o que está escrito: sem sinal, a pessoa sabe que pode ter mudado.
private struct Atualizado: View {
    let hora: String
    var body: some View { if !hora.isEmpty { HStack(spacing: 3) { Image(systemName: "arrow.clockwise").font(.system(size: 8.5, weight: .semibold)); Text(hora).font(.system(size: 10.5)).monospacedDigit() }.foregroundStyle(Marca.cores.fraco).fixedSize().accessibilityLabel("Atualizado às \(hora)") } }
}

private struct Pequeno: View {
    let s: Situacao
    private func falta(_ v: ViagemDoWidget) -> String {
        if v.para == "motorista" { return "Fim às " + Hora.de(v.chegada) }
        return v.contexto.faltam
    }
    var body: some View {
        if let v = s.viagem {
            VStack(alignment: .leading, spacing: 0) {
                HStack(alignment: .top) { Text(v.para == "motorista" ? "Parada" : v.nome + " chega às").font(.system(size: 13)).foregroundStyle(Marca.cores.fraco); Spacer(); Atualizado(hora: s.hora) }
                Text(v.para == "motorista" ? v.selo.replacingOccurrences(of: " de ", with: "/") : Hora.de(v.chegada)).font(.system(size: 42, weight: .bold)).monospacedDigit().tracking(-1.6).foregroundStyle(Marca.cores.feito)
                Text(falta(v)).font(.system(size: 13)).foregroundStyle(Marca.cores.fraco)
                Spacer(minLength: 0); Rua(c: v.contexto, cores: Marca.cores, escala: 0.7, pe: 20, pequena: true).frame(height: 58).padding(.horizontal, -16).padding(.bottom, -16)
            }.lineLimit(1).minimumScaleFactor(0.75)
        } else {
            VStack(alignment: .leading, spacing: 1) {
                HStack(alignment: .top) {
                    if Marca.app == "pais" && !s.nome.isEmpty { Rosto(id: "widget", quem: "crianca", nome: s.nome, fundo: Marca.inicial, aro: 2).frame(width: 46, height: 46) } else { Text(s.rotulo).font(.system(size: 13.5)).foregroundStyle(Marca.cores.fraco) }
                    Spacer(minLength: 4); Atualizado(hora: s.hora)
                }
                Spacer(minLength: 4)
                if Marca.app == "pais" { Text(s.rotulo).font(.system(size: 13.5, weight: .bold)) }
                Text(s.grande).font(.system(size: s.grande.count <= 5 ? 42 : 23, weight: .bold)).tracking(-0.5).minimumScaleFactor(0.6)
                Text(s.texto).font(.system(size: 13)).contentTransition(.numericText()).foregroundStyle(Marca.cores.fraco)
                if !s.depois.isEmpty { Text(s.depois).font(.system(size: 12.5, weight: .bold)).foregroundStyle(Marca.cores.feito) }
            }.lineLimit(1).minimumScaleFactor(0.75).frame(maxWidth: .infinity, alignment: .leading)
        }
    }
}

/// O cartão da viagem, igual ao da tela bloqueada. No grande, o resto da lista vem embaixo.
private struct ComViagem: View {
    let s: Situacao; let v: ViagemDoWidget; let alto: Bool
    var body: some View {
        let resto = v.para == "motorista" ? s.linhas : Array(s.linhas.dropFirst())
        VStack(spacing: 0) {
            HStack(alignment: .top) { Chegada(c: v.contexto, tamanho: 40); Spacer(minLength: 8); Quem(c: v.contexto, foto: 30) }
            Rua(c: v.contexto, cores: Marca.cores, escala: 0.86, pe: 28).frame(height: alto ? 104 : nil).padding(.horizontal, -16).padding(.bottom, alto ? 0 : -16)
                .overlay(alignment: .bottomLeading) { Atualizado(hora: s.hora).padding(.bottom, alto ? 6 : -10) }
            if alto { Linhas(linhas: Array(resto.prefix(3)), folga: true); Spacer(minLength: 0) }
        }
    }
}

/// A foto da criança de ponta a ponta. O corte é mais em cima: o sorriso aparece inteiro.
private struct Retrato: View {
    let i: UIImage
    var body: some View {
        GeometryReader { g in
            let k: CGFloat = max(g.size.width / max(1, i.size.width), g.size.height / max(1, i.size.height)), l: CGFloat = i.size.width * k, h: CGFloat = i.size.height * k
            Image(uiImage: i).resizable().frame(width: l, height: h).offset(x: (g.size.width - l) / 2, y: (g.size.height - h) * 0.85).frame(width: g.size.width, height: g.size.height, alignment: .topLeading).clipped()
        }
    }
}

/// Um filho aparece grande; com dois ou mais, um embaixo do outro.
private struct Familia: View {
    let s: Situacao; let cabem: Int
    private var foto: UIImage? { s.foto.isEmpty ? nil : Fotos.arquivo("widget", "crianca").flatMap { UIImage(contentsOfFile: $0.path) } }
    var body: some View {
        if s.linhas.count > 1 {
            VStack(alignment: .leading, spacing: 6) {
                HStack { Text("Meus filhos").font(.system(size: 13.5, weight: .bold)).foregroundStyle(Marca.cores.fraco); Spacer(); Atualizado(hora: s.hora) }
                Linhas(linhas: Array(s.linhas.prefix(cabem)), folga: cabem > 2); if cabem > 2 { Spacer(minLength: 0) }
            }
        } else if cabem > 2 && !s.nome.isEmpty {
            VStack(alignment: .leading, spacing: 2) {
                if let f = foto { Retrato(i: f).padding(.horizontal, -16).padding(.top, -16).padding(.bottom, 10) }
                else { Rosto(id: "widget", quem: "crianca", nome: s.nome, fundo: Marca.inicial).frame(width: 96, height: 96); Spacer(minLength: 6) }
                HStack { Text(s.rotulo).font(.system(size: 15, weight: .bold)).foregroundStyle(Marca.cores.fraco); Spacer(minLength: 4); Atualizado(hora: s.hora) }
                Text(s.grande).font(.system(size: 34, weight: .bold)).tracking(-1); Text(s.texto).font(.system(size: 15)).foregroundStyle(Marca.cores.fraco)
                if !s.depois.isEmpty { Text(s.depois).font(.system(size: 15, weight: .bold)).padding(.top, 2) }
            }.lineLimit(1).minimumScaleFactor(0.7)
        } else {
            HStack(spacing: 16) {
                if let f = foto { Retrato(i: f).frame(width: 128).padding(.vertical, -16).padding(.leading, -16) }
                else if !s.nome.isEmpty { Rosto(id: "widget", quem: "crianca", nome: s.nome, fundo: Marca.inicial).frame(width: 82, height: 82) }
                VStack(alignment: .leading, spacing: 2) {
                    HStack { Text(s.rotulo).font(.system(size: 14, weight: .bold)).foregroundStyle(Marca.cores.fraco); Spacer(minLength: 4); Atualizado(hora: s.hora) }
                    Text(s.grande).font(.system(size: 26, weight: .bold)).tracking(-0.8); Text(s.texto).font(.system(size: 13.5)).foregroundStyle(Marca.cores.fraco)
                    if !s.depois.isEmpty { Text(s.depois).font(.system(size: 13, weight: .bold)).padding(.top, 5) }
                }.lineLimit(1).minimumScaleFactor(0.7)
            }.frame(maxHeight: .infinity)
        }
    }
}

/// Motorista e escola: o número de agora e o dia ao lado, ou embaixo no grande.
private struct Lista: View {
    let s: Situacao; let alto: Bool
    private var numero: some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(s.rotulo).font(.system(size: 13.5, weight: .bold)).foregroundStyle(Marca.cores.fraco)
            Text(s.grande).font(.system(size: 44, weight: .bold)).monospacedDigit().tracking(-1).contentTransition(.numericText()).foregroundStyle(Marca.cores.feito)
            Text(s.texto).font(.system(size: 13.5)); if !s.depois.isEmpty { Text(s.depois).font(.system(size: 12.5, weight: .bold)).foregroundStyle(Marca.cores.fraco) }
        }.lineLimit(1).minimumScaleFactor(0.7).frame(maxWidth: .infinity, alignment: .leading)
    }
    var body: some View {
        if alto || s.linhas.isEmpty {
            VStack(alignment: .leading, spacing: 10) { HStack(alignment: .top) { numero; Atualizado(hora: s.hora) }; Linhas(linhas: Array(s.linhas.prefix(4)), folga: alto); if alto { Spacer(minLength: 0) } }
        } else {
            HStack(spacing: 14) {
                numero.frame(width: 116)
                VStack(alignment: .leading, spacing: 4) { HStack { Text(Marca.app == "escola" ? "Transportes" : "Hoje").font(.system(size: 12, weight: .bold)).foregroundStyle(Marca.cores.fraco); Spacer(); Atualizado(hora: s.hora) }; Linhas(linhas: Array(s.linhas.prefix(3))) }
            }
        }
    }
}

private struct Linhas: View {
    let linhas: [Linha]
    /// No widget grande com poucas linhas, elas crescem.
    var folga = false
    private var z: CGFloat { folga && linhas.count < 4 ? 1.4 : 1 }
    private func cor(_ tom: String) -> Color {
        switch tom {
        case "van": return Marca.cores.feito
        case "falta": return Color(Marca.app == "pais" ? 0x7A1233 : Marca.app == "escola" ? 0xFFE08A : 0xFFC9A8)
        default: return Marca.cores.fraco
        }
    }
    var body: some View {
        VStack(spacing: 0) {
            ForEach(Array(linhas.enumerated()), id: \.offset) { i, r in
                if i > 0 { Rectangle().fill(Marca.cores.falta).frame(height: 0.7) }
                HStack(spacing: 10) {
                    if Marca.app == "motorista" { Text(r.hora).font(.system(size: 16 * z, weight: .bold)).monospacedDigit().opacity(r.tom == "ok" ? 0.55 : 1) }
                    else { Rosto(id: "linha-" + r.id, quem: "crianca", nome: r.nome, fundo: Marca.inicial).frame(width: 32 * z, height: 32 * z) }
                    VStack(alignment: .leading, spacing: 0) {
                        Text(r.nome).font(.system(size: 14 * z, weight: .bold)).opacity(Marca.app == "motorista" && r.tom == "ok" ? 0.62 : 1)
                        Text(r.texto).font(.system(size: 12.5 * z, weight: r.tom == "van" ? .bold : .regular)).foregroundStyle(cor(r.tom))
                    }.lineLimit(1).minimumScaleFactor(0.8)
                    Spacer(minLength: 0)
                }.padding(.vertical, folga ? 8 * z : 4).accessibilityElement(children: .combine)
            }
        }
    }
}

/// Tela bloqueada: três linhas, na cor que o iPhone escolher. O nome some com o celular travado, se a pessoa preferir assim nos Ajustes.
private struct TelaBloqueada: View {
    let s: Situacao
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if s.entrar { Text("ELO").font(.headline).widgetAccentable(); Text("Entre no app") }
            else if let v = s.viagem { Text(v.para == "motorista" ? "Parada \(v.selo)" : v.nome).font(.headline).widgetAccentable(); Text(v.para == "motorista" ? "Fim às \(Hora.de(v.chegada))" : v.titulo); Text(v.texto).opacity(0.8) }
            else { Text(s.rotulo).font(.headline).widgetAccentable(); Text(Marca.app == "pais" ? s.grande : "\(s.grande) \(s.texto)"); Text(Marca.app == "pais" ? s.texto : s.depois).opacity(0.8) }
        }.lineLimit(1).minimumScaleFactor(0.8).frame(maxWidth: .infinity, alignment: .leading).privacySensitive()
    }
}

/// O que aparece na galeria, antes de a pessoa colocar o widget.
private enum Exemplo {
    static var situacao: Situacao {
        #if PAIS
        return Situacao(entrar: false, hora: "11:48", rotulo: "Lucas", grande: "Na escola", texto: "Desembarcou às 06:55", depois: "Sai da escola às 12:00", nome: "Lucas", linhas: [])
        #elseif MOTORISTA
        return Situacao(entrar: false, hora: "11:20", rotulo: "Saída da escola", grande: "12:00", texto: "8 alunos", depois: "Volta para casa", linhas: [Linha(id: "a", nome: "Ida para a escola", texto: "Feito", foto: "", tom: "ok", hora: "07:00"), Linha(id: "b", nome: "Volta para casa", texto: "8 alunos", foto: "", tom: "nada", hora: "12:00")])
        #else
        return Situacao(entrar: false, hora: "06:54", rotulo: "Na escola", grande: "32", texto: "de 40 alunos", depois: "6 no transporte", linhas: [Linha(id: "a", nome: "Carlos", texto: "A caminho, 6 a bordo", foto: "", tom: "van", hora: ""), Linha(id: "b", nome: "Sandra", texto: "Chegou às 06:52", foto: "", tom: "ok", hora: "")])
        #endif
    }
}
