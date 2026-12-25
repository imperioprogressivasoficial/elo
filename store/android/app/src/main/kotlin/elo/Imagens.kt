package br.elo

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.util.LruCache
import java.net.HttpURLConnection
import java.net.URL

/** Fotos do cartão. Vêm só do servidor do ELO e ficam na memória. No disco, só dentro do cartão animado (Movimento.kt), apagado no fim da viagem. */
object Imagens {
    private val prontas = LruCache<String, Bitmap>(12)

    fun doApp(c: Context, arquivo: String): Bitmap? = prontas[arquivo] ?: runCatching { c.assets.open(arquivo).use(BitmapFactory::decodeStream) }.getOrNull()?.also { prontas.put(arquivo, it) }

    fun doSite(caminho: String): Bitmap? {
        if (!caminho.startsWith("/") || caminho.startsWith("//")) return null
        return prontas[caminho] ?: runCatching {
            val con = URL(BuildConfig.SITE + caminho).openConnection() as HttpURLConnection; con.connectTimeout = 4000; con.readTimeout = 4000
            try { if (con.responseCode != 200) null else con.inputStream.use { it.readBytes() }.let { b -> BitmapFactory.Options().run { inJustDecodeBounds = true; BitmapFactory.decodeByteArray(b, 0, b.size, this); inJustDecodeBounds = false; inSampleSize = maxOf(1, minOf(outWidth, outHeight) / 240); BitmapFactory.decodeByteArray(b, 0, b.size, this) } } } finally { con.disconnect() }
        }.getOrNull()?.also { prontas.put(caminho, it) }
    }
}
