package br.elo

import org.json.JSONObject

/** A situação da viagem, como o servidor descreve em artifacts/api-server/src/lib/cartao.ts. */
data class Cartao(
    val id: String, val viagem: String, val motorista: Boolean, val titulo: String, val texto: String, val selo: String,
    val pct: Int, val chegada: Long, val escola: Boolean, val nome: String, val foto: String, val url: String, val fim: Boolean,
    val antes: Int, val tipo: String, val quem: String, val fotoQuem: String, val placa: String, val modelo: String,
) {
    /** Muda só isto entre um desenho e outro. */
    val cara get() = "$titulo|$texto|$selo|$pct|$antes|$fim"

    companion object {
        fun le(d: Map<String, String>): Cartao? {
            val id = d["id"]?.takeIf { Regex("viagem(-van)?:\\d{1,10}").matches(it) } ?: return null
            fun t(k: String) = d[k].orEmpty()
            return Cartao(id, t("viagem"), t("para") == "motorista", t("titulo"), t("texto"), t("selo"), (t("pct").toDoubleOrNull() ?: 0.0).toInt().coerceIn(0, 100), t("chegada").toDoubleOrNull()?.toLong() ?: 0, t("destino") == "escola",
                t("nome"), t("foto"), t("url").takeIf { it.startsWith("/") && !it.startsWith("//") } ?: "/", t("fim") in listOf("1", "true"), (t("antes").toDoubleOrNull() ?: 0.0).toInt().coerceIn(0, 99),
                t("tipo").takeIf { it == "carro" || it == "onibus" } ?: "van", t("motorista"), t("fotoMotorista"), t("placa"), t("modelo"))
        }
        fun le(j: JSONObject): Cartao? = le(j.keys().asSequence().associateWith { if (j.isNull(it)) "" else j.get(it).toString() })
    }
}
