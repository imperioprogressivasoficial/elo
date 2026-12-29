package edu

import android.accessibilityservice.AccessibilityService
import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import android.view.accessibility.AccessibilityEvent
import android.widget.Toast

/**
 * Sabe qual aplicativo está na tela, conta o tempo de diversão e abre a tela do ELO quando acaba.
 * Só recebe o nome do aplicativo aberto: não lê textos, mensagens nem senhas (canRetrieveWindowContent = false).
 */
class Guarda : AccessibilityService() {
    private val d by lazy { Dados.de(this) }
    private val fio = Handler(Looper.getMainLooper())
    private val power by lazy { getSystemService(PowerManager::class.java) }
    private var app: String? = null; private var ultimo = 0L; private var gravou = 0L; private var buscou = 0L; private var avisado = -1; private var cobriu = 0L

    override fun onServiceConnected() { eu = this; d.leApps(); Ronda.marca(this); ultimo = SystemClock.elapsedRealtime(); Rede.sincroniza(this, true); fio.post(passo)
        if (Tela.pedindo) { Tela.pedindo = false; startActivity(Intent(this, Tela::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
        // O serviço acabou de subir e não sabe o que já estava aberto. Voltar ao início faz o próximo aplicativo ser visto desde o começo.
        else if (d.ligado && !Tela.aberta) performGlobalAction(GLOBAL_ACTION_HOME)
    }
    override fun onInterrupt() {}
    override fun onUnbind(i: Intent?): Boolean { fecha(); return super.onUnbind(i) }
    override fun onDestroy() { fecha(); super.onDestroy() }
    private fun fecha() { if (eu === this) { eu = null; fio.removeCallbacksAndMessages(null); d.guarda(); Rede.sincroniza(this, d.protecao) } }

    override fun onAccessibilityEvent(e: AccessibilityEvent) {
        if (e.eventType != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) return
        val p = e.packageName?.toString() ?: return
        conta()
        when {
            p == packageName || p in d.casas -> app = null
            p in Dados.PROTEGIDOS -> { app = null; if (d.ligado && !d.aberto) cobre(Motivo.PIN, p) }
            p in d.lancaveis -> { app = p; confere() }
            // Aplicativo instalado agora. Teclado, barra de avisos e caixas do sistema não trocam o que está aberto.
            packageManager.getLaunchIntentForPackage(p) != null -> { d.leApps(); app = p; confere() }
        }
    }

    private val passo = object : Runnable { override fun run() {
        fio.postDelayed(this, 1000); val t = SystemClock.elapsedRealtime()
        if (!d.ligado) { ultimo = t; return }
        if (!power.isInteractive) { ultimo = t; return }
        conta(); confere()
        if (t - gravou > 10_000) { gravou = t; d.guarda() }
        // Com diversão na tela, as ordens dos pais chegam em segundos.
        if (t - buscou > if (app != null || Tela.aberta) 8_000 else 30_000) { buscou = t; Rede.sincroniza(this@Guarda) }
    } }

    private fun diverte(p: String) = d.motor.tipo(p, d.essencial(p), d.regras) == "diversao"
    private fun conta() {
        val t = SystemClock.elapsedRealtime(); val s = ((t - ultimo) / 1000).toInt(); if (s <= 0) return
        ultimo += s * 1000L; val p = app ?: return
        // Um salto grande é o aparelho que dormiu, não a criança usando.
        if (d.ligado && s < 30 && power.isInteractive && diverte(p)) d.motor.passa(p, s, d.regras, d.agora())
    }
    private fun confere() {
        val p = app ?: return; if (!d.ligado) return; val a = d.agora()
        val m = d.motor.decide(p, d.essencial(p), d.regras, a)
        if (m != null) { cobre(m, p); return }
        if (!diverte(p)) return
        val f = d.motor.falta(d.regras, a)
        for (x in intArrayOf(60, 300)) if (f in 1..x) { if (avisado != x && (avisado == -1 || x < avisado)) { avisado = x; Toast.makeText(this, if (x == 60) "Falta 1 minuto para a pausa" else "Faltam 5 minutos para a pausa", Toast.LENGTH_LONG).show() }; return }
        avisado = -1
    }
    private fun cobre(m: Motivo, p: String) {
        val t = SystemClock.elapsedRealtime(); if (t - cobriu < 700) return; cobriu = t
        d.guarda(); avisado = -1
        startActivity(Intent(this, Tela::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_NO_ANIMATION).putExtra("motivo", m.id).putExtra("app", p))
    }
    companion object { @Volatile var eu: Guarda? = null }
}

/** De 15 em 15 minutos, mesmo com o serviço desligado: é assim que os pais ficam sabendo que o bloqueio saiu do ar. */
class Ronda : JobService() {
    override fun onStartJob(p: JobParameters): Boolean { Rede.sincroniza(this, Dados.de(this).protecao) { jobFinished(p, false) }; return true }
    override fun onStopJob(p: JobParameters) = false
    companion object {
        fun marca(c: Context) { c.getSystemService(JobScheduler::class.java).schedule(JobInfo.Builder(1, ComponentName(c, Ronda::class.java)).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPeriodic(15 * 60_000L).setPersisted(true).build()) }
    }
}
