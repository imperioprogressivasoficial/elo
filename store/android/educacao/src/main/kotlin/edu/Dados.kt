package edu

import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.os.BatteryManager
import android.os.Process
import android.os.SystemClock
import android.provider.AlarmClock
import android.provider.ContactsContract
import android.provider.MediaStore
import android.provider.Settings
import android.provider.Telephony
import android.telecom.TelecomManager
import org.json.JSONArray
import org.json.JSONObject
import java.security.MessageDigest
import java.util.Calendar
import java.util.Locale

/** O que o aparelho guarda, e as perguntas que só o Android responde. Um só para o app inteiro. */
class Dados private constructor(private val c: Context) {
    private val p = c.getSharedPreferences("edu", Context.MODE_PRIVATE)
    val motor = Motor(p.getString("motor", null)?.let { JSONObject(it) })
    var pacote: JSONObject? = p.getString("pacote", null)?.let { JSONObject(it) }; private set
    var regras = Regras.de(pacote); private set
    val segredo: String? get() = p.getString("segredo", null)
    val ligado get() = segredo != null
    val crianca: String get() = pacote?.optString("crianca").orEmpty()

    fun guarda() = p.edit().putString("motor", motor.json().toString()).apply()
    /** Regras novas do servidor. O horário extra vem no relógio do servidor e é acertado para o do aparelho. */
    fun recebe(o: JSONObject, novoSegredo: String? = null) = synchronized(this) {
        val dif = System.currentTimeMillis() - o.optLong("agora", System.currentTimeMillis())
        if (o.optLong("extraAte") > 0) o.put("extraAte", o.getLong("extraAte") + dif)
        motor.outros = o.optInt("outros"); o.remove("segredo"); pacote = o; regras = Regras.de(o)
        p.edit().putString("pacote", o.toString()).apply { if (novoSegredo != null) putString("segredo", novoSegredo) }.apply(); guarda()
    }
    /** Os pais tiraram este aparelho da conta: solta tudo. */
    fun solta() = synchronized(this) { p.edit().remove("segredo").remove("pacote").remove("aulas").apply(); pacote = null; regras = Regras() }

    /* Aulas feitas: a fila que vai ao servidor e o histórico curto que escolhe a próxima. */
    var fila: JSONArray get() = JSONArray(p.getString("fila", "[]")); set(v) = p.edit().putString("fila", v.toString()).apply()
    val feitas: JSONArray get() = JSONArray(p.getString("feitas", "[]"))
    fun fez(a: JSONObject) = synchronized(this) {
        fila = fila.put(a); val f = feitas.put(JSONObject().put("aula", a.getString("aula")).put("tema", a.getString("tema")).put("acertos", a.getInt("acertos")).put("total", a.getInt("total")))
        while (f.length() > 300) f.remove(0); p.edit().putString("feitas", f.toString()).apply()
    }

    fun agora(): Agora = Calendar.getInstance().let {
        Agora(it.timeInMillis, String.format(Locale.ROOT, "%04d-%02d-%02d", it[Calendar.YEAR], it[Calendar.MONTH] + 1, it[Calendar.DAY_OF_MONTH]), it[Calendar.HOUR_OF_DAY] * 60 + it[Calendar.MINUTE], it[Calendar.DAY_OF_WEEK] - 1)
    }

    /* PIN dos pais: conferido aqui mesmo, com espera depois de cinco erros. */
    fun pin(v: String): String {
        val espera = p.getLong("pinEspera", 0) - System.currentTimeMillis(); if (espera > 0) return "espere"
        val k = pacote?.optJSONObject("pin") ?: return "sem"
        val h = MessageDigest.getInstance("SHA-256").digest((k.getString("sal") + v).toByteArray()).joinToString("") { "%02x".format(it) }
        if (h == k.getString("hash")) { p.edit().remove("pinErros").putLong("aberto", System.currentTimeMillis() + 5 * 60_000).apply(); return "ok" }
        val n = p.getInt("pinErros", 0) + 1
        p.edit().putInt("pinErros", if (n >= 5) 0 else n).apply { if (n >= 5) putLong("pinEspera", System.currentTimeMillis() + 60_000) }.apply()
        return if (n >= 5) "espere" else "errado"
    }
    /** Com o PIN, as Configurações ficam abertas por cinco minutos. */
    val aberto get() = p.getLong("aberto", 0).let { it > System.currentTimeMillis() && it < System.currentTimeMillis() + 6 * 60_000 }

    /** Enquanto o serviço está desligado não há o que proteger: o adulto está ligando pela primeira vez. */
    fun abre() { if (!protecao) p.edit().putLong("aberto", System.currentTimeMillis() + 5 * 60_000).apply() }

    /** O serviço está ligado e trabalhando? Alguns fabricantes derrubam o serviço e deixam a chave ligada: aí não há bloqueio. */
    val protecao: Boolean get() = permitido && (Guarda.eu != null || SystemClock.elapsedRealtime() - Process.getStartElapsedRealtime() < 20_000)
    /** A chave da acessibilidade está ligada nas Configurações? */
    val permitido: Boolean get() = Settings.Secure.getString(c.contentResolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES).orEmpty().split(':').any { it.startsWith("${c.packageName}/") }

    /** Celular de um dos pais: o app abre direto na conta. */
    var dosPais: Boolean get() = p.getBoolean("dosPais", false); set(v) { p.edit().putBoolean("dosPais", v).apply() }

    /* Aplicativos da tela inicial. */
    private val pm = c.packageManager
    @Volatile var lancaveis: Map<String, String> = emptyMap(); private set
    @Volatile private var essenciais: Set<String> = emptySet()
    @Volatile var casas: Set<String> = emptySet(); private set
    fun leApps() {
        fun quem(i: Intent) = pm.resolveActivity(i, 0)?.activityInfo?.packageName
        lancaveis = pm.queryIntentActivities(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER), 0).filter { it.activityInfo.packageName != c.packageName }.associate { it.activityInfo.packageName to it.loadLabel(pm).toString() }
        casas = pm.queryIntentActivities(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME), 0).map { it.activityInfo.packageName }.filter { it !in PROTEGIDOS }.toSet()
        essenciais = setOfNotNull(
            runCatching { c.getSystemService(TelecomManager::class.java)?.defaultDialerPackage }.getOrNull(), runCatching { Telephony.Sms.getDefaultSmsPackage(c) }.getOrNull(),
            quem(Intent(Intent.ACTION_DIAL)), quem(Intent(Intent.ACTION_VIEW, ContactsContract.Contacts.CONTENT_URI)), quem(Intent(AlarmClock.ACTION_SHOW_ALARMS)), quem(Intent(MediaStore.ACTION_IMAGE_CAPTURE)),
            quem(Intent.makeMainSelectorActivity(Intent.ACTION_MAIN, Intent.CATEGORY_APP_CALCULATOR)), quem(Intent.makeMainSelectorActivity(Intent.ACTION_MAIN, Intent.CATEGORY_APP_CALENDAR)),
            "com.whatsapp", "br.com.imperioprogressivas.elo",
        ) - "android"
    }
    /** Jogo, vídeo e rede social nunca entram como essenciais, nem quando o fabricante marca assim. */
    fun essencial(app: String) = app in essenciais && runCatching { pm.getApplicationInfo(app, 0).category }.getOrDefault(-1) !in setOf(ApplicationInfo.CATEGORY_GAME, ApplicationInfo.CATEGORY_VIDEO)
    fun apps() = JSONArray(lancaveis.filter { it.key !in PROTEGIDOS }.map { (k, n) -> JSONObject().put("p", k).put("n", n).apply { if (essencial(k)) put("e", true) } })
    fun bateria() = c.getSystemService(BatteryManager::class.java).getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY).takeIf { it in 0..100 }

    companion object {
        /** Onde dá para desligar ou apagar o ELO, ou instalar outro aplicativo: abre com o PIN dos pais. */
        val PROTEGIDOS = setOf("com.android.settings", "com.google.android.packageinstaller", "com.android.packageinstaller", "com.samsung.android.packageinstaller", "com.miui.packageinstaller", "com.miui.securitycenter", "com.android.vending", "com.sec.android.app.samsungapps", "com.xiaomi.mipicks",
            // Limpadores e gerentes de bateria dos fabricantes: também param aplicativos.
            "com.samsung.android.lool", "com.samsung.android.sm", "com.coloros.safecenter", "com.coloros.phonemanager", "com.oplus.battery", "com.huawei.systemmanager", "com.transsion.phonemaster", "com.asus.mobilemanager")
        @Volatile private var um: Dados? = null
        fun de(c: Context) = um ?: synchronized(this) { um ?: Dados(c.applicationContext).also { um = it } }
    }
}
