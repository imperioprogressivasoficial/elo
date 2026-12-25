package br.elo

import android.Manifest
import android.app.Notification
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapShader
import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Shader
import android.graphics.drawable.Icon
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.graphics.drawable.IconCompat
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

/** O cartão na barra e na tela bloqueada. Android 16: atualização ao vivo do sistema. Antes: a imagem grande, desenhada no celular. */
object Aviso {
    private val hora = SimpleDateFormat("HH:mm", Locale("pt", "BR")).apply { timeZone = TimeZone.getTimeZone("America/Bahia") }
    fun hora(segundos: Long): String = synchronized(hora) { hora.format(Date(segundos * 1000)) }
    fun numero(id: String) = if (id.startsWith("viagem-van:")) 7 else 1000 + id.substringAfter(':').toLong().mod(1_000_000)

    @Synchronized fun mostra(c: Context, v: Cartao) {
        // Quem arrastou o cartão para fora não quer vê-lo de novo nesta viagem.
        if (Elo.guarda(c).getString("fechou:${v.id}", null) == v.viagem) return
        if (Build.VERSION.SDK_INT >= 33 && c.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return
        NotificationManagerCompat.from(c).notify(numero(v.id), monta(c, v))
    }

    fun monta(c: Context, v: Cartao): Notification {
        val abre = PendingIntent.getActivity(c, numero(v.id), Intent(Intent.ACTION_VIEW, Uri.parse(BuildConfig.SITE + v.url), c, Abre::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val fecha = PendingIntent.getBroadcast(c, numero(v.id), Intent(c, Fechou::class.java).putExtra("id", v.id).putExtra("viagem", v.viagem), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val b = NotificationCompat.Builder(c, Elo.CANAL).setSmallIcon(R.drawable.aviso).setColor(c.getColor(R.color.marca)).setContentTitle(v.titulo).setContentText(v.texto).setContentIntent(abre).setDeleteIntent(fecha)
            .setOnlyAlertOnce(true).setSilent(true).setShowWhen(false).setCategory(NotificationCompat.CATEGORY_NAVIGATION).setVisibility(NotificationCompat.VISIBILITY_PUBLIC).setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setOngoing(!v.fim && Build.VERSION.SDK_INT >= 34).setAutoCancel(v.fim).setTimeoutAfter(if (v.fim) 120_000 else 20 * 60_000)
        if (!v.motorista) Imagens.doSite(v.foto)?.let { b.setLargeIcon(redonda(it, 256)) }
        if (v.fim) Movimento.apaga(c, numero(v.id))
        if (Build.VERSION.SDK_INT >= 36 && !v.fim) aoVivo(c, b, v)
        else {
            val grande = NotificationCompat.BigPictureStyle().setBigContentTitle(v.titulo).setSummaryText(v.texto); val anda = if (Build.VERSION.SDK_INT >= 31 && !v.fim) Movimento.arquivo(c, v) else null
            if (Build.VERSION.SDK_INT >= 31 && anda != null) grande.bigPicture(Icon.createWithContentUri(anda)) else grande.bigPicture(Desenho.faz(c, v)); b.setStyle(grande)
        }
        return b.build()
    }

    /** Android 16: o veículo anda na barra do próprio sistema, e a hora de chegada fica ao lado do relógio. */
    private fun aoVivo(c: Context, b: NotificationCompat.Builder, v: Cartao) {
        val marca = c.getColor(R.color.marca); val barra = NotificationCompat.ProgressStyle().setStyledByProgress(true).setProgress(v.pct).setProgressSegments(listOf(NotificationCompat.ProgressStyle.Segment(100).setColor(marca)))
        Imagens.doApp(c, "${v.tipo}.webp")?.let { barra.setProgressTrackerIcon(IconCompat.createWithBitmap(it.copy(Bitmap.Config.ARGB_8888, false))) }
        barra.setProgressEndIcon(IconCompat.createWithBitmap(Desenho.chegada(v.escola, marca)))
        // As paradas que faltam antes desta, espalhadas no trecho que ainda não andou.
        val n = v.antes.coerceAtMost(4); if (n > 0 && v.pct < 88) barra.setProgressPoints((1..n).map { NotificationCompat.ProgressStyle.Point(v.pct + (100 - v.pct) * it / (n + 1)).setColor(marca) })
        b.setStyle(barra).setRequestPromotedOngoing(true).setShortCriticalText(hora(v.chegada)); if (v.selo.isNotEmpty()) b.setSubText(v.selo)
    }

    fun redonda(o: Bitmap, lado: Int): Bitmap = Bitmap.createBitmap(lado, lado, Bitmap.Config.ARGB_8888).also { s ->
        val k = lado / minOf(o.width, o.height).toFloat(); val p = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
        p.shader = BitmapShader(o, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP).apply { setLocalMatrix(Matrix().apply { setScale(k, k); postTranslate((lado - o.width * k) / 2, (lado - o.height * k) / 2) }) }
        Canvas(s).drawCircle(lado / 2f, lado / 2f, lado / 2f, p)
    }
}

class Fechou : BroadcastReceiver() {
    override fun onReceive(c: Context, i: Intent) { i.getStringExtra("id")?.let { Movimento.apaga(c, Aviso.numero(it)) }; Elo.guarda(c).edit().putString("fechou:${i.getStringExtra("id")}", i.getStringExtra("viagem")).apply() }
}
