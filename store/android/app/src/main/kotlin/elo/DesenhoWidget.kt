package br.elo

import android.content.Context
import android.graphics.*
import android.os.Build
import android.text.TextPaint
import android.text.TextUtils

/** O desenho do widget, em dp, para qualquer tamanho: 2 x 2 mostra uma coisa só; 4 x 2, a viagem ou a lista; mais alto, os dois. */
object DesenhoWidget {
    private fun branco(o: Double) = Color.argb((o * 255).toInt(), 255, 255, 255)

    /** O que se mexe fica fora da imagem parada: o veículo com o rosto e a onda da próxima parada. Tudo em dp. */
    class Camadas { var veiculo: RectF? = null; var tipo = "van"; var rosto: PointF? = null; var raio = 0f; var onda: PointF? = null; var ondaRaio = 0f }

    /** Com camadas, a imagem sai sem fundo e sem veículo, e as camadas dizem onde cada um entra. */
    fun faz(ctx: Context, s: Situacao, l: Int, a: Int, app: String = BuildConfig.APP, camadas: Camadas? = null): Bitmap {
        // O Android recusa imagem de widget muito grande: o limite abaixo cabe em todas as telas.
        val k = minOf(ctx.resources.displayMetrics.density, 3f, kotlin.math.sqrt(2_600_000f / (l * a))); val b = Bitmap.createBitmap((l * k).toInt(), (a * k).toInt(), Bitmap.Config.ARGB_8888); val x = Canvas(b); x.scale(k, k)
        Tela(ctx, x, l.toFloat(), a.toFloat(), app, camadas).pinta(s); return b
    }

    private class Tela(val ctx: Context, val x: Canvas, val l: Float, val a: Float, val app: String, val camadas: Camadas?) {
        val m = if (l < 150 || a < 130) 14f else 18f; val baixinho = a < 130; val cor = Desenho.cores.getValue(app); val fraco = cor.fraco; val forte = cor.feito; val inicial = if (app == "escola") "#7D0B30" else "#EE3A6B"
        fun letra(cor: Int, peso: Int, px: Float, onde: Paint.Align = Paint.Align.LEFT) = TextPaint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG).apply { color = cor; typeface = Desenho.letra(ctx, peso); textSize = px; textAlign = onde; if (px > 22) letterSpacing = -.035f }
        /** Diminui até caber em uma linha; se nem assim, corta no fim com reticências. */
        fun escreve(t: String, x0: Float, y: Float, larg: Float, p: TextPaint, minimo: Float = p.textSize * .62f) { while (p.textSize > minimo && p.measureText(t) > larg) p.textSize -= .5f; x.drawText(TextUtils.ellipsize(t, p, larg, TextUtils.TruncateAt.END).toString(), x0, y, p) }

        fun pinta(s: Situacao) {
            val raio = if (Build.VERSION.SDK_INT >= 31) (ctx.resources.getDimension(android.R.dimen.system_app_widget_background_radius) / ctx.resources.displayMetrics.density).coerceIn(16f, 28f) else 22f
            x.clipPath(Path().apply { addRoundRect(0f, 0f, l, a, raio, raio, Path.Direction.CW) })
            if (camadas == null) Desenho.fundo(x, l, a, cor)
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
            simbolo(l / 2 - lado, y, lado * 2, 1.0); escreve("Entre no app", l / 2, y + alto + 24, l - 2 * m, letra(cor.texto, 700, 18f, Paint.Align.CENTER))
            if (!baixinho) escreve("para acompanhar aqui", l / 2, y + alto + 43, l - 2 * m, letra(fraco, 400, 13f, Paint.Align.CENTER))
        }

        /** 2 x 2: o rosto ou o rótulo em cima, o que importa grande embaixo. */
        fun pequeno(s: Situacao) {
            val v = s.viagem; val w = l - 2 * m; if (l >= 140) atualizado(s, l - m, m + 10)
            if (v != null) {
                escreve(if (v.motorista) "Parada" else if (l < 140) "Chega às" else "${v.nome} chega às", m, m + 11, if (l >= 140) w - 44 else w, letra(fraco, 400, 13.5f), 11.5f)
                if (v.motorista) escreve(v.selo.replace(" de ", "/"), m - 1, m + 53, w, letra(forte, 700, 44f)) else escreve(Aviso.hora(v.chegada), m - 2, m + 53, w, letra(cor.texto, 700, 44f))
                escreve(if (v.motorista) "Fim às ${Aviso.hora(v.chegada)}" else Desenho.faltam(v.antes).let { if (l < 140) it.removePrefix("Faltam ") else it }, m, m + 73, w, letra(fraco, 400, 13.5f), 10f); rua(v, a - (if (baixinho) 7 else 22), !baixinho); return
            }
            val f = if (app == "pais" && s.nome.isNotEmpty()) minOf(46f, a * .3f) else 0f
            if (f > 0) Desenho.rosto(ctx, x, Imagens.doSite(s.foto), s.nome, m + f / 2 + 2, m + f / 2 + 2, f / 2, inicial, 2f)
            val texto = if (l < 140 && letra(fraco, 400, 9.5f).measureText(s.texto) > w) "" else s.texto
            val numero = s.grande.length <= 5; val baixo = a - m - (if (s.depois.isNotEmpty() && a > 150) 21f else if (texto.isEmpty()) -12f else 2f)
            if (baixo < a - m - 10) escreve(s.depois, m, a - m - 2, w, letra(if (app == "motorista") forte else fraco, 700, 12.5f), 10f)
            if (texto.isNotEmpty()) escreve(texto, m, baixo, w, letra(fraco, 400, 13f), 9.5f); escreve(s.grande, m, baixo - 19, w, letra(forte, 700, if (numero) 44f else 23f), if (l < 140) 10f else 12f)
            val topo = baixo - 19 - (if (numero) 41 else 24); if (topo > m + f + 6 || f == 0f) escreve(s.rotulo, m, if (f == 0f) m + 11 else topo, if (f == 0f && l >= 140) w - 46 else w, letra(if (f > 0) cor.texto else fraco, if (f > 0) 700 else 400, 13.5f), 11f)
        }

        /** O cartão da viagem, igual ao da tela bloqueada. Sobrou altura: o resto da lista vem embaixo. */
        fun viagem(s: Situacao) {
            val v = s.viagem!!; val resto = if (v.motorista) s.linhas else s.linhas.drop(1); val alto = if (a > l * .72f && resto.isNotEmpty()) (a - resto.size * 62f - m).coerceIn(l * .5f, l * .68f) else a
            x.save(); val k = maxOf(l / Desenho.L, .236f); x.scale(k, k); Desenho.em(ctx, x, v, l / k, alto / k, camadas == null); x.restore()
            camadas?.run { val r = Desenho.Rua(ctx, v, l / k, alto / k); val c = r.veiculo; tipo = v.tipo; veiculo = RectF(c.left * k, c.top * k, c.right * k, c.bottom * k); if (r.comRosto) { rosto = PointF(r.anda * k, r.rostoY * k); raio = 48 * k }; onda = PointF(r.parada(1) * k, r.y * k); ondaRaio = if (r.n == 0) 25f else 13f }
            if (!baixinho) atualizado(s, 0f, alto - 8, m); if (alto < a) linhas(resto, m, alto + 6, l - 2 * m, a - alto - 6 - m, 96f)
        }

        /** Pais: um filho aparece grande; com dois ou mais, um embaixo do outro. */
        fun familia(s: Situacao) {
            if (s.linhas.size > 1 && baixinho) { linhas(s.linhas, m, m - 3, l - 2 * m, a - 2 * m + 6); return }
            if (s.linhas.size > 1) { x.drawText("Meus filhos", m, m + 12, letra(fraco, 700, 13.5f)); atualizado(s, l - m, m + 11); linhas(s.linhas, m, m + 20, l - 2 * m, a - 2 * m - 18); return }
            val foto = if (s.nome.isEmpty()) null else Imagens.doSite(s.foto); val tem = s.nome.isNotEmpty()
            if (a > l * .8f && tem) {
                val w = l - 2 * m; val b = a - (if (s.depois.isEmpty()) 22 else 42)
                if (foto != null) retrato(foto, 0f, 0f, l, b - 80) else Desenho.rosto(ctx, x, null, s.nome, m + 48, m + 48, 48f, inicial, 0f)
                escreve(s.rotulo, m, b - 56, w - 50, letra(fraco, 700, 15f)); atualizado(s, l - m, b - 57); escreve(s.grande, m, b - 21, w, letra(cor.texto, 700, 35f)); escreve(s.texto, m, b, w, letra(fraco, 400, 15f)); if (s.depois.isNotEmpty()) escreve(s.depois, m, a - 20, w, letra(cor.texto, 700, 15f)); return
            }
            val lado = minOf(a, l * .4f); val f = if (tem && foto == null) minOf(if (baixinho) 68f else 84f, a - 2 * m - 4) else 0f; val cy = a / 2
            if (foto != null) retrato(foto, 0f, 0f, lado, a) else if (tem) Desenho.rosto(ctx, x, null, s.nome, m + f / 2, cy, f / 2, inicial, 0f) else simbolo(l - m - 70, a - m - 34, 70f, .9)
            val tx = if (foto != null) lado + 16 else if (tem) m + f + 18 else m; val w = l - tx - m; val bloco = if (s.depois.isEmpty()) 60f else 84f; var y = cy - bloco / 2 + 12
            escreve(s.rotulo, tx, y, w - (if (baixinho) 0 else 46), letra(fraco, 700, 14f)); y += 28; escreve(s.grande, tx, y, w, letra(cor.texto, 700, 27f), 15f); y += 20; escreve(s.texto, tx, y, w, letra(fraco, 400, 13.5f), 10f)
            if (s.depois.isNotEmpty()) escreve(s.depois, tx, y + 24, w, letra(cor.texto, 700, 13f), 11f); if (!baixinho) atualizado(s, l - m, m + 9)
        }

        /** A foto preenche a caixa inteira, cortando mais em cima: o sorriso aparece inteiro. */
        fun retrato(f: Bitmap, x0: Float, y0: Float, x1: Float, y1: Float) {
            val k = maxOf((x1 - x0) / f.width, (y1 - y0) / f.height); val w = f.width * k; val h = f.height * k; val px = (x0 + x1 - w) / 2; val py = y0 - (h - (y1 - y0)) * .85f
            x.save(); x.clipRect(x0, y0, x1, y1); x.drawBitmap(f, null, RectF(px, py, px + w, py + h), Paint(Paint.FILTER_BITMAP_FLAG or Paint.ANTI_ALIAS_FLAG)); x.restore()
        }

        /** Motorista e escola: o número de agora à esquerda e o dia à direita. Mais alto que largo: um embaixo do outro. */
        fun lista(s: Situacao) {
            val empilha = a > l * .72f && s.linhas.isNotEmpty(); val so = s.linhas.isEmpty() || baixinho; val w = if (so || empilha) l - 2 * m else l * .40f - m; val alto = if (empilha) 128f else a
            val bloco = (if (s.depois.isEmpty()) 74f else 94f) - (if (baixinho) 12 else 0); val pe = so && a > 200; var y = if (pe) a - m - bloco + 12 else (alto - bloco) / 2 + (if (baixinho) 9 else 12)
            escreve(s.rotulo, m, y, w - (if (empilha || so) 50 else 0), letra(fraco, 700, 13.5f), 11f); y += 41; escreve(s.grande, m, y, w, letra(forte, 700, if (baixinho) 40f else 46f)); y += (if (baixinho) 17 else 19); escreve(s.texto, m, y, w, letra(cor.texto, 400, 13.5f), 10.5f)
            if (s.depois.isNotEmpty()) escreve(s.depois, m, y + (if (baixinho) 17 else 20), w, letra(fraco, 700, 12.5f), 10f)
            if (empilha) { atualizado(s, l - m, m + 9); linhas(s.linhas, m, alto, l - 2 * m, a - alto - m); return }
            if (so) { atualizado(s, l - m, m + 9); if (pe) simbolo(m, m, 76f, 1.0) else if (l > 300) simbolo(l - m - 76, a - m - 37, 76f, 1.0); return }
            val cx = l * .40f + 12; x.drawText(if (app == "escola") "Transportes" else "Hoje", cx, m + 9, letra(fraco, 700, 12f)); atualizado(s, l - m, m + 9); linhas(s.linhas, cx, m + 16, l - cx - m, a - 2 * m - 14)
        }

        /** Só linhas inteiras: o que não coube fica no app. Sobrou altura, elas crescem. */
        fun linhas(todas: List<Linha>, x0: Float, y0: Float, w: Float, alto: Float, maior: Float = 132f) {
            val n = minOf(maxOf(1, (alto / 38).toInt()), todas.size); val h = minOf(alto / n, maior); val z = if (w < 240) 1f else (h / 52).coerceIn(1f, if (maior > 100) 1.8f else 1.5f); val motorista = app == "motorista"
            val coluna = if (motorista) todas.maxOf { letra(cor.texto, 700, 17f * z).measureText(it.hora) } + 12 else 0f
            todas.take(n).forEachIndexed { i, r ->
                val y = y0 + h * i; val cy = y + h / 2; if (i > 0) x.drawLine(x0, y, x0 + w, y, Paint().apply { color = cor.falta; strokeWidth = .8f }); var tx = x0 + coluna
                if (motorista) x.drawText(r.hora, x0, cy + 6 * z, letra(if (r.tom == "ok") branco(.55) else cor.texto, 700, 17f * z))
                else { val f = minOf(18f * z, h / 2 - 4); if (r.tom == "van" && camadas != null && camadas.onda == null) { camadas.onda = PointF(x0 + f + 1.5f, cy); camadas.ondaRaio = f * 1.6f }; Desenho.rosto(ctx, x, Imagens.doSite(r.foto), r.nome, x0 + f + 1.5f, cy, f, inicial, 0f); tx += 2 * f + 12 * z }
                val placa = if (app == "escola" && w > 240) r.hora else ""; val pw = if (placa.isEmpty()) 0f else letra(fraco, 700, 12f * z).measureText(placa) + 10
                if (placa.isNotEmpty()) x.drawText(placa, x0 + w, cy + 4 * z, letra(fraco, 700, 12f * z, Paint.Align.RIGHT))
                escreve(r.nome, tx, cy - 2.5f * z, x0 + w - tx - pw, letra(if (motorista && r.tom == "ok") branco(.62) else cor.texto, 700, 14f * z), 11.5f)
                val tom = when (r.tom) { "van" -> forte; "falta" -> Color.parseColor(when (app) { "pais" -> "#7A1233"; "escola" -> "#FFE08A"; else -> "#FFC9A8" }); else -> fraco }
                escreve(r.texto, tx, cy + 13 * z, x0 + w - tx - pw, letra(tom, if (r.tom != "van") 400 else 700, 12.5f * z), 10f)
            }
        }

        /** A rua em miniatura, de ponta a ponta, com o veículo no ponto em que ele está. */
        fun rua(v: Cartao, y: Float, comVeiculo: Boolean) {
            val i = if (comVeiculo) Imagens.doApp(ctx, "${v.tipo}.webp") else null; val vl = when (v.tipo) { "onibus" -> 108f; "carro" -> 84f; else -> 92f } * (l / 164f).coerceIn(.8f, 1.1f); val lv = vl * 1.08f; val cx = 10 + vl / 2 + (l - 20 - vl) * v.pct / 100f; val chao = y + 3 + vl * .035f
            val p = Paint(Paint.ANTI_ALIAS_FLAG); p.color = cor.falta; x.drawRect(0f, y - 1.3f, l, y + 1.3f, p); p.color = forte; x.drawRect(0f, y - 1.3f, cx, y + 1.3f, p)
            val onde = i?.let { RectF(cx - lv / 2, chao - lv * it.height / it.width, cx + lv / 2, chao) } ?: return
            if (camadas != null) { camadas.tipo = v.tipo; camadas.veiculo = onde } else x.drawBitmap(i, null, onde, Paint(Paint.FILTER_BITMAP_FLAG or Paint.ANTI_ALIAS_FLAG))
        }

        /** De que hora é o que está escrito: sem sinal, a pessoa sabe que pode ter mudado. */
        fun atualizado(s: Situacao, direita: Float, y: Float, esquerda: Float = -1f) {
            if (s.hora.isEmpty()) return; val p = letra(fraco, 400, 10.5f, Paint.Align.RIGHT); val dir = if (esquerda >= 0) esquerda + 12 + p.measureText(s.hora) else direita; x.drawText(s.hora, dir, y, p); val cx = dir - p.measureText(s.hora) - 8; val cy = y - 3.8f
            val t = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = fraco; style = Paint.Style.STROKE; strokeWidth = 1.2f; strokeCap = Paint.Cap.ROUND }; x.drawArc(RectF(cx - 3.6f, cy - 3.6f, cx + 3.6f, cy + 3.6f), -40f, 285f, false, t)
            x.drawPath(Path().apply { moveTo(cx + 4.6f, cy - 5f); lineTo(cx + 4.4f, cy - 1.4f); lineTo(cx + 1f, cy - 2.2f); close() }, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = fraco })
        }
        fun simbolo(px: Float, py: Float, larg: Float, o: Double) { Imagens.doApp(ctx, "elo.png")?.let { x.drawBitmap(it, null, RectF(px, py, px + larg, py + larg * it.height / it.width), Paint(Paint.FILTER_BITMAP_FLAG or Paint.ANTI_ALIAS_FLAG).apply { alpha = (o * 255).toInt(); colorFilter = PorterDuffColorFilter(forte, PorterDuff.Mode.SRC_IN) }) } }
    }
}
