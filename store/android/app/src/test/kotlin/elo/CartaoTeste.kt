package br.elo

import android.app.Notification
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import androidx.test.core.app.ApplicationProvider
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.File

@RunWith(RobolectricTestRunner::class)
class CartaoTeste {
    private val c: Context = ApplicationProvider.getApplicationContext()
    private val dados = mapOf("id" to "viagem:4", "viagem" to "9", "para" to "pais", "destino" to "casa", "titulo" to "Chega às 12:02", "texto" to "2 paradas antes", "selo" to "A bordo", "pct" to "46", "chegada" to "1798210920", "antes" to "2", "tipo" to "van", "motorista" to "Carlos", "placa" to "RKT4B21", "modelo" to "Sprinter", "nome" to "Lucas", "foto" to "", "url" to "/trajeto/4", "fim" to "")

    @Test @Config(sdk = [34]) fun desenha() {
        for (t in listOf("van", "carro", "onibus")) salva("android-$t", Desenho.faz(c, Cartao.le(dados + ("tipo" to t))!!))
        salva("android-motorista", Desenho.faz(c, Cartao.le(dados + mapOf("id" to "viagem-van:3", "para" to "motorista", "selo" to "3 de 8", "destino" to "escola", "tipo" to "onibus"))!!))
        salva("android-fim", Desenho.faz(c, Cartao.le(dados + mapOf("fim" to "1", "titulo" to "Lucas desembarcou"))!!))
    }
    private fun salva(nome: String, b: Bitmap) {
        assertEquals(Desenho.L, b.width); assertNotEquals(b.getPixel(20, 20), b.getPixel(300, 601))
        System.getProperty("cartoes")?.takeIf { it.isNotEmpty() }?.let { p -> File(p, "$nome.png").outputStream().use { b.compress(Bitmap.CompressFormat.PNG, 100, it) } }
    }

    @Test @Config(sdk = [34]) fun imagemGrandeAntesDoAndroid16() {
        val n = Aviso.monta(c, Cartao.le(dados)!!); assertEquals("Chega às 12:02", n.extras.getString(Notification.EXTRA_TITLE)); assertNotNull(n.deleteIntent)
        val u = (n.extras.get(Notification.EXTRA_PICTURE_ICON) as android.graphics.drawable.Icon).uri; assertEquals("content", u.scheme); assertTrue(c.contentResolver.openInputStream(u)!!.use { it.readBytes() }.size > 20_000)
        // Desembarcou: a imagem com a foto da criança sai do celular.
        assertNotNull(Aviso.monta(c, Cartao.le(dados + ("fim" to "1"))!!).extras.get(Notification.EXTRA_PICTURE)); assertEquals(0, File(c.cacheDir, "avisos").list()!!.size)
    }

    @Test @Config(sdk = [30]) fun antesDoAndroid12FicaParada() { assertNotNull(Aviso.monta(c, Cartao.le(dados)!!).extras.get(Notification.EXTRA_PICTURE)) }

    @Test @Config(sdk = [34]) fun andaNoAndroid12a15() {
        for ((nome, mais) in listOf("van" to mapOf("tipo" to "van"), "onibus" to mapOf("tipo" to "onibus", "destino" to "escola", "antes" to "0", "pct" to "70"), "motorista" to mapOf("id" to "viagem-van:3", "para" to "motorista", "selo" to "3 de 8"))) {
            val b = Movimento.faz(c, Cartao.le(dados + mais)!!); assertEquals("RIFF", String(b, 0, 4)); assertEquals(b.size - 8, java.nio.ByteBuffer.wrap(b, 4, 4).order(java.nio.ByteOrder.LITTLE_ENDIAN).int); assertTrue("leve: ${b.size}", b.size < 900_000)
            System.getProperty("cartoes")?.takeIf { it.isNotEmpty() }?.let { File(it, "anda-$nome.webp").writeBytes(b) }
        }
    }

    @Test @Config(sdk = [36]) fun aoVivoNoAndroid16() {
        val n = Aviso.monta(c, Cartao.le(dados)!!); assertEquals("android.app.Notification\$ProgressStyle", n.extras.getString(Notification.EXTRA_TEMPLATE)); assertEquals(46, n.extras.getInt("android.progress"))
        assertTrue(n.extras.getBoolean("android.requestPromotedOngoing")); assertTrue(n.flags and Notification.FLAG_ONGOING_EVENT != 0)
        assertNotEquals("android.app.Notification\$ProgressStyle", Aviso.monta(c, Cartao.le(dados + ("fim" to "1"))!!).extras.getString(Notification.EXTRA_TEMPLATE))
    }

    @Test @Config(sdk = [34]) fun recusaLixoEAceitaJson() {
        assertNull(Cartao.le(mapOf("id" to "outro:1"))); assertEquals("/", Cartao.le(dados + ("url" to "//mal.com"))!!.url); assertNull(Imagens.doSite("https://mal.com/x.png"))
        val j = JSONObject().put("id", "viagem-van:3").put("para", "motorista").put("pct", 40).put("chegada", 1798210920).put("foto", JSONObject.NULL); val v = Cartao.le(j)!!; assertTrue(v.motorista); assertEquals(40, v.pct); assertEquals("", v.foto)
    }

    @Test @Config(sdk = [34]) fun enderecoVaiDepoisDoJogoDaVelha() {
        Elo.guarda(c).edit().putString("token", "tok:abc").apply(); val u = Elo.comEndereco(c, android.net.Uri.parse("https://x.com/motorista?a=1"))
        val j = JSONObject(u.fragment!!.removePrefix("elo-app=")); assertEquals("tok:abc", j.getString("t")); assertEquals(32, j.getString("s").length); assertEquals("a=1", u.query)
    }
}
