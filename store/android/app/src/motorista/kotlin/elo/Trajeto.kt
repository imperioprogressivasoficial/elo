package br.elo

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import java.security.MessageDigest

/** Liga o GPS do trajeto a pedido do site e some. Sem o segredo deste celular, um link de fora não liga nada. */
class Trajeto : Activity() {
    private val gps = Manifest.permission.ACCESS_FINE_LOCATION
    private var codigo = ""; private var chave = ""

    override fun onCreate(estado: Bundle?) {
        super.onCreate(estado); val u = intent?.data
        codigo = u?.getQueryParameter("codigo").orEmpty(); chave = u?.getQueryParameter("chave").orEmpty()
        val certo = MessageDigest.isEqual(u?.getQueryParameter("s").orEmpty().toByteArray(), Elo.segredo(this).toByteArray())
        if (!certo || !Regex("[A-Z0-9]{4,12}").matches(codigo) || !Regex("[A-Za-z0-9_-]{0,64}").matches(chave)) { finish(); return }
        val falta = listOf(gps, Manifest.permission.ACCESS_COARSE_LOCATION, "android.permission.POST_NOTIFICATIONS").filter { (it != "android.permission.POST_NOTIFICATIONS" || Build.VERSION.SDK_INT >= 33) && checkSelfPermission(it) != PackageManager.PERMISSION_GRANTED }
        if (falta.isEmpty()) liga() else requestPermissions(falta.toTypedArray(), 1)
    }

    override fun onRequestPermissionsResult(n: Int, p: Array<out String>, r: IntArray) = liga()

    private fun liga() {
        if (checkSelfPermission(gps) == PackageManager.PERMISSION_GRANTED) { val i = Intent(this, Percurso::class.java).putExtra("codigo", codigo).putExtra("chave", chave); if (Build.VERSION.SDK_INT >= 26) startForegroundService(i) else startService(i) }
        finish()
    }
}
