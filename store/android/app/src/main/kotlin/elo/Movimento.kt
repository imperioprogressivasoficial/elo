package br.elo

import android.content.Context
import android.graphics.*
import android.net.Uri
import android.os.Build
import androidx.annotation.RequiresApi
import androidx.core.content.FileProvider
import java.io.ByteArrayOutputStream
import java.io.File

/** O cartão em movimento (Android 12 a 15): as rodas giram e um brilho corre até a próxima parada. O sistema só anima com o aviso aberto. */
object Movimento {
    val veiculos = mapOf("van" to intArrayOf(R.drawable.van_0, R.drawable.van_1, R.drawable.van_2, R.drawable.van_3, R.drawable.van_4, R.drawable.van_5), "carro" to intArrayOf(R.drawable.carro_0, R.drawable.carro_1, R.drawable.carro_2, R.drawable.carro_3, R.drawable.carro_4, R.drawable.carro_5), "onibus" to intArrayOf(R.drawable.onibus_0, R.drawable.onibus_1, R.drawable.onibus_2, R.drawable.onibus_3, R.drawable.onibus_4, R.drawable.onibus_5))
    private const val QUADROS = 24; private const val TEMPO = 70; private const val L = 1080; private const val A = 540

    /** Fica na pasta particular do app só enquanto a viagem dura; ela leva a foto da criança. */
    private fun pasta(c: Context) = File(c.cacheDir, "avisos").apply { mkdirs() }
    fun apaga(c: Context, v: Int) { pasta(c).listFiles { f -> f.name.startsWith("$v-") }?.forEach { it.delete() } }

    @RequiresApi(31) fun arquivo(c: Context, v: Cartao): Uri? = runCatching {
        val n = Aviso.numero(v.id); val antigos = pasta(c).listFiles { f -> f.name.startsWith("$n-") }?.sortedBy { it.lastModified() }.orEmpty(); antigos.dropLast(1).forEach { it.delete() }
        val f = File(pasta(c), "$n-${System.currentTimeMillis()}.webp"); f.writeBytes(faz(c, v))
        // Quem desenha a barra de avisos é outro programa do Android: ele precisa de permissão para abrir este arquivo.
        FileProvider.getUriForFile(c, "${c.packageName}.arquivos", f).also { c.grantUriPermission("com.android.systemui", it, android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION) }
    }.getOrNull()

    @RequiresApi(30) fun faz(c: Context, v: Cartao): ByteArray {
        val k = L / Desenho.L.toFloat(); val rua = Desenho.Rua(c, v, Desenho.L.toFloat(), Desenho.A.toFloat()); val cor = Desenho.cores.getValue(if (v.motorista) "motorista" else "pais")
        val base = Desenho.faz(c, v, false); val rodas = veiculos.getValue(if (v.tipo in veiculos) v.tipo else "van").map { BitmapFactory.decodeResource(c.resources, it, BitmapFactory.Options().apply { inScaled = false }) }
        // Só a faixa da rua muda de um quadro para o outro: o resto vai uma vez só.
        val topo = (((rua.y - 90) * k).toInt() / 2) * 2; val faixa = ((((rua.y + 90) * k).toInt() - topo) / 2) * 2
        val de = rua.frente + 6; val ate = rua.parada(1) - (if (rua.n == 0) 52 else 20)
        val s = ByteArrayOutputStream(); s.write("ANIM".toByteArray()); s.n(6, 4); s.n(0xFFFFFFFF.toInt().toLong(), 4); s.n(0, 2)
        for (q in 0 until QUADROS) {
            val alto = if (q == 0) A else faixa; val y0 = if (q == 0) 0 else topo; val b = Bitmap.createBitmap(L, alto, Bitmap.Config.ARGB_8888); val x = Canvas(b); x.translate(0f, -y0.toFloat()); x.scale(k, k)
            x.drawBitmap(base, 0f, 0f, null)
            if (ate - de > 24) { val t = q / QUADROS.toFloat(); val px = de + (ate - de) * t; val forca = (minOf(t, 1 - t) * 4).coerceAtMost(1f); x.drawRect(maxOf(de, px - 70), rua.y - 5, px, rua.y + 5, Paint().apply { shader = LinearGradient(px - 70, 0f, px, 0f, cor.feito and 0xFFFFFF, Color.argb((255 * forca).toInt(), Color.red(cor.feito), Color.green(cor.feito), Color.blue(cor.feito)), Shader.TileMode.CLAMP) }) }
            val t = (q + QUADROS * 2 / 3) % QUADROS / QUADROS.toFloat(); val r = (if (rua.n == 0) 52 else 16) + 30 * t; x.drawCircle(rua.parada(1), rua.y, r, Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = 6f; color = cor.feito; alpha = (150 * (1 - t)).toInt() })
            x.drawBitmap(rodas[q % rodas.size], null, rua.veiculo, Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)); if (q == 0 && rua.comRosto) Desenho.rosto(c, x, Imagens.doSite(v.foto), v.nome, rua.anda, rua.rostoY, 48f, "#EE3A6B")
            b.setHasAlpha(false); val quadro = ByteArrayOutputStream().also { b.compress(Bitmap.CompressFormat.WEBP_LOSSY, if (q == 0) 92 else 86, it) }.toByteArray().let(::figura); b.recycle()
            s.write("ANMF".toByteArray()); s.n(16L + quadro.size, 4); s.n(0, 3); s.n(y0 / 2L, 3); s.n(L - 1L, 3); s.n(alto - 1L, 3); s.n(TEMPO.toLong(), 3); s.write(2); s.write(quadro)
        }
        base.recycle(); val corpo = s.toByteArray()
        return ByteArrayOutputStream().apply { write("RIFF".toByteArray()); n(4L + 18 + corpo.size, 4); write("WEBPVP8X".toByteArray()); n(10, 4); n(2, 4); n(L - 1L, 3); n(A - 1L, 3); write(corpo) }.toByteArray()
    }

    private fun ByteArrayOutputStream.n(v: Long, bytes: Int) { for (i in 0 until bytes) write((v shr (8 * i)).toInt() and 255) }
    /** De uma imagem WebP pronta, só o pedaço que tem a figura. */
    private fun figura(w: ByteArray): ByteArray {
        var i = 12
        while (i + 8 <= w.size) {
            val nome = String(w, i, 4); val t = (0..3).sumOf { (w[i + 4 + it].toInt() and 255) shl (8 * it) }; val fim = i + 8 + t + (t and 1)
            if (nome == "VP8 " || nome == "VP8L") return w.copyOfRange(i, minOf(fim, w.size)); i = fim
        }
        error("sem figura")
    }
}
