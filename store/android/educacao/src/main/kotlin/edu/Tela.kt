package edu

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.speech.tts.TextToSpeech
import android.view.View
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import org.json.JSONObject
import android.os.SystemClock
import android.view.Gravity
import android.webkit.RenderProcessGoneDetail
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import java.util.Locale

/** Uma tela só: ligar o aparelho, início, aula e avisos. O desenho é o de /edu, que vem dentro do app. */
class Tela : Activity() {
    private var w: WebView? = null; private val d by lazy { Dados.de(this) }
    private var motivo: String? = null; private var coberto: String? = null; private var voz: TextToSpeech? = null; private var vozPronta = false; private var foco: AudioFocusRequest? = null

    @SuppressLint("SetJavaScriptEnabled", "AddJavascriptInterface")
    override fun onCreate(b: Bundle?) {
        super.onCreate(b); le(intent)
        if (codigo != null || intent.getBooleanExtra("crianca", false)) d.dosPais = false
        if (d.dosPais && !d.ligado) { abrePais(); return }
        window.statusBarColor = Color.TRANSPARENT; window.navigationBarColor = Color.TRANSPARENT
        @Suppress("DEPRECATION") window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_LAYOUT_STABLE or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION or View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR or View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
        if (BuildConfig.DEBUG) WebView.setWebContentsDebuggingEnabled(true)
        abreTela()
        voz = TextToSpeech(this) { s -> if (s == TextToSpeech.SUCCESS) { vozPronta = (voz?.setLanguage(Locale.forLanguageTag("pt-BR")) ?: -1) >= 0; voz?.setSpeechRate(.92f) } }
    }
    private val quedas = ArrayDeque<Long>()
    @SuppressLint("SetJavaScriptEnabled", "AddJavascriptInterface")
    private fun abreTela() {
        val w = runCatching { WebView(this) }.getOrElse { semTela(); return }; this.w = w; w.setBackgroundColor(Color.parseColor("#FFF0BD")); setContentView(w)
        w.settings.javaScriptEnabled = true; w.settings.domStorageEnabled = true; w.settings.textZoom = 100; w.settings.mediaPlaybackRequiresUserGesture = false
        w.webViewClient = object : WebViewClient() {
            // Nada vem da internet: só os arquivos de dentro do app.
            override fun shouldInterceptRequest(v: WebView, r: WebResourceRequest): WebResourceResponse {
                val n = r.url.path.orEmpty().removePrefix("/").ifEmpty { "index.html" }
                val tipo = when (n.substringAfterLast('.')) { "html" -> "text/html"; "js" -> "text/javascript"; "css" -> "text/css"; "json" -> "application/json"; "webp" -> "image/webp"; "svg" -> "image/svg+xml"; "woff2" -> "font/woff2"; "m4a" -> "audio/mp4"; else -> "application/octet-stream" }
                val f = if (r.url.host == HOST && !n.contains("..")) runCatching { assets.open(n) }.getOrNull() else null
                return if (f != null) WebResourceResponse(tipo, "utf-8", f) else WebResourceResponse("text/plain", "utf-8", 404, "Nao encontrado", emptyMap(), "".byteInputStream())
            }
            override fun shouldOverrideUrlLoading(v: WebView, r: WebResourceRequest) = r.url.host != HOST
            /** O desenho da tela caiu (celular com pouca memória). Sem isto o Android fecha o app inteiro, e o bloqueio cai junto. */
            override fun onRenderProcessGone(v: WebView, d: RenderProcessGoneDetail): Boolean {
                if (v !== this@Tela.w) { v.destroy(); return true }
                this@Tela.w = null; semTela(); v.destroy(); val t = SystemClock.elapsedRealtime(); quedas.addLast(t); while (quedas.isNotEmpty() && t - quedas.first() > 60_000) quedas.removeFirst()
                if (quedas.size < 4) window.decorView.postDelayed({ if (this@Tela.w == null && !isDestroyed) abreTela() }, 600L * quedas.size)
                return true
            }
        }
        w.addJavascriptInterface(Ponte(), "Elo"); w.loadUrl("https://$HOST/index.html")
    }
    /** Cobre o aplicativo pausado enquanto a tela de verdade volta. */
    private fun semTela() {
        val c = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER; setBackgroundColor(Color.parseColor("#FFF0BD")); setPadding(64, 64, 64, 64) }
        c.addView(TextView(this).apply { text = "ELO Educação"; textSize = 24f; gravity = Gravity.CENTER; setTextColor(Color.parseColor("#03282B")) })
        c.addView(Button(this).apply { text = "Abrir de novo"; setOnClickListener { if (this@Tela.w == null) { quedas.clear(); abreTela() } } }, LinearLayout.LayoutParams(-2, -2).apply { topMargin = 48 })
        setContentView(c)
    }
    private fun le(i: Intent) { motivo = i.getStringExtra("motivo"); coberto = i.getStringExtra("app"); i.data?.getQueryParameter("c")?.let { codigo = it } }
    private var codigo: String? = null
    private fun abrePais() { startActivity(Intent(this, Pais::class.java)); finish() }
    override fun onNewIntent(i: Intent) { super.onNewIntent(i); val antes = motivo; setIntent(i); le(i); if (antes != motivo || codigo != null) muda() }
    override fun onResume() { super.onResume(); aberta = true; muda(); Rede.sincroniza(this) { runOnUiThread { muda() } }; if (motivo != null) silencia(); pedeAviso() }
    override fun onPause() { super.onPause(); aberta = false; voz?.stop(); w?.evaluateJavascript("window.eloCala&&eloCala()", null) }
    override fun onDestroy() { voz?.shutdown(); foco?.let { getSystemService(AudioManager::class.java).abandonAudioFocusRequest(it) }; w?.destroy(); super.onDestroy() }
    /** Vídeo em janelinha ou música por baixo: pede o som para si, e o outro aplicativo pausa. */
    private fun silencia() {
        val f = foco ?: AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN).setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).build()).build().also { foco = it }
        getSystemService(AudioManager::class.java).requestAudioFocus(f)
    }
    private fun muda() = w?.evaluateJavascript("window.eloMudou&&eloMudou()", null)
    /** O aviso fixo diz que o ELO está ligado. No Android 13 em diante ele precisa de permissão, pedida depois do bloqueio. */
    private fun pedeAviso() { if (Build.VERSION.SDK_INT >= 33 && d.ligado && d.protecao && motivo == null && !pediuAviso && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) { pediuAviso = true; requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 1) } }
    private var pediuAviso = false
    private fun casa() = startActivity(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    /** Voltar não devolve o aplicativo fechado: vai para a tela inicial do celular. */
    @Deprecated("Deprecated in Java") override fun onBackPressed() = casa()

    inner class Ponte {
        /** O motivo é refeito a cada pergunta: se os pais liberaram, a tela muda sozinha. */
        @JavascriptInterface fun estado(): String = synchronized(d) {
            val a = d.agora(); val s = d.motor.situacao(d.regras, a)?.id
            val m = when (motivo) { null -> null; "pin" -> if (d.aberto) null else "pin"; "fechado" -> if (d.regras.apps[coberto] == "fechado") "fechado" else null; else -> if (coberto?.let { d.motor.decide(it, d.essencial(it), d.regras, a) } != null) s else null }
            JSONObject().put("ligado", d.ligado).put("protecao", d.protecao).put("crianca", d.crianca).put("motivo", m).put("situacao", s).put("cobriu", motivo != null).put("codigo", codigo)
                .put("falta", d.motor.falta(d.regras, a)).put("hoje", d.motor.hoje + d.motor.outros).put("aula", d.motor.aula).put("regras", d.pacote?.optJSONObject("regras")).put("feitas", d.feitas)
                .put("app", coberto?.let { d.lancaveis[it] }).put("lojaFora", instaladoPorFora()).toString()
        }
        @JavascriptInterface fun minhas(): String = d.pacote?.optJSONArray("minhas")?.toString() ?: "[]"
        @JavascriptInterface fun terminou(j: String): Boolean = synchronized(d) {
            val o = JSONObject(j); val a = d.agora(); d.fez(o.put("em", a.ms)); val livre = d.motor.aprendeu(o.getInt("segundos"), d.regras, a); d.guarda(); Rede.sincroniza(this@Tela); livre
        }
        @JavascriptInterface fun parear(c: String) { codigo = null; Rede.entra(this@Tela, c) { erro -> runOnUiThread { w?.evaluateJavascript("eloPareou(${if (erro == null) "null" else JSONObject.quote(erro)})", null) } } }
        @JavascriptInterface fun pin(v: String) = d.pin(v)
        @JavascriptInterface fun permitir() { d.abre(); pedindo = true; startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)) }
        /** Este é o celular de um dos pais. */
        @JavascriptInterface fun pais() = runOnUiThread { d.dosPais = true; abrePais() }
        @JavascriptInterface fun detalhes() { d.abre(); startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName"))) }
        /** Volta para o aplicativo que estava coberto. */
        @JavascriptInterface fun voltar() { val i = coberto?.let { packageManager.getLaunchIntentForPackage(it) }; motivo = null; runOnUiThread { if (i != null) startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) else casa() } }
        @JavascriptInterface fun sair() = runOnUiThread { casa() }
        @JavascriptInterface fun falar(t: String): Boolean { if (vozPronta) voz?.speak(t, TextToSpeech.QUEUE_FLUSH, null, "aula"); return vozPronta }
        @JavascriptInterface fun calar() { voz?.stop() }
    }
    private fun instaladoPorFora() = runCatching { @Suppress("DEPRECATION") packageManager.getInstallerPackageName(packageName) }.getOrNull() != "com.android.vending"
    companion object { const val HOST = "edu.elo.app"; @Volatile var aberta = false; /** Foi ligar o serviço nas Configurações: quando ligar, o ELO volta sozinho. */ @Volatile var pedindo = false }
}
