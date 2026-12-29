package edu

import android.content.Context
import android.os.Build
import android.provider.Settings
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

/** Leva o que aconteceu e traz as regras. Sem internet, não acontece nada: fica tudo guardado para a próxima vez. */
object Rede {
    private val fio = Executors.newSingleThreadExecutor()
    private var appsMandados = 0
    @Volatile private var naFila = false

    private fun manda(caminho: String, corpo: JSONObject, segredo: String?): Pair<Int, JSONObject> {
        val h = URL(BuildConfig.SITE + "/api/edu/aparelho/" + caminho).openConnection() as HttpURLConnection
        try {
            h.requestMethod = "POST"; h.connectTimeout = 8000; h.readTimeout = 12000; h.doOutput = true
            h.setRequestProperty("Content-Type", "application/json"); if (segredo != null) h.setRequestProperty("x-aparelho", segredo)
            h.outputStream.use { it.write(corpo.toString().toByteArray()) }
            val c = h.responseCode; val t = (if (c < 400) h.inputStream else h.errorStream)?.use { it.readBytes().toString(Charsets.UTF_8) }.orEmpty()
            return c to (runCatching { JSONObject(t) }.getOrNull() ?: JSONObject())
        } finally { h.disconnect() }
    }

    fun entra(c: Context, codigo: String, volta: (String?) -> Unit) = fio.execute {
        val d = Dados.de(c); val nome = (Settings.Global.getString(c.contentResolver, Settings.Global.DEVICE_NAME) ?: "").ifBlank { "${Build.MANUFACTURER} ${Build.MODEL}" }
        volta(try {
            val (s, r) = manda("entrar", JSONObject().put("codigo", codigo).put("nome", nome), null)
            if (s == 200) { d.recebe(r, r.getString("segredo")); appsMandados = 0; null } else r.optString("error").ifBlank { "Não deu certo agora. Tente de novo." }
        } catch (_: Exception) { "Sem internet. Conecte o celular e tente de novo." })
    }

    /** depois(true) quando as regras chegaram. */
    fun sincroniza(c: Context, protecao: Boolean? = null, depois: (Boolean) -> Unit = {}) {
        if (naFila && protecao == null) return; naFila = true
        fio.execute { naFila = false; depois(runCatching { troca(Dados.de(c), protecao) }.getOrDefault(false)) }
    }
    private fun troca(d: Dados, protecao: Boolean?): Boolean {
        val segredo = d.segredo ?: return false; val a = d.agora(); if (d.lancaveis.isEmpty()) d.leApps()
        val aulas: JSONArray; val b: JSONObject; val fechados: Int
        synchronized(d) {
            aulas = d.fila; val usos = d.motor.usos(); fechados = maxOf(0, usos.length() - 1)
            b = JSONObject().put("versao", BuildConfig.VERSION_NAME).put("dia", a.dia).put("usos", usos).put("aulas", JSONArray((0 until minOf(50, aulas.length())).map { aulas.get(it) }))
                .put("estado", JSONObject().put("protecao", protecao ?: d.protecao).put("motivo", d.motor.situacao(d.regras, a)?.id ?: JSONObject.NULL).put("falta", d.motor.falta(d.regras, a)).put("bateria", d.bateria() ?: JSONObject.NULL))
        }
        val apps = d.apps(); val marca = apps.toString().hashCode(); if (marca != appsMandados) b.put("apps", apps)
        val (s, r) = manda("sync", b, segredo)
        if (s == 410 && r.optBoolean("removido")) { d.solta(); return true }
        if (s != 200) return false
        appsMandados = marca
        synchronized(d) { d.motor.enviados(fechados); val f = d.fila; repeat(minOf(50, aulas.length(), f.length())) { f.remove(0) }; d.fila = f }
        d.recebe(r); return true
    }
}
