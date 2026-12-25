package br.elo

import android.content.Context
import android.graphics.*
import android.os.Build
import android.text.TextPaint
import android.text.TextUtils

/** O mesmo cartão de artifacts/elo-crianca/public/cartao.js, no Canvas do Android. Mudou lá, muda aqui. */
object Desenho {
    const val L = 1440; const val A = 720
    private const val M = 72f
    private val comprimento = mapOf("van" to 450f, "carro" to 400f, "onibus" to 540f)
    private val letras = HashMap<Int, Typeface>()
    internal fun letra(c: Context, peso: Int) = synchronized(letras) { letras.getOrPut(peso) { runCatching { Typeface.createFromAsset(c.assets, "fontes/inter-$peso.ttf") }.getOrDefault(if (peso > 400) Typeface.DEFAULT_BOLD else Typeface.DEFAULT) } }
    private fun branco(opaco: Double) = Color.argb((opaco * 255).toInt(), 255, 255, 255)

    fun faz(ctx: Context, v: Cartao): Bitmap = Bitmap.createBitmap(L, A, Bitmap.Config.ARGB_8888).also { em(ctx, Canvas(it), v, A.toFloat(), true) }

    /** Em qualquer altura: a hora fica em cima e a rua embaixo. O widget usa sem o fundo, que ele mesmo pinta. */
    fun em(ctx: Context, x: Canvas, v: Cartao, alto: Float, comFundo: Boolean) {
        fun tinta(cor: Int) = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG).apply { color = cor }
        fun texto(cor: Int, peso: Int, px: Float, onde: Paint.Align = Paint.Align.LEFT, junto: Float = 0f) = TextPaint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG).apply { color = cor; typeface = letra(ctx, peso); textSize = px; textAlign = onde; letterSpacing = junto / px }
        fun cabe(t: String, p: TextPaint, largura: Float) = TextUtils.ellipsize(t, p, largura, TextUtils.TruncateAt.END).toString()

        val m = v.motorista; val feito = if (m) Color.parseColor("#04C6BF") else Color.WHITE; val fraco = branco(if (m) .72 else .88); val rua = Color.parseColor(if (m) "#050707" else "#04474D")
        val veiculo = Imagens.doApp(ctx, "${v.tipo}.webp"); val vL = comprimento[v.tipo] ?: 450f; val vA = veiculo?.let { vL * it.height / it.width } ?: 180f
        val y = alto - 132; val fim = L - M - 118; val ini = M - 8; val anda = ini + vL / 2 + (fim - 26 - vL - ini) * (if (v.fim) 100 else v.pct) / 100f

        if (comFundo) x.drawRect(0f, 0f, L.toFloat(), alto, Paint().apply { shader = LinearGradient(0f, 0f, L * .5f, alto, Color.parseColor(if (m) "#2A3437" else "#0BB3AD"), Color.parseColor(if (m) "#0B0E0F" else "#04666D"), Shader.TileMode.CLAMP); isDither = true })
        x.drawRect(0f, 0f, L.toFloat(), if (comFundo) alto else alto + 600, Paint().apply { shader = RadialGradient(anda, y - 90, 520f, if (m) Color.argb(51, 4, 198, 191) else branco(.26), if (m) Color.argb(0, 4, 198, 191) else branco(.0), Shader.TileMode.CLAMP); isDither = true })

        // A hora é o que a pessoa procura primeiro.
        if (v.fim) { val p = texto(Color.WHITE, 800, 96f); x.drawText(cabe(v.titulo, p, L - 2 * M), M, 178f, p) }
        else { x.drawText(if (m) "Fim do trajeto" else "Chega às", M + 4, 104f, texto(fraco, 400, 42f)); x.drawText(Aviso.hora(v.chegada), M - 6, 252f, texto(Color.WHITE, 800, 168f, junto = -5f)) }
        if (m && !v.fim) {
            val (n, t) = v.selo.split(" de ").let { it[0] to it.getOrElse(1) { "" } }; val total = texto(branco(.5), 700, 76f, Paint.Align.RIGHT)
            x.drawText("Parada", L - M, 104f, texto(fraco, 400, 42f, Paint.Align.RIGHT)); if (t.isNotEmpty()) x.drawText("/$t", L - M, 252f, total)
            x.drawText(n, L - M - (if (t.isEmpty()) 0f else total.measureText("/$t") + 6), 252f, texto(feito, 800, 168f, Paint.Align.RIGHT, -5f))
        } else if (!v.fim && v.quem.isNotEmpty()) {
            // Quem dirige, em que veículo e a placa: a família confere antes de a criança subir.
            val r = 60f; val cx = L - M - r; rosto(ctx, x, Imagens.doSite(v.fotoQuem), v.quem, cx, 118f, r, "#0B2F33")
            val nome = texto(Color.WHITE, 700, 46f, Paint.Align.RIGHT); x.drawText(cabe(v.quem, nome, 460f), cx - r - 30, if (v.placa.isEmpty()) 134f else 98f, nome)
            if (v.placa.isNotEmpty()) {
                val pp = texto(Color.parseColor("#0B1F1E"), 800, 38f, Paint.Align.CENTER, 2f); val lp = pp.measureText(v.placa) + 40; val px = cx - r - 30 - lp
                x.drawRoundRect(px, 120f, px + lp, 184f, 10f, 10f, tinta(Color.WHITE)); x.save(); x.clipRect(px, 120f, px + lp, 133f); x.drawRoundRect(px, 120f, px + lp, 184f, 10f, 10f, tinta(Color.parseColor("#1A4FA3"))); x.restore(); x.drawText(v.placa, px + lp / 2 + 1, 173f, pp)
                if (v.modelo.isNotEmpty()) { val pm = texto(fraco, 400, 38f, Paint.Align.RIGHT); x.drawText(cabe(v.modelo, pm, 300f), px - 22, 167f, pm) }
            }
        }

        // A rua: o que já andou, as paradas que faltam e a chegada.
        x.drawRoundRect(M - 30, y - 16, L - M + 30, y + 42, 29f, 29f, tinta(rua))
        x.drawLine(M, y + 13, maxOf(M + 1, anda), y + 13, tinta(feito).apply { strokeWidth = 12f; strokeCap = Paint.Cap.ROUND })
        val de = anda + vL / 2; run { val p = tinta(branco(if (m) .42 else .55)); var i = de + 20; while (i < fim - 30) { x.drawCircle(i, y + 13, 4f, p); i += 24 } }
        val n = if (v.fim) 0 else minOf(6, v.antes); val vao = fim - 20 - de
        if (vao > n * 40) for (i in 1..n) { val px = de + vao * i / (n + 1); x.drawCircle(px, y + 13, 24f, tinta(rua)); x.drawCircle(px, y + 13, 15f, tinta(Color.WHITE)) }
        val dx = L - M - 50; gota(x, dx, y - 26, 66f, y + 58, 24f, 28f); destino(x, dx, y - 22, 1.2f, v.escola, Color.parseColor(if (m) "#0A0A0A" else "#067C82"))

        // Sombra macia no chão e o veículo.
        x.save(); x.translate(anda, y + 6); x.scale(1f, .09f); x.drawCircle(0f, 0f, vL * .56f, Paint().apply { shader = RadialGradient(0f, 0f, vL * .56f, intArrayOf(0xBF000000.toInt(), 0xBF000000.toInt(), 0x6B000000, 0), floatArrayOf(0f, .18f, .75f, 1f), Shader.TileMode.CLAMP) }); x.restore()
        veiculo?.let { x.drawBitmap(it, null, RectF(anda - vL / 2, y - vA + 14, anda + vL / 2, y + 14), tinta(Color.WHITE)) }
        if (!m && !v.fim) { val r = 50f; val by = y - vA - r - 6; gota(x, anda, by, r + 6, by + r + 24, 16f, 22f); rosto(ctx, x, Imagens.doSite(v.foto), v.nome, anda, by, r, "#EE3A6B") }
        Imagens.doApp(ctx, "elo.png")?.let { val am = 74f * it.height / it.width; x.drawBitmap(it, null, RectF(M, alto - am - 22, M + 74, alto - 22f), tinta(Color.WHITE).apply { alpha = 230 }) }
    }

    /** Círculo branco com ponta embaixo, usado no rosto e na chegada. */
    private fun gota(x: Canvas, cx: Float, cy: Float, r: Float, ponta: Float, meia: Float, sombra: Float) {
        val f = Path().apply { addCircle(cx, cy, r, Path.Direction.CW); op(Path().apply { moveTo(cx - meia, cy + r * .85f); lineTo(cx, ponta); lineTo(cx + meia, cy + r * .85f); close() }, Path.Op.UNION) }
        x.drawPath(f, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE; if (Build.VERSION.SDK_INT >= 28) setShadowLayer(sombra * .6f, 0f, sombra * .4f, 0x59000000) })
    }

    internal fun rosto(ctx: Context, x: Canvas, foto: Bitmap?, nome: String, cx: Float, cy: Float, r: Float, fundo: String, aro: Float = 6f) {
        x.drawCircle(cx, cy, r + aro, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE })
        if (foto != null) { x.drawBitmap(Aviso.redonda(foto, maxOf(240, (2 * r).toInt())), null, RectF(cx - r, cy - r, cx + r, cy + r), Paint(Paint.FILTER_BITMAP_FLAG or Paint.ANTI_ALIAS_FLAG)); return }
        x.drawCircle(cx, cy, r, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.parseColor(fundo) })
        val p = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE; typeface = letra(ctx, 700); textSize = r; textAlign = Paint.Align.CENTER }; x.drawText(nome.trim().take(1).ifEmpty { "E" }.uppercase(), cx, cy - (p.ascent() + p.descent()) / 2, p)
    }

    private fun destino(x: Canvas, cx: Float, cy: Float, k: Float, escola: Boolean, cor: Int) {
        val f = Path(); fun liga(vararg p: Float) { f.moveTo(p[0], p[1]); for (i in 2 until p.size step 2) f.lineTo(p[i], p[i + 1]) }
        if (escola) { liga(-26f, 22f, -26f, -4f, 0f, -20f, 26f, -4f, 26f, 22f); f.close(); liga(0f, -20f, 0f, -34f, 14f, -30f, 0f, -26f); liga(-7f, 22f, -7f, 6f, 7f, 6f, 7f, 22f) }
        else { liga(-26f, -2f, 0f, -25f, 26f, -2f); liga(-19f, -7f, -19f, 22f, 19f, 22f, 19f, -7f); liga(-6f, 22f, -6f, 7f, 6f, 7f, 6f, 22f) }
        x.save(); x.translate(cx, cy); x.scale(k, k); x.drawPath(f, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = cor; style = Paint.Style.STROKE; strokeWidth = 6f; strokeJoin = Paint.Join.ROUND; strokeCap = Paint.Cap.ROUND }); x.restore()
    }

    /** Ícone do fim da barra no Android 16. */
    fun chegada(escola: Boolean, cor: Int): Bitmap = Bitmap.createBitmap(144, 144, Bitmap.Config.ARGB_8888).also { destino(Canvas(it), 72f, 76f, 2f, escola, cor) }
}
