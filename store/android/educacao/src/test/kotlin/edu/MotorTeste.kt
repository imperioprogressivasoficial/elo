package edu

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class MotorTeste {
    private val yt = "com.google.android.youtube"
    private fun as_(h: Int, m: Int = 0, dia: String = "2026-12-29", semana: Int = 2, ms: Long = 1_000_000) = Agora(ms, dia, h * 60 + m, semana)
    private fun usa(m: Motor, r: Regras, seg: Int, a: Agora = as_(10)) { var t = 0; while (t < seg && m.decide(yt, false, r, a) == null) { m.passa(yt, 1, r, a); t++ } }

    @Test fun trinta_minutos_bloqueia_aula_libera_mais_trinta() {
        val m = Motor(); val r = Regras(uso = 30, aula = 10, limite = 120); val a = as_(10)
        usa(m, r, 9999); assertEquals(1800, m.hoje); assertEquals(Motivo.AULA, m.decide(yt, false, r, a))
        assertFalse(m.aprendeu(300, r, a)); assertEquals("aula pela metade não libera", Motivo.AULA, m.decide(yt, false, r, a))
        assertTrue(m.aprendeu(300, r, a)); assertNull(m.decide(yt, false, r, a)); assertEquals(1800, m.falta(r, a))
        usa(m, r, 9999); assertEquals(3600, m.hoje); assertEquals(Motivo.AULA, m.decide(yt, false, r, a))
    }
    @Test fun limite_do_dia_vale_mais_que_a_aula_e_soma_outros_aparelhos() {
        val m = Motor(); val r = Regras(uso = 30, aula = 5, limite = 60); m.decide(yt, false, r, as_(10)); m.outros = 1800
        usa(m, r, 9999); assertEquals(1800, m.hoje); assertEquals(Motivo.LIMITE, m.situacao(r, as_(10)))
        m.aprendeu(600, r, as_(10)); assertEquals("aula não passa por cima do limite", Motivo.LIMITE, m.situacao(r, as_(10)))
        assertNull("dia novo começa do zero", m.decide(yt, false, r, as_(10, dia = "2026-12-30", semana = 3))); assertEquals(0, m.hoje)
        assertEquals("o dia fechado espera o envio", 2, m.usos().length()); m.enviados(1); assertEquals(1, m.usos().length())
    }
    @Test fun horario_e_dias() {
        val m = Motor(); val r = Regras(inicio = 7 * 60, fim = 20 * 60, dias = setOf(1, 2, 3))
        assertEquals(Motivo.HORARIO, m.situacao(r, as_(6, 59))); assertNull(m.situacao(r, as_(7))); assertNull(m.situacao(r, as_(19, 59))); assertEquals(Motivo.HORARIO, m.situacao(r, as_(20)))
        assertEquals(Motivo.HORARIO, m.situacao(r, as_(10, semana = 0))); assertEquals("a pausa chega antes: fim do horário", 60, m.falta(r, as_(19, 59)))
    }
    @Test fun pais_bloqueiam_e_dao_mais_tempo() {
        val m = Motor(); val r = Regras(uso = 5, limite = 5); val a = as_(22)
        assertEquals(Motivo.PAIS, m.situacao(r.copy(pausado = true), as_(10)))
        val extra = r.copy(extraAte = a.ms + 600_000); assertNull("fora do horário, mas liberado", m.situacao(extra, a)); assertEquals(600, m.falta(extra, a))
        m.passa(yt, 60, extra, a); assertEquals(60, m.hoje); assertEquals("tempo dado pelos pais não gasta o período", 0, m.ciclo)
        assertEquals("o bloqueio vence o tempo extra", Motivo.PAIS, m.situacao(extra.copy(pausado = true), a))
        assertEquals("acabou o extra", Motivo.HORARIO, m.situacao(extra, a.copy(ms = a.ms + 600_001)))
    }
    @Test fun essenciais_sempre_abertos_e_fechado_sempre_fechado() {
        val m = Motor(); val r = Regras(pausado = true, apps = mapOf("jogo" to "fechado", yt to "livre"))
        assertNull("telefone", m.decide("telefone", true, r, as_(3))); assertNull("os pais liberaram", m.decide(yt, false, r, as_(3)))
        assertEquals(Motivo.FECHADO, m.decide("jogo", true, r.copy(pausado = false), as_(10))); assertEquals(Motivo.PAIS, m.decide("outro", false, r, as_(10)))
    }
    @Test fun aula_por_vontade_propria_nao_acumula() { val m = Motor(); val r = Regras(uso = 30, aula = 5); val a = as_(10); usa(m, r, 600); assertFalse(m.aprendeu(600, r, a)); assertEquals(600, m.ciclo); assertEquals(0, m.aula) }
    @Test fun desligar_o_celular_nao_zera() {
        val r = Regras(uso = 30); val m = Motor(); usa(m, r, 1700); val n = Motor(JSONObject(m.json().toString()))
        assertEquals(1700, n.ciclo); assertEquals(100, n.falta(r, as_(10))); assertEquals(1700, n.porApp[yt])
    }
    @Test fun regras_do_servidor() {
        val r = Regras.de(JSONObject("""{"pausado":true,"extraAte":5,"regras":{"uso":20,"aula":3,"limite":0,"dias":[1,5],"inicio":"08:15","fim":"19:00","apps":{"a.b":"livre"}}}"""))
        assertEquals(Regras(20, 3, 0, setOf(1, 5), 495, 1140, mapOf("a.b" to "livre"), true, 5), r); assertEquals(Regras(), Regras.de(null))
    }
}
