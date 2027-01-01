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
import android.view.accessibility.AccessibilityWindowInfo
import android.widget.Toast

/**
 * Sabe qual aplicativo está na tela, conta o tempo de diversão e abre a tela do ELO quando acaba.
 * Só usa o nome do aplicativo de cada janela. O Android só diz de quem é a segunda janela (tela dividida, vídeo em janelinha)
 * a quem pode ver o conteúdo dela, mas o ELO pega apenas o nome do pacote: não lê textos, mensagens nem senhas.
 */
class Guarda : AccessibilityService() {
    private val d by lazy { Dados.de(this) }
    private val fio = Handler(Looper.getMainLooper())
    private val power by lazy { getSystemService(PowerManager::class.java) }
    private var app: String? = null; private var juntos: List<String> = emptyList(); private var dividida = false; private var ultimo = 0L; private var gravou = 0L; private var buscou = 0L; private var avisado = -1; private var cobriu = 0L

    override fun onServiceConnected() { eu = this; d.leApps(); runCatching { Ronda.marca(this) }; ultimo = SystemClock.elapsedRealtime(); Rede.sincroniza(this, true); fio.post(passo)
        if (Tela.pedindo) { Tela.pedindo = false; startActivity(Intent(this, Tela::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
        // O serviço acabou de subir e não sabe o que já estava aberto. Voltar ao início faz o próximo aplicativo ser visto desde o começo.
        else if (d.ligado && !Tela.aberta) { val p = runCatching { rootInActiveWindow?.packageName?.toString() }.getOrNull(); if (p != null && p in d.lancaveis && p !in Dados.PROTEGIDOS) app = p else if (p == null || p !in d.casas) performGlobalAction(GLOBAL_ACTION_HOME) }
    }
    override fun onInterrupt() {}
    override fun onUnbind(i: Intent?): Boolean { fecha(); return super.onUnbind(i) }
    override fun onDestroy() { fecha(); super.onDestroy() }
    private fun fecha() { if (eu === this) { eu = null; fio.removeCallbacksAndMessages(null); Aviso.some(this); d.guarda(); Rede.sincroniza(this, d.protecao) } }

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
        if (!d.ligado) { Aviso.mostra(this@Guarda, d); ultimo = t; return }
        if (!power.isInteractive) { ultimo = t; return }
        conta(); olha(); confere()
        Aviso.mostra(this@Guarda, d)
        if (t - gravou > 10_000) { gravou = t; d.guarda() }
        // Com diversão na tela, as ordens dos pais chegam em segundos.
        if (t - buscou > if (app != null || Tela.aberta) 8_000 else 30_000) { buscou = t; Rede.sincroniza(this@Guarda) }
    } }

    private fun diverte(p: String) = d.motor.tipo(p, d.essencial(p), d.regras) == "diversao"
    /** O aplicativo da frente e o que divide a tela com ele: o que tem tempo continua contando ao lado do que é livre. */
    private fun naTela() = (listOfNotNull(app) + juntos).distinct()
    private var teimou = 0
    private fun olha() {
        juntos = emptyList(); dividida = false
        val ws = runCatching { windows }.getOrNull()?.filter { it.type == AccessibilityWindowInfo.TYPE_APPLICATION } ?: return
        val solto = ws.any { it.isInPictureInPictureMode }; if (ws.size < 2 && !solto) { teimou = 0; return }
        val l = ws.mapNotNull { w -> runCatching { w.root?.packageName?.toString() }.getOrNull() }.filter { it != packageName && it in d.lancaveis && it !in d.casas && it !in Dados.PROTEGIDOS }
        // Aplicativo em janela solta que ficou por cima da tela do ELO. Três segundos seguidos, para não confundir com a troca de tela.
        if (Tela.aberta) { if (solto || l.none { diverte(it) }) { teimou = 0; return }; if (++teimou < 3) return }
        juntos = l; dividida = !solto && l.isNotEmpty()
    }
    private fun conta() {
        val t = SystemClock.elapsedRealtime(); val s = ((t - ultimo) / 1000).toInt(); if (s <= 0) return
        ultimo += s * 1000L; val p = naTela().firstOrNull { diverte(it) } ?: return
        // Um salto grande é o aparelho que dormiu, não a criança usando.
        if (d.ligado && s < 30 && power.isInteractive) d.motor.passa(p, s, d.regras, d.agora())
    }
    private fun confere() {
        if (!d.ligado) return; val a = d.agora(); val l = naTela()
        for (p in l) d.motor.decide(p, d.essencial(p), d.regras, a)?.let { cobre(it, p); return }
        if (l.none { diverte(it) }) return
        val f = d.motor.falta(d.regras, a)
        for (x in intArrayOf(60, 300)) if (f in 1..x) { if (avisado != x && (avisado == -1 || x < avisado)) { avisado = x; Toast.makeText(this, if (x == 60) "Falta 1 minuto para a pausa" else "Faltam 5 minutos para a pausa", Toast.LENGTH_LONG).show() }; return }
        avisado = -1
    }
    private fun cobre(m: Motivo, p: String) {
        val t = SystemClock.elapsedRealtime(); if (t - cobriu < 700) return; cobriu = t
        d.guarda(); avisado = -1; teimou = 0; app = null; juntos = emptyList()
        // A tela dividida é desfeita antes: a aula ocupa o celular inteiro.
        if (dividida) { dividida = false; performGlobalAction(GLOBAL_ACTION_HOME) }
        startActivity(Intent(this, Tela::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_NO_ANIMATION).putExtra("motivo", m.id).putExtra("app", p))
    }
    companion object { @Volatile var eu: Guarda? = null }
}

/** De 15 em 15 minutos, mesmo com o serviço desligado: é assim que os pais ficam sabendo que o bloqueio saiu do ar. */
class Ronda : JobService() {
    // O Android acorda o app e religa o serviço logo depois. Dá esse tempo antes de dizer aos pais que o bloqueio caiu.
    override fun onStartJob(p: JobParameters): Boolean { Handler(Looper.getMainLooper()).postDelayed({ Rede.sincroniza(this, Dados.de(this).protecao) { jobFinished(p, false) } }, if (Guarda.eu == null) 25_000L else 0L); return true }
    override fun onStopJob(p: JobParameters) = false
    companion object {
        fun marca(c: Context) { c.getSystemService(JobScheduler::class.java).schedule(JobInfo.Builder(1, ComponentName(c, Ronda::class.java)).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPeriodic(15 * 60_000L).setPersisted(true).build()) }
    }
}
