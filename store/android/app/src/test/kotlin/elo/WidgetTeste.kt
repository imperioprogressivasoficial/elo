package br.elo

import android.appwidget.AppWidgetManager
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.os.Bundle
import android.util.LruCache
import android.view.View
import android.widget.FrameLayout
import android.widget.ImageView
import androidx.core.graphics.drawable.toBitmap
import androidx.test.core.app.ApplicationProvider
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.File

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "xxhdpi")
class WidgetTeste {
    private val c: Context = ApplicationProvider.getApplicationContext()
    private fun linha(nome: String, texto: String, tom: String = "nada", foto: String = "", hora: String = "") = JSONObject().put("id", "x").put("nome", nome).put("texto", texto).put("tom", tom).put("foto", foto).put("hora", hora)
    private fun viagem(vararg mais: Pair<String, Any?>) = JSONObject(mapOf("id" to "viagem:4", "viagem" to "9", "para" to "pais", "destino" to "casa", "titulo" to "Chega em casa às 12:02", "texto" to "2 paradas antes", "selo" to "A bordo", "pct" to 46, "chegada" to 1798210920, "antes" to 2, "tipo" to "van", "motorista" to "Carlos", "fotoMotorista" to "/demo/motorista.jpg", "placa" to "RKT4B21", "modelo" to "Sprinter", "nome" to "Lucas", "foto" to "/demo/lucas.jpg", "url" to "/trajeto") + mais)
    private fun s(j: JSONObject, vararg l: JSONObject) = Situacao.le(j.put("hora", "11:48").put("linhas", JSONArray(l.toList())))
    private fun hero(rotulo: String, grande: String, texto: String, depois: String = "", foto: String = "", nome: String = "") = JSONObject().put("rotulo", rotulo).put("grande", grande).put("texto", texto).put("depois", depois).put("foto", foto).put("nome", nome).put("viagem", JSONObject.NULL)

    /** As fotos de exemplo do site entram direto na memória: o teste não usa a internet. */
    @Before fun fotos() {
        @Suppress("UNCHECKED_CAST") val m = Imagens::class.java.getDeclaredField("prontas").apply { isAccessible = true }.get(Imagens) as LruCache<String, Bitmap>
        for (n in listOf("lucas", "helena", "motorista")) File("../../../artifacts/elo-crianca/public/demo/$n.jpg").takeIf { it.exists() }?.let { m.put("/demo/$n.jpg", BitmapFactory.decodeFile(it.path)) }
    }
    private fun desenha(nome: String, app: String, s: Situacao, l: Int, a: Int): Bitmap {
        val b = DesenhoWidget.faz(c, s, l, a, app); assertTrue("$nome grande demais", b.byteCount <= 10_500_000); assertEquals(l.toFloat() / a, b.width.toFloat() / b.height, .02f); assertEquals("canto redondo", 0, b.getPixel(0, 0) ushr 24); assertEquals(255, b.getPixel(b.width / 2, 4) ushr 24)
        System.getProperty("cartoes")?.takeIf { it.isNotEmpty() }?.let { p -> File(p, "w-$app-$nome.png").outputStream().use { b.compress(Bitmap.CompressFormat.PNG, 100, it) } }; return b
    }
    private fun tudo(app: String, nome: String, s: Situacao) { desenha("$nome-p", app, s, 164, 182); desenha("$nome-m", app, s, 344, 182); desenha("$nome-g", app, s, 344, 382); desenha("$nome-min", app, s, 110, 110); desenha("$nome-baixo", app, s, 250, 110) }

    @Test fun pais() {
        val dois = arrayOf(linha("Lucas", "Chega em casa às 12:02", "van", "/demo/lucas.jpg"), linha("Helena", "Na escola desde as 06:58", "ok", "/demo/helena.jpg"))
        tudo("pais", "viagem", s(hero("Lucas", "Na van", "Embarcou às 11:31", "", "/demo/lucas.jpg", "Lucas").put("viagem", viagem()), *dois))
        tudo("pais", "um", s(hero("Lucas", "Na escola", "Desembarcou às 06:55", "Sai da escola às 12:00", "/demo/lucas.jpg", "Lucas"), dois[0]))
        tudo("pais", "dois", s(hero("Lucas", "Na escola", "Desembarcou às 06:55", "Sai da escola às 12:00", "/demo/lucas.jpg", "Lucas"), linha("Lucas", "Na escola desde as 06:55", "ok", "/demo/lucas.jpg"), dois[1]))
        tudo("pais", "semleitura", s(hero("Maria Eduarda", "Sem leitura hoje", "Aparece quando a pulseira for lida", "", "", "Maria Eduarda"), dois[0])); tudo("pais", "entrar", Situacao(entrar = true))
    }
    @Test fun motorista() {
        val dia = arrayOf(linha("Ida para a escola", "Feito", "ok", hora = "07:00"), linha("Volta para casa", "8 alunos, 1 não vai", hora = "12:00"), linha("Ida para a escola", "6 alunos", hora = "13:00"), linha("Volta para casa", "6 alunos", hora = "17:30"))
        tudo("motorista", "proximo", s(hero("Saída da escola", "12:00", "8 alunos, 1 não vai", "Volta para casa"), *dia)); tudo("motorista", "vazio", s(hero("Alunos", "2", "Monte seu primeiro trajeto")))
        tudo("motorista", "viagem", s(hero("Em trajeto", "3 de 8", "", "5 a bordo").put("viagem", viagem("id" to "viagem-van:3", "para" to "motorista", "selo" to "3 de 8", "foto" to null)), *dia))
    }
    @Test fun escola() {
        val v = arrayOf(linha("Carlos", "A caminho, 8 a bordo", "van", "/demo/motorista.jpg", "RKT4B21"), linha("Sandra Melo", "Chegou às 06:52", "ok", hora = "RPD2C08"), linha("Roberto Lima", "Chegou às 06:47", "ok", hora = "QTX4B21"), linha("Jorge Pires", "Fora de trajeto", hora = "PKZ7A55"))
        tudo("escola", "manha", s(hero("Na escola", "32", "de 40 alunos", "6 no transporte · 2 faltas"), *v)); tudo("escola", "vazio", s(hero("Na escola", "0", "de 0 alunos")))
    }
    @Test fun lixoNaoDerruba() { assertEquals("/", Situacao.le(JSONObject("""{"url":"//mal.com","linhas":[null,3],"viagem":{"id":"x"}}""")).let { assertNull(it.viagem); assertTrue(it.linhas.isEmpty()); it.url }) }

    /** Do jeito que a tela inicial monta: a imagem entra, o toque abre o app e o leitor de tela tem o que dizer. */
    @Test fun montaNaTelaInicial() {
        val s = s(hero("Lucas", "Na escola", "Desembarcou às 06:55", "", "/demo/lucas.jpg", "Lucas"), linha("Lucas", "Na escola desde as 06:55", "ok"))
        val r = Widget.monta(c, s, Bundle().apply { putInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 344); putInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 182) }).apply(c, FrameLayout(c))
        val i = r.findViewById<ImageView>(R.id.desenho); assertEquals(344f / 182, i.drawable.toBitmap().let { it.width.toFloat() / it.height }, .02f); assertTrue(i.contentDescription.startsWith("Lucas: Na escola")); assertTrue(r.findViewById<View>(android.R.id.background).hasOnClickListeners())
    }

    /** As camadas juntas, montadas de verdade: o veículo e o rosto caem no lugar em que o desenho parado os põe. */
    @Test fun camadasNoLugar() {
        val filho = hero("Lucas", "Na van", "Embarcou às 11:31", "", "/demo/lucas.jpg", "Lucas").put("viagem", viagem("foto" to "/demo/lucas.jpg", "fotoMotorista" to "/demo/motorista.jpg")); val o = Bundle().apply { putInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 344); putInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 182) }
        for ((nome, move) in listOf("parado" to false, "andando" to true)) {
            val r = Widget.monta(c, s(filho), o, move, move).apply(c, FrameLayout(c)); val d = c.resources.displayMetrics.density; val l = (344 * d).toInt(); val a = (182 * d).toInt()
            r.measure(View.MeasureSpec.makeMeasureSpec(l, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(a, View.MeasureSpec.EXACTLY)); r.layout(0, 0, l, a)
            val roda = r.findViewById<View>(R.id.chao); assertEquals(if (move) R.id.avanca else R.id.fica, ((roda.parent as View).parent as View).id); assertEquals(View.VISIBLE, r.findViewById<View>(R.id.onda).visibility)
            val b = Bitmap.createBitmap(l, a, Bitmap.Config.ARGB_8888); r.draw(android.graphics.Canvas(b)); if (!move) { val cam = DesenhoWidget.Camadas(); DesenhoWidget.faz(c, s(filho), 344, 182, camadas = cam); val v = cam.veiculo!!; assertNotEquals(b.getPixel(6, a / 2), b.getPixel((v.centerX() * d).toInt(), (v.centerY() * d).toInt())); assertNotNull(cam.rosto) }
            System.getProperty("cartoes")?.takeIf { it.isNotEmpty() }?.let { p -> File(p, "montado-$nome.png").outputStream().use { b.compress(Bitmap.CompressFormat.PNG, 100, it) } }
        }
    }
}
