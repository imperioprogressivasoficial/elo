package br.elo

import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import com.google.androidbrowserhelper.trusted.LauncherActivity

/** Abre o site em tela cheia. Na primeira vez espera um instante pelo endereço do cartão da viagem. */
class Abre : LauncherActivity() {
    private var abriu = false

    override fun shouldLaunchImmediately() = Elo.guarda(this).contains("token")

    override fun onCreate(estado: Bundle?) {
        super.onCreate(estado)
        if (shouldLaunchImmediately() || isFinishing) return
        Handler(Looper.getMainLooper()).postDelayed(::abre, 2500)
        Elo.pedeEndereco(this) { runOnUiThread(::abre) }
    }

    private fun abre() { if (abriu || isFinishing || isDestroyed) return; abriu = true; launchTwa() }

    override fun launchTwa() { super.launchTwa(); Widget.logoDepoisDeAbrir(this) }

    // Fechou o app: o widget já mostra o que mudou lá dentro.
    override fun onDestroy() { super.onDestroy(); Widget.renova(this) }

    override fun getLaunchingUrl(): Uri = Elo.comEndereco(this, super.getLaunchingUrl())
}
