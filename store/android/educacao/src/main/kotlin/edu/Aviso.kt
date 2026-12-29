package edu

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent

/** O aviso fixo na barra: o celular mostra que tem o ELO ligado e quanto falta para a pausa. Nada é feito às escondidas. */
object Aviso {
    private const val CANAL = "ligado"; private var texto = ""; private var em = 0L
    fun mostra(c: Context, d: Dados) {
        val n = c.getSystemService(NotificationManager::class.java)
        if (!d.ligado) { if (texto.isNotEmpty()) { n.cancel(1); texto = "" }; return }
        val a = d.agora(); val f = d.motor.falta(d.regras, a); val m = (f + 59) / 60
        val t = when (d.motor.situacao(d.regras, a)) { Motivo.AULA -> "Hora de uma aula"; Motivo.LIMITE -> "O tempo de hoje acabou"; Motivo.HORARIO -> "Agora não é hora de diversão"; Motivo.PAIS -> "Seus pais pausaram a diversão"; else -> if (m >= 60) "Falta ${m / 60}h${if (m % 60 > 0) "%02d".format(m % 60) else ""} de diversão até a pausa" else if (m == 1) "Falta 1 minuto de diversão até a pausa" else "Faltam $m minutos de diversão até a pausa" }
        // Volta sozinho se alguém tirar da barra.
        if (t == texto && n.activeNotifications.any { it.id == 1 }) return
        if (a.ms - em < 5000) return
        texto = t; em = a.ms
        n.createNotificationChannel(NotificationChannel(CANAL, c.getString(R.string.canal), NotificationManager.IMPORTANCE_LOW).apply { setShowBadge(false) })
        n.notify(1, Notification.Builder(c, CANAL).setSmallIcon(R.drawable.aviso).setColor(0xFFF9A800.toInt()).setContentTitle(c.getString(R.string.ligado)).setContentText(t).setOngoing(true).setOnlyAlertOnce(true).setShowWhen(false).setCategory(Notification.CATEGORY_STATUS)
            .setContentIntent(PendingIntent.getActivity(c, 0, Intent(c, Tela::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE)).build())
    }
    fun some(c: Context) { texto = ""; c.getSystemService(NotificationManager::class.java).cancel(1) }
}
