package br.elo

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.widget.RemoteViews
import org.json.JSONObject

/** O widget da tela inicial. O servidor diz o que mostrar (artifacts/api-server/src/routes/widget.ts) e o celular desenha. */
class Widget : AppWidgetProvider() {
    override fun onReceive(c: Context, i: Intent) { if (i.action == DE_NOVO) segura { busca(c) } else super.onReceive(c, i) }
    override fun onUpdate(c: Context, m: AppWidgetManager, ids: IntArray) { mostra(c); segura { busca(c) } }
    override fun onAppWidgetOptionsChanged(c: Context, m: AppWidgetManager, id: Int, o: Bundle) = segura { m.updateAppWidget(id, monta(c, guardado(c), o)) }
    override fun onDisabled(c: Context) { c.getSystemService(AlarmManager::class.java).cancel(relogio(c)); Elo.guarda(c).edit().remove("widget").remove("widget-em").apply() }

    /** O Android espera o trabalho acabar antes de dormir de novo. */
    private fun segura(faz: () -> Unit) { val p = goAsync(); Elo.fila.execute { try { runCatching(faz) } finally { p?.finish() } } }

    companion object {
        private const val DE_NOVO = "br.elo.WIDGET"
        private fun ids(c: Context) = AppWidgetManager.getInstance(c)?.getAppWidgetIds(ComponentName(c, Widget::class.java)) ?: IntArray(0)
        private fun relogio(c: Context) = PendingIntent.getBroadcast(c, 3, Intent(c, Widget::class.java).setAction(DE_NOVO), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)

        /** Chamado pelo app e pelos avisos. Sem widget na tela inicial, não gasta nada. */
        fun renova(c: Context) { val app = c.applicationContext; Elo.fila.execute { runCatching { busca(app) } } }
        /** O site leva alguns segundos para entrar na conta e ligar este celular a ela. */
        fun logoDepoisDeAbrir(c: Context) { val app = c.applicationContext; for (s in listOf(8L, 30L)) Handler(Looper.getMainLooper()).postDelayed({ renova(app) }, s * 1000) }

        private fun busca(c: Context) {
            if (ids(c).isEmpty()) return
            val (r, j) = runCatching { Elo.manda("/api/widget", JSONObject().put("app", BuildConfig.APP).put("segredo", Elo.segredo(c))) }.getOrDefault(0 to null)
            if (r == 200 && j != null) Elo.guarda(c).edit().putString("widget", j.toString()).putLong("widget-em", System.currentTimeMillis()).apply()
            mostra(c)
            // Relógio que não acorda o celular: com a tela apagada, espera ela acender.
            val s = (j?.optInt("voltar") ?: 0).takeIf { it >= 60 } ?: 600
            c.getSystemService(AlarmManager::class.java).set(AlarmManager.RTC, System.currentTimeMillis() + s * 1000L, relogio(c))
        }

        private fun guardado(c: Context): Situacao {
            val g = Elo.guarda(c); val s = g.getString("widget", null)?.let { runCatching { Situacao.le(JSONObject(it)) }.getOrNull() } ?: return Situacao(entrar = true)
            // Sem sinal há muito tempo: a previsão já não vale, fica o último acontecimento com a hora dele.
            return if (System.currentTimeMillis() - g.getLong("widget-em", 0) > 20 * 60_000) s.copy(viagem = null) else s
        }
        private fun mostra(c: Context) { val m = AppWidgetManager.getInstance(c) ?: return; val s = guardado(c); for (id in ids(c)) m.updateAppWidget(id, monta(c, s, m.getAppWidgetOptions(id))) }

        fun monta(c: Context, s: Situacao, o: Bundle): RemoteViews {
            val l = (o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH).takeIf { it > 0 } ?: 320).coerceIn(90, 900); val a = (o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT).takeIf { it > 0 } ?: 160).coerceIn(80, 900)
            val abre = Intent(Intent.ACTION_VIEW, Uri.parse(BuildConfig.SITE + s.url), c, Abre::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            return RemoteViews(c.packageName, R.layout.widget).apply {
                setImageViewBitmap(R.id.desenho, DesenhoWidget.faz(c, s, l, a)); setContentDescription(R.id.desenho, s.falado)
                setOnClickPendingIntent(android.R.id.background, PendingIntent.getActivity(c, 4, abre, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
            }
        }
    }
}

data class Linha(val nome: String, val texto: String, val foto: String, val tom: String, val hora: String)
data class Situacao(
    val entrar: Boolean = false, val url: String = "/", val hora: String = "", val viagem: Cartao? = null, val rotulo: String = "", val grande: String = "", val texto: String = "",
    val depois: String = "", val nome: String = "", val foto: String = "", val linhas: List<Linha> = emptyList(),
) {
    /** O que o leitor de tela diz. */
    val falado get() = if (entrar) "ELO. Entre no app para ver aqui." else (listOf(viagem?.let { "${it.nome}, ${it.titulo}, ${it.texto}" } ?: "$rotulo: $grande, $texto", depois) + linhas.map { "${it.nome} ${it.hora}, ${it.texto}" } + "Atualizado às $hora").filter { it.isNotBlank() }.joinToString(". ")

    companion object {
        fun le(j: JSONObject): Situacao {
            fun JSONObject.t(k: String) = if (isNull(k)) "" else optString(k)
            val l = j.optJSONArray("linhas")
            return Situacao(j.optBoolean("entrar"), j.t("url").takeIf { it.startsWith("/") && !it.startsWith("//") } ?: "/", j.t("hora"), j.optJSONObject("viagem")?.let { Cartao.le(it) }?.takeIf { !it.fim }, j.t("rotulo"), j.t("grande"), j.t("texto"), j.t("depois"), j.t("nome"), j.t("foto"),
                (0 until (l?.length() ?: 0)).mapNotNull { l!!.optJSONObject(it) }.map { Linha(it.t("nome"), it.t("texto"), it.t("foto"), it.t("tom"), it.t("hora")) })
        }
    }
}
