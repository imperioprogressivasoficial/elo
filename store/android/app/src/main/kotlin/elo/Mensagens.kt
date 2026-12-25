package br.elo

import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import org.json.JSONObject

/** O servidor manda a situação da viagem e o cartão se redesenha, com o app aberto ou fechado. */
class Mensagens : FirebaseMessagingService() {
    override fun onMessageReceived(m: RemoteMessage) { Cartao.le(m.data)?.let { Aviso.mostra(this, it) }; Widget.renova(this) }

    override fun onNewToken(token: String) {
        val g = Elo.guarda(this); val antigo = g.getString("token", null); g.edit().putString("token", token).apply()
        if (antigo != null && antigo != token) Elo.fila.execute { runCatching { Elo.manda("/api/aparelho/troca", JSONObject().put("segredo", Elo.segredo(this)).put("antigo", antigo).put("token", token)) } }
    }
}
