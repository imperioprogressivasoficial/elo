package br.elo

import android.content.Context
import android.graphics.*
import android.os.Build
import android.text.TextPaint
import android.text.TextUtils

/** O desenho do widget, em dp, para qualquer tamanho: 2 x 2 mostra uma coisa só; 4 x 2, a viagem ou a lista; mais alto, os dois. */
object DesenhoWidget {
    private val cores = mapOf("pais" to ("#0A9691" to "#044B51"), "motorista" to ("#2A3437" to "#0B0E0F"), "escola" to ("#E63768" to "#8E0F38"))
    private fun branco(o: Double) = Color.argb((o * 255).toInt(), 255, 255, 255)
    private val fraco = branco(.86); private val marca = Color.parseColor("#04C6BF")

    fun faz(ctx: Context, s: Situacao, l: Int, a: Int, app: String = BuildConfig.APP): Bitmap {
        // O Android recusa imagem de widget muito grande: o limite abaixo cabe em todas as telas.
        val k = minOf(ctx.resources.displayMetrics.density, 3f, kotlin.math.sqrt(2_600_000f / (l * a))); val b = Bitmap.createBitmap((l * k).toInt(), (a * k).toInt(), Bitmap.Config.ARGB_8888); val x = Canvas(b); x.scale(k, k)
        Tela(ctx, x, l.toFloat(), a.toFloat(), app).pinta(s); return b
    }

    private class Tela(val ctx: Context, val x: Canvas, val l: Float, val a: Float, val app: String) {
        val m = if (l < 150 || a < 130) 13f else 16f; val baixinho = a < 130; val forte = if (app == "motorista") marca else Color.WHITE
        fun letra(cor: Int, peso: Int, px: Float, onde: Paint.Align = Paint.Align.LEFT) = TextPaint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG).apply { color = cor; typeface = Desenho.letra(ctx, peso); textSize = px; textAlign = onde; if (px > 26) letterSpacing = -.03f }
        /** Diminui até caber em uma linha; se nem assim, corta no fim com reticências. */
        fun escreve(t: String, x0: Float, y: Float, larg: Float, p: TextPaint, minimo: Float = p.textSize * .62f) { while (p.textSize > minimo && p.measureText(t) > larg) p.textSize -= .5f; x.drawText(TextUtils.ellipsize(t, p, larg, TextUtils.TruncateAt.END).toString(), x0, y, p) }

        fun pinta(s: Situacao) {
            val raio = if (Build.VERSION.SDK_INT >= 31) (ctx.resources.getDimension(android.R.dimen.system_app_widget_background_radius) / ctx.resources.displayMetrics.density).coerceIn(16f, 28f) else 22f
            x.clipPath(Path().apply { addRoundRect(0f, 0f, l, a, raio, raio, Path.Direction.CW) })
            val (de, ate) = cores.getValue(app)
            x.drawRect(0f, 0f, l, a, Paint().apply { isDither = true; shader = LinearGradient(0f, 0f, l * .55f, a, Color.parseColor(de), Color.parseColor(ate), Shader.TileMode.CLAMP) })
            val brilho = when (app) { "motorista" -> 0x04C6BF; "escola" -> 0xFF9DBB; else -> 0x2FE0D8 }
            x.drawRect(0f, 0f, l, a, Paint().apply { isDither = true; shader = RadialGradient(l * .92f, 0f, maxOf(l, a) * .7f, brilho or (72 shl 24), brilho, Shader.TileMode.CLAMP) })
            val largo = l >= 230
            when {
                s.entrar -> entrar()
                largo && s.viagem != null -> viagem(s)
                !largo -> pequeno(s)
                app == "pais" -> familia(s)
                else -> lista(s)
            }
        }

        fun entrar() {
            val lado = minOf(a * .27f, l * .3f, 62f); val alto = lado * .47f * 2; val t = if (baixinho) alto + 26 else alto + 48; val y = (a - t) / 2
            simbolo(l / 2 - lado, y, lado * 2, 1.0); escreve("Entre no app", l / 2, y + alto + 24, l - 2 * m, letra(Color.WHITE, 800, 18f, Paint.Align.CENTER))
            if (!baixinho) escreve("para acompanhar aqui", l / 2, y + alto + 43, l - 2 * m, letra(fraco, 400, 13f, Paint.Align.CENTER))
        }

        /** 2 x 2: o rosto ou o rótulo em cima, o que importa grande embaixo. */
        fun pequeno(s: Situacao) {
            val v = s.viagem; val w = l - 2 * m; if (l >= 140) atualizado(s, l - m, m + 10)
            if (v != null) {
                x.drawText(if (v.motorista) "Parada" else "Chega às", m, m + 11, letra(fraco, 400, 13f))
                if (v.motorista) escreve(v.selo.replace(" de ", "/"), m, m + 52, w, letra(marca, 800, 40f)) else escreve(Aviso.hora(v.chegada), m, m + 52, w, letra(Color.WHITE, 800, 40f))
                val linha = if (v.motorista) "Fim às ${Aviso.hora(v.chegada)}" else if (v.antes > 0) "${v.nome}, ${v.antes} ${if (v.antes == 1) "parada" else "paradas"} antes" else "${v.nome}, próxima parada"
                escreve(linha, m, m + 71, w, letra(fraco, 400, 13f), 10f); rua(v, m, a - m - (if (baixinho) 4 else 8), w, !baixinho); return
            }
            val f = if (app == "pais" && s.nome.isNotEmpty()) minOf(46f, a * .3f) else 0f
            if (f > 0) Desenho.rosto(ctx, x, Imagens.doSite(s.foto), s.nome, m + f / 2 + 2, m + f / 2 + 2, f / 2, "#EE3A6B", 2f)
            val numero = s.grande.length <= 5; val baixo = a - m - (if (s.depois.isNotEmpty() && a > 150) 21f else 2f)
            if (baixo < a - m - 10) escreve(s.depois, m, a - m - 2, w, letra(if (app == "motorista") marca else fraco, 700, 12.5f), 10f)
            escreve(s.texto, m, baixo, w, letra(fraco, 400, 13f), 9.5f); escreve(s.grande, m, baixo - 19, w, letra(forte, 800, if (numero) 44f else 23f), 12f)
            val topo = baixo - 19 - (if (numero) 41 else 24); if (topo > m + f + 6 || f == 0f) escreve(s.rotulo, m, if (f == 0f) maxOf(m + 11, minOf(topo, m + 26)) else topo, if (f == 0f && l >= 140) w - 46 else w, letra(if (f > 0) Color.WHITE else fraco, if (f > 0) 700 else 400, 13.5f), 11f)
        }

        /** O cartão da viagem, igual ao da tela bloqueada. Sobrou altura: o resto da lista vem embaixo. */
        fun viagem(s: Situacao) {
            val v = s.viagem!!; val resto = if (v.motorista) s.linhas else s.linhas.drop(1); val alto = if (a > l * .72f && resto.isNotEmpty()) (a - resto.size * 62f - m).coerceIn(l * .5f, l * .68f) else a
            x.save(); x.scale(l / Desenho.L, l / Desenho.L); Desenho.em(ctx, x, v, alto * Desenho.L / l, false); x.restore()
            if (!baixinho) atualizado(s, m + 62, alto - 7); if (alto < a) linhas(resto, m, alto + 6, l - 2 * m, a - alto - 6 - m)
        }

        /** Pais: um filho aparece grande; com dois ou mais, um embaixo do outro. */
        fun familia(s: Situacao) {
            if (s.linhas.size > 1 && baixinho) { linhas(s.linhas, m, m - 3, l - 2 * m, a - 2 * m + 6); return }
            if (s.linhas.size > 1) { x.drawText("Meus filhos", m, m + 12, letra(fraco, 700, 13.5f)); atualizado(s, l - m, m + 11); linhas(s.linhas, m, m + 20, l - 2 * m, a - 2 * m - 18); return }
            if (a > l * .8f && s.nome.isNotEmpty()) {
                val f = minOf(a - 176f, l * .56f); Desenho.rosto(ctx, x, Imagens.doSite(s.foto), s.nome, m + f / 2 + 3, m + f / 2 + 6, f / 2, "#EE3A6B", 4f); atualizado(s, l - m, m + 9); val w = l - 2 * m; val b = a - m - (if (s.depois.isEmpty()) 6 else 32)
                escreve(s.rotulo, m, b - 62, w, letra(fraco, 700, 17f)); escreve(s.grande, m, b - 26, w, letra(Color.WHITE, 800, 36f)); escreve(s.texto, m, b, w, letra(fraco, 400, 16f)); if (s.depois.isNotEmpty()) escreve(s.depois, m, a - m - 4, w, letra(Color.WHITE, 700, 15.5f)); return
            }
            val tem = s.nome.isNotEmpty(); val f = if (tem) minOf(if (baixinho) 68f else 84f, a - 2 * m - 4) else 0f; val cy = a / 2; if (tem) Desenho.rosto(ctx, x, Imagens.doSite(s.foto), s.nome, m + f / 2 + 2, cy, f / 2, "#EE3A6B", 3f) else simbolo(l - m - 70, a - m - 34, 70f, .9)
            val tx = if (tem) m + f + 18 else m; val w = l - tx - m; val bloco = if (s.depois.isEmpty()) 60f else 84f; var y = cy - bloco / 2 + 12
            escreve(s.rotulo, tx, y, w - (if (baixinho) 0 else 46), letra(fraco, 700, 14f)); y += 28; escreve(s.grande, tx, y, w, letra(Color.WHITE, 800, 27f), 15f); y += 20; escreve(s.texto, tx, y, w, letra(fraco, 400, 13.5f), 10f)
            if (s.depois.isNotEmpty()) escreve(s.depois, tx, y + 24, w, letra(Color.WHITE, 700, 13f), 11f); if (!baixinho) atualizado(s, l - m, m + 9)
        }

        /** Motorista e escola: o número de agora à esquerda e o dia à direita. Mais alto que largo: um embaixo do outro. */
        fun lista(s: Situacao) {
            val empilha = a > l * .72f && s.linhas.isNotEmpty(); val so = s.linhas.isEmpty() || baixinho; val w = if (so || empilha) l - 2 * m else l * .40f - m; val alto = if (empilha) 128f else a
            val bloco = (if (s.depois.isEmpty()) 74f else 94f) - (if (baixinho) 12 else 0); var y = (alto - bloco) / 2 + (if (baixinho) 9 else 12)
            escreve(s.rotulo, m, y, w - (if (empilha || so) 50 else 0), letra(fraco, 700, 13.5f), 11f); y += 41; escreve(s.grande, m, y, w, letra(forte, 800, if (baixinho) 40f else 46f)); y += (if (baixinho) 17 else 19); escreve(s.texto, m, y, w, letra(Color.WHITE, 400, 13.5f), 10.5f)
            if (s.depois.isNotEmpty()) escreve(s.depois, m, y + (if (baixinho) 17 else 20), w, letra(fraco, 700, 12.5f), 10f)
            if (empilha) { atualizado(s, l - m, m + 9); linhas(s.linhas, m, alto, l - 2 * m, a - alto - m); return }
            if (so) { atualizado(s, l - m, m + 9); if (l > 300 || a > 200) simbolo(l - m - 76, a - m - 37, 76f, .92); return }
            val cx = l * .40f + 12; x.drawText(if (app == "escola") "Transportes" else "Hoje", cx, m + 9, letra(fraco, 700, 12f)); atualizado(s, l - m, m + 9); linhas(s.linhas, cx, m + 16, l - cx - m, a - 2 * m - 14)
        }

        /** Só linhas inteiras: o que não coube fica no app. Sobrou altura, elas crescem. */
        fun linhas(todas: List<Linha>, x0: Float, y0: Float, w: Float, alto: Float) {
            val n = minOf(maxOf(1, (alto / 38).toInt()), todas.size); val h = minOf(alto / n, 96f); val z = if (w < 240) 1f else (h / 52).coerceIn(1f, 1.5f); val motorista = app == "motorista"
            val coluna = if (motorista) todas.maxOf { letra(Color.WHITE, 800, 17f * z).measureText(it.hora) } + 12 else 0f
            todas.take(n).forEachIndexed { i, r ->
                val y = y0 + h * i; val cy = y + h / 2; if (i > 0) x.drawLine(x0, y, x0 + w, y, Paint().apply { color = branco(.16); strokeWidth = .8f }); var tx = x0 + coluna
                if (motorista) x.drawText(r.hora, x0, cy + 6 * z, letra(if (r.tom == "ok") branco(.55) else Color.WHITE, 800, 17f * z))
                else { val f = minOf(18f * z, h / 2 - 4); Desenho.rosto(ctx, x, Imagens.doSite(r.foto), r.nome, x0 + f + 1.5f, cy, f, if (app == "escola") "#5E0A26" else "#EE3A6B", 1.5f); tx += 2 * f + 12 * z }
                val placa = if (app == "escola" && w > 240) r.hora else ""; val pw = if (placa.isEmpty()) 0f else letra(fraco, 700, 12f * z).measureText(placa) + 10
                if (placa.isNotEmpty()) x.drawText(placa, x0 + w, cy + 4 * z, letra(fraco, 700, 12f * z, Paint.Align.RIGHT))
                escreve(r.nome, tx, cy - 2.5f * z, x0 + w - tx - pw, letra(if (motorista && r.tom == "ok") branco(.62) else Color.WHITE, 700, 14f * z), 11.5f)
                val cor = when (r.tom) { "van" -> if (motorista) marca else Color.parseColor("#FFE08A"); "falta" -> Color.parseColor("#FFC9A8"); else -> fraco }
                escreve(r.texto, tx, cy + 13 * z, x0 + w - tx - pw, letra(cor, if (r.tom == "van") 700 else 400, 12.5f * z), 10f)
            }
        }

        /** A rua em miniatura, com o veículo no ponto em que ele está. */
        fun rua(v: Cartao, x0: Float, y: Float, w: Float, comVeiculo: Boolean) {
            val i = Imagens.doApp(ctx, "${v.tipo}.webp"); val vl = when (v.tipo) { "onibus" -> 78f; "carro" -> 60f; else -> 66f }; val va = i?.let { vl * it.height / it.width } ?: 26f; val cx = x0 + (w - vl) * v.pct / 100f + vl / 2
            val p = Paint(Paint.ANTI_ALIAS_FLAG).apply { strokeWidth = 5f; strokeCap = Paint.Cap.ROUND; color = Color.argb(90, 0, 0, 0) }; x.drawLine(x0 + 3, y + 4, x0 + w - 3, y + 4, p); p.color = forte; x.drawLine(x0 + 3, y + 4, maxOf(x0 + 4, cx), y + 4, p)
            if (comVeiculo) i?.let { x.drawBitmap(it, null, RectF(cx - vl / 2, y - va + 5, cx + vl / 2, y + 5), Paint(Paint.FILTER_BITMAP_FLAG or Paint.ANTI_ALIAS_FLAG)) }
        }

        /** De que hora é o que está escrito: sem sinal, a pessoa sabe que pode ter mudado. */
        fun atualizado(s: Situacao, dir: Float, y: Float) {
            if (s.hora.isEmpty()) return; val p = letra(branco(.72), 400, 10.5f, Paint.Align.RIGHT); x.drawText(s.hora, dir, y, p); val cx = dir - p.measureText(s.hora) - 8; val cy = y - 3.8f
            val t = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = branco(.72); style = Paint.Style.STROKE; strokeWidth = 1.2f; strokeCap = Paint.Cap.ROUND }; x.drawArc(RectF(cx - 3.6f, cy - 3.6f, cx + 3.6f, cy + 3.6f), -40f, 285f, false, t)
            x.drawPath(Path().apply { moveTo(cx + 4.6f, cy - 5f); lineTo(cx + 4.4f, cy - 1.4f); lineTo(cx + 1f, cy - 2.2f); close() }, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = branco(.72) })
        }
        fun simbolo(px: Float, py: Float, larg: Float, o: Double) { Imagens.doApp(ctx, "elo.png")?.let { x.drawBitmap(it, null, RectF(px, py, px + larg, py + larg * it.height / it.width), Paint(Paint.FILTER_BITMAP_FLAG or Paint.ANTI_ALIAS_FLAG).apply { alpha = (o * 255).toInt() }) } }
    }
}
