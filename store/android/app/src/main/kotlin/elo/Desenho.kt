package br.elo

import android.content.Context
import android.graphics.*
import android.text.TextPaint
import android.text.TextUtils

/** O mesmo cartão de artifacts/elo-crianca/public/cartao.js, no Canvas do Android. Mudou lá, muda aqui. */
object Desenho {
    const val L = 1440; const val A = 720
    private const val M = 76f
    /** Comprimento de cada veículo na rua. A foto tem 4% de folga de cada lado e o chão a 3,5% do fim, onde fica a sombra. */
    private val comprimento = mapOf("van" to 540f, "carro" to 490f, "onibus" to 640f)
    private val letras = HashMap<Int, Typeface>()
    internal fun letra(c: Context, peso: Int) = synchronized(letras) { letras.getOrPut(peso) { runCatching { Typeface.createFromAsset(c.assets, "fontes/inter-$peso.ttf") }.getOrDefault(if (peso > 400) Typeface.DEFAULT_BOLD else Typeface.DEFAULT) } }

    /** Uma cor por app: fundo, tinta do texto, tinta do detalhe, linha que falta, linha andada, miolo da parada e ícone. */
    internal class Cores(a: String, b: String, texto: String, fraco: String, val falta: Int, feito: String, miolo: String, icone: String) { val a = Color.parseColor(a); val b = Color.parseColor(b); val texto = Color.parseColor(texto); val fraco = Color.parseColor(fraco); val feito = Color.parseColor(feito); val miolo = Color.parseColor(miolo); val icone = Color.parseColor(icone) }
    internal val cores = mapOf(
        "pais" to Cores("#1FD3CB", "#04B0AA", "#03282B", "#06373B", 0x3803282B, "#03282B", "#0CBBB5", "#FFFFFF"),
        "motorista" to Cores("#262D2F", "#0B0E0F", "#FFFFFF", "#B4BEC0", 0x33FFFFFF, "#19D3CB", "#121617", "#0B0E0F"),
        "escola" to Cores("#DB2A64", "#B9184B", "#FFFFFF", "#FFEAF0", 0x4DFFFFFF, "#FFFFFF", "#CE245B", "#B9184B"),
    )
    internal fun fundo(x: Canvas, l: Float, a: Float, c: Cores) = x.drawRect(0f, 0f, l, a, Paint().apply { isDither = true; shader = LinearGradient(0f, 0f, l * .2f, a, c.a, c.b, Shader.TileMode.CLAMP) })
    internal fun faltam(n: Int) = if (n > 1) "Faltam $n paradas" else if (n == 1) "Falta 1 parada" else "Próxima parada"

    fun faz(ctx: Context, v: Cartao, comVeiculo: Boolean = true): Bitmap = Bitmap.createBitmap(L, A, Bitmap.Config.ARGB_8888).also { val x = Canvas(it); fundo(x, L.toFloat(), A.toFloat(), cores.getValue(if (v.motorista) "motorista" else "pais")); em(ctx, x, v, L.toFloat(), A.toFloat(), comVeiculo) }

    /** Onde cada coisa da rua fica: serve para a imagem inteira e para as camadas que se mexem. */
    internal class Rua(ctx: Context, v: Cartao, larg: Float, alto: Float) {
        val baixo = alto < 560; val y = alto - (if (baixo) 80 else 112); val vL = (comprimento[v.tipo] ?: 540f) * (if (baixo) .48f else ((alto - 360) / 360).coerceIn(.55f, 1f)); val chegada = larg - M - 52; val fim = chegada - 52
        val anda = 44 + vL / 2 + (fim - 22 - vL - 44) * (if (v.fim) 100 else v.pct) / 100f; val frente = anda + vL / 2; val n = if (v.fim || fim - frente <= minOf(6, v.antes) * 44) 0 else minOf(6, v.antes)
        fun parada(i: Int) = if (i > n) chegada else frente + (fim - frente) * i / (n + 1)
        val foto = Imagens.doApp(ctx, "${v.tipo}.webp"); val lv = vL * 1.08f; val av = foto?.let { lv * it.height / it.width } ?: 0f; val chao = y + 14 + vL * .035f
        val veiculo = RectF(anda - lv / 2, chao - av, anda + lv / 2, chao); val rostoY = chao - av - 34; val comRosto = !v.motorista && !v.fim && !baixo
    }

    /** Em qualquer largura e altura: a hora fica em cima e a rua embaixo, de ponta a ponta. Quem chama pinta o fundo. */
    fun em(ctx: Context, x: Canvas, v: Cartao, larg: Float, alto: Float, comVeiculo: Boolean = true) {
        val m = v.motorista; val cor = cores.getValue(if (m) "motorista" else "pais"); val estreito = larg < 1300; val rua = Rua(ctx, v, larg, alto)
        fun escreve(t: String, px: Float, py: Float, peso: Int, tam: Float, tinta: Int, onde: Paint.Align = Paint.Align.LEFT, junto: Float = 0f, maximo: Float = 0f): Float {
            val p = TextPaint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG).apply { color = tinta; typeface = letra(ctx, peso); textSize = tam; textAlign = onde; letterSpacing = junto / tam }
            val d = if (maximo > 0) TextUtils.ellipsize(t, p, maximo, TextUtils.TruncateAt.END).toString() else t; x.drawText(d, px, py, p); return p.measureText(d)
        }
        val direita = Paint.Align.RIGHT

        // A hora é o que a pessoa procura primeiro.
        if (v.fim) { escreve(v.titulo, M, 176f, 700, 92f, cor.texto, junto = -3f, maximo = larg - 2 * M); if (v.texto.isNotEmpty()) escreve(v.texto, M, 250f, 400, 52f, cor.fraco, maximo = larg - 2 * M) }
        else {
            escreve(if (m) (if (estreito) "Fim às" else "Fim do trajeto às") else if (estreito) "Chega às" else v.nome.ifEmpty { "Seu filho" }.let { q -> val t = "$q chega ${if (v.escola) "na escola" else "em casa"} às"; if (TextPaint().apply { typeface = letra(ctx, 400); textSize = 52f }.measureText(t) > 690) "$q chega às" else t }, M, 116f, 400, 52f, cor.fraco, maximo = 690f)
            val h = escreve(Aviso.hora(v.chegada), M - 8, 270f, 700, 172f, cor.texto, junto = -7f); if (!m) escreve(faltam(v.antes), M + h + 26, 270f, 400, 50f, cor.fraco)
        }
        if (m && !v.fim) {
            val (n, t) = v.selo.split(" de ").let { it[0] to it.getOrElse(1) { "" } }; val lt = if (t.isEmpty()) 0f else escreve("/$t", larg - M, 270f, 700, 84f, cor.fraco, direita, -2f)
            escreve("Parada", larg - M, 116f, 400, 52f, cor.fraco, direita); escreve(n, larg - M - lt - 4, 270f, 700, 172f, cor.feito, direita, -7f)
        } else if (!v.fim && v.quem.isNotEmpty()) {
            // Quem dirige, em que veículo e a placa: a família confere antes de a criança subir.
            val r = 58f; val cx = larg - M - r; val dir = cx - r - 26; rosto(ctx, x, Imagens.doSite(v.fotoQuem), v.quem, cx, 126f, r, "#03282B", 0f)
            escreve(v.quem, dir, if (v.placa.isEmpty()) 143f else 114f, 700, 52f, cor.texto, direita, -.5f, 430f)
            if (v.placa.isNotEmpty()) { val lp = escreve(v.placa, dir, 176f, 700, 46f, cor.texto, direita, 1.5f); if (v.modelo.isNotEmpty() && !estreito) escreve(v.modelo, dir - lp - 16, 176f, 400, 46f, cor.fraco, direita, maximo = 300f) }
        }

        // A rua: o que já andou, as paradas que faltam e a chegada.
        val y = rua.y; val p = Paint(Paint.ANTI_ALIAS_FLAG); p.color = cor.falta; x.drawRect(rua.anda, y - 5, rua.chegada, y + 5, p); p.color = cor.feito; x.drawRect(0f, y - 5, rua.anda, y + 5, p)
        for (i in 1..rua.n) { val px = rua.parada(i); p.style = Paint.Style.FILL; p.color = cor.miolo; x.drawCircle(px, y, 13f, p); p.style = Paint.Style.STROKE; p.strokeWidth = 7f; p.color = cor.feito; x.drawCircle(px, y, 13f, p) }
        p.style = Paint.Style.FILL; p.color = cor.feito; x.drawCircle(rua.chegada, y, 52f, p); destino(x, rua.chegada, y + (if (v.escola) 5 else 1), .92f, v.escola, cor.icone)
        if (!comVeiculo) return
        rua.foto?.let { x.drawBitmap(it, null, rua.veiculo, Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)) }
        // O rosto da criança em cima do veículo, como no mapa.
        if (rua.comRosto) rosto(ctx, x, Imagens.doSite(v.foto), v.nome, rua.anda, rua.rostoY, 48f, "#EE3A6B")
    }

    internal fun rosto(ctx: Context, x: Canvas, foto: Bitmap?, nome: String, cx: Float, cy: Float, r: Float, fundo: String, aro: Float = 6f) {
        if (aro > 0) x.drawCircle(cx, cy, r + aro, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE })
        if (foto != null) { x.drawBitmap(Aviso.redonda(foto, maxOf(240, (2 * r).toInt())), null, RectF(cx - r, cy - r, cx + r, cy + r), Paint(Paint.FILTER_BITMAP_FLAG or Paint.ANTI_ALIAS_FLAG)); return }
        x.drawCircle(cx, cy, r, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.parseColor(fundo) })
        val p = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE; typeface = letra(ctx, 700); textSize = r; textAlign = Paint.Align.CENTER }; x.drawText(nome.trim().take(1).ifEmpty { "E" }.uppercase(), cx, cy - (p.ascent() + p.descent()) / 2, p)
    }

    internal fun destino(x: Canvas, cx: Float, cy: Float, k: Float, escola: Boolean, cor: Int) {
        val f = Path(); fun liga(vararg p: Float) { f.moveTo(p[0], p[1]); for (i in 2 until p.size step 2) f.lineTo(p[i], p[i + 1]) }
        if (escola) { liga(-26f, 22f, -26f, -4f, 0f, -20f, 26f, -4f, 26f, 22f); f.close(); liga(0f, -20f, 0f, -34f, 14f, -30f, 0f, -26f); liga(-7f, 22f, -7f, 6f, 7f, 6f, 7f, 22f) }
        else { liga(-26f, -2f, 0f, -25f, 26f, -2f); liga(-19f, -7f, -19f, 22f, 19f, 22f, 19f, -7f); liga(-6f, 22f, -6f, 7f, 6f, 7f, 6f, 22f) }
        x.save(); x.translate(cx, cy); x.scale(k, k); x.drawPath(f, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = cor; style = Paint.Style.STROKE; strokeWidth = 6.5f; strokeJoin = Paint.Join.ROUND; strokeCap = Paint.Cap.ROUND }); x.restore()
    }

    /** Ícone do fim da barra no Android 16. */
    fun chegada(escola: Boolean, cor: Int): Bitmap = Bitmap.createBitmap(144, 144, Bitmap.Config.ARGB_8888).also { destino(Canvas(it), 72f, 76f, 2f, escola, cor) }
}
