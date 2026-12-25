package br.elo

import android.app.Application
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.net.Uri
import android.os.Build
import android.util.Base64
import com.google.firebase.messaging.FirebaseMessaging
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.security.SecureRandom
import java.util.concurrent.Executors

/** O que os três apps têm em comum. O app em si é o site do ELO em tela cheia; o cartão da viagem e o GPS são nativos. */
class Elo : Application() {
    override fun onCreate() {
        super.onCreate()
        if (Build.VERSION.SDK_INT >= 26) getSystemService(NotificationManager::class.java).createNotificationChannel(
            NotificationChannel(CANAL, "Viagem ao vivo", NotificationManager.IMPORTANCE_DEFAULT).apply {
                description = "O cartão que acompanha o trajeto"; setSound(null, null); enableVibration(false); setShowBadge(false); lockscreenVisibility = android.app.Notification.VISIBILITY_PUBLIC
            })
        pedeEndereco(this)
    }

    companion object {
        const val CANAL = "viagem"
        val fila = Executors.newSingleThreadExecutor()
        fun guarda(c: Context) = c.getSharedPreferences("elo", Context.MODE_PRIVATE)

        /** Prova de que é este celular: só o site aberto por este app conhece. */
        fun segredo(c: Context): String = guarda(c).getString("segredo", null) ?: Base64.encodeToString(ByteArray(24).also(SecureRandom()::nextBytes), Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING).also { guarda(c).edit().putString("segredo", it).apply() }

        /** Sem a conta do Firebase no app, segue sem cartão e sem erro. */
        fun pedeEndereco(c: Context, pronto: () -> Unit = {}) {
            try { FirebaseMessaging.getInstance().token.addOnCompleteListener { t -> if (t.isSuccessful) guarda(c).edit().putString("token", t.result).apply(); pronto() } } catch (_: IllegalStateException) { pronto() }
        }

        /** O site recebe o endereço do cartão depois do #, que nunca sai do celular, e cadastra na conta de quem entrou. */
        fun comEndereco(c: Context, url: Uri): Uri {
            val dados = JSONObject().put("app", BuildConfig.APP).put("s", segredo(c)).put("v", BuildConfig.VERSION_CODE); guarda(c).getString("token", null)?.let { dados.put("t", it) }
            return url.buildUpon().encodedFragment("elo-app=" + Uri.encode(dados.toString())).build()
        }

        fun manda(caminho: String, corpo: JSONObject, cabecas: Map<String, String> = emptyMap()): Pair<Int, JSONObject?> {
            val con = URL(BuildConfig.SITE + caminho).openConnection() as HttpURLConnection
            return try {
                con.requestMethod = "POST"; con.connectTimeout = 7000; con.readTimeout = 7000; con.doOutput = true; con.setRequestProperty("Content-Type", "application/json"); con.setRequestProperty("x-elo-app", BuildConfig.APP)
                cabecas.forEach(con::setRequestProperty); con.outputStream.use { it.write(corpo.toString().toByteArray()) }
                val r = con.responseCode; r to (if (r in 200..299) runCatching { JSONObject(con.inputStream.bufferedReader().readText()) }.getOrNull() else null)
            } finally { con.disconnect() }
        }
    }
}
