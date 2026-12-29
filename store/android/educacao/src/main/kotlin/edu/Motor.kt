package edu

import org.json.JSONArray
import org.json.JSONObject

/** Hora do aparelho, já separada do jeito que as regras usam. dia: AAAA-MM-DD; semana: 0 = domingo. */
data class Agora(val ms: Long, val dia: String, val minuto: Int, val semana: Int)

/** Por que está fechado. O texto de cada um fica na tela da criança. */
enum class Motivo(val id: String) { AULA("aula"), LIMITE("limite"), HORARIO("horario"), PAIS("pais"), FECHADO("fechado"), PIN("pin") }

data class Regras(
    val uso: Int = 30, val aula: Int = 5, val limite: Int = 120,
    val dias: Set<Int> = (0..6).toSet(), val inicio: Int = 7 * 60, val fim: Int = 20 * 60 + 30,
    val apps: Map<String, String> = emptyMap(), val pausado: Boolean = false, val extraAte: Long = 0,
) {
    companion object {
        private fun min(h: String, padrao: Int) = h.split(":").mapNotNull { it.toIntOrNull() }.let { if (it.size == 2) it[0] * 60 + it[1] else padrao }
        fun de(o: JSONObject?): Regras {
            val r = o?.optJSONObject("regras") ?: return Regras()
            val d = r.optJSONArray("dias"); val a = r.optJSONObject("apps") ?: JSONObject()
            return Regras(
                r.optInt("uso", 30), r.optInt("aula", 5), r.optInt("limite", 120),
                if (d == null) (0..6).toSet() else (0 until d.length()).map { d.getInt(it) }.toSet(),
                min(r.optString("inicio"), 420), min(r.optString("fim"), 1230),
                a.keys().asSequence().associateWith { a.getString(it) }, o.optBoolean("pausado"), o.optLong("extraAte"),
            )
        }
    }
}

/**
 * A conta do tempo. Não toca em nada do Android: recebe a hora e o aplicativo aberto e diz se pode.
 * Tudo que ele sabe cabe em um JSON, gravado no aparelho, e por isso continua certo sem internet e depois de reiniciar.
 */
class Motor(salvo: JSONObject? = null) {
    var dia = salvo?.optString("dia") ?: ""; private set
    /** Segundos de diversão hoje e desde a última aula; segundos de aula já feitos nesta pausa. */
    var hoje = salvo?.optInt("hoje") ?: 0; private set
    var ciclo = salvo?.optInt("ciclo") ?: 0; private set
    var aula = salvo?.optInt("aula") ?: 0; private set
    /** O que a criança usou hoje em outros aparelhos dela. */
    var outros = salvo?.optInt("outros") ?: 0
    val porApp = HashMap<String, Int>().apply { salvo?.optJSONObject("porApp")?.let { o -> o.keys().forEach { put(it, o.getInt(it)) } } }
    /** Dias já fechados, à espera de internet para ir ao servidor. */
    private val fechados = ArrayList<JSONObject>().apply { salvo?.optJSONArray("fechados")?.let { a -> (0 until a.length()).forEach { add(a.getJSONObject(it)) } } }

    fun json(): JSONObject = JSONObject().put("dia", dia).put("hoje", hoje).put("ciclo", ciclo).put("aula", aula).put("outros", outros).put("porApp", JSONObject(porApp as Map<*, *>)).put("fechados", JSONArray(fechados))

    private fun vira(a: Agora) {
        if (dia == a.dia) return
        if (dia.isNotEmpty() && hoje > 0) { fechados += uso(); while (fechados.size > 13) fechados.removeAt(0) }
        dia = a.dia; hoje = 0; ciclo = 0; aula = 0; outros = 0; porApp.clear()
    }
    private fun uso() = JSONObject().put("dia", dia).put("segundos", hoje).put("apps", JSONObject(porApp as Map<*, *>))
    fun usos(): JSONArray = JSONArray(fechados).also { if (dia.isNotEmpty()) it.put(uso()) }
    /** O servidor confirmou estes dias. */
    fun enviados(quantos: Int) { repeat(minOf(quantos, fechados.size)) { fechados.removeAt(0) } }

    /** Só a diversão é medida e fechada. essencial = padrão do aparelho (telefone, contatos, mensagens...). */
    fun tipo(app: String, essencial: Boolean, r: Regras) = r.apps[app] ?: if (essencial) "livre" else "diversao"

    /** null = pode usar. */
    fun decide(app: String, essencial: Boolean, r: Regras, a: Agora): Motivo? {
        vira(a)
        when (tipo(app, essencial, r)) { "livre" -> return null; "fechado" -> return Motivo.FECHADO }
        return situacao(r, a)
    }
    /** Como está a diversão agora, seja qual for o aplicativo. */
    fun situacao(r: Regras, a: Agora): Motivo? {
        vira(a)
        return when {
            r.pausado -> Motivo.PAIS
            r.extraAte > a.ms -> null
            a.semana !in r.dias || a.minuto < r.inicio || a.minuto >= r.fim -> Motivo.HORARIO
            r.limite > 0 && hoje + outros >= r.limite * 60 -> Motivo.LIMITE
            ciclo >= r.uso * 60 -> Motivo.AULA
            else -> null
        }
    }
    /** Segundos até a próxima pausa. */
    fun falta(r: Regras, a: Agora): Int {
        vira(a); if (situacao(r, a) != null) return 0
        if (r.extraAte > a.ms) return ((r.extraAte - a.ms) / 1000).toInt()
        var s = minOf(r.uso * 60 - ciclo, (r.fim - a.minuto) * 60)
        if (r.limite > 0) s = minOf(s, r.limite * 60 - hoje - outros)
        return maxOf(0, s)
    }
    /** Passaram s segundos com este aplicativo de diversão na tela. O tempo que os pais deram a mais não gasta o período. */
    fun passa(app: String, s: Int, r: Regras, a: Agora) {
        vira(a); if (s <= 0) return
        hoje += s; porApp[app] = (porApp[app] ?: 0) + s
        if (r.extraAte <= a.ms) ciclo += s
    }
    /** Aula concluída. Devolve true quando completou o tempo de aula e liberou o próximo período. */
    fun aprendeu(s: Int, r: Regras, a: Agora): Boolean {
        vira(a); if (ciclo < r.uso * 60) return false
        aula += s; if (aula < r.aula * 60) return false
        ciclo = 0; aula = 0; return true
    }
}
