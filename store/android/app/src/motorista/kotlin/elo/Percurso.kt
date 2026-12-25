package br.elo

import android.annotation.SuppressLint
import android.app.Notification
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.IBinder
import android.os.Looper
import android.os.SystemClock
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import com.google.android.gms.location.LocationCallback
import com.google.android.gms.location.LocationRequest
import com.google.android.gms.location.LocationResult
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import org.json.JSONObject
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

/** Com a tela apagada ou outro app aberto, os pais continuam vendo a van. O servidor diz quando o trajeto acabou. */
class Percurso : Service() {
    private val rede = Executors.newSingleThreadExecutor(); private val ocupado = AtomicBoolean(); private var codigo = ""; private var chave = ""; private var desde = 0L; private var visto = ""; @Volatile private var ligado = false
    private val posicao = object : LocationCallback() { override fun onLocationResult(r: LocationResult) { r.lastLocation?.let { manda(it.latitude, it.longitude, if (it.hasBearing()) it.bearing else null, if (it.hasSpeed()) it.speed else null) } } }

    override fun onBind(i: Intent?): IBinder? = null

    @SuppressLint("MissingPermission")
    override fun onStartCommand(i: Intent?, f: Int, n: Int): Int {
        try { ServiceCompat.startForeground(this, 7, comecando(), if (android.os.Build.VERSION.SDK_INT >= 29) ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION else 0) } catch (_: RuntimeException) { stopSelf(); return START_NOT_STICKY }
        val novo = i?.getStringExtra("codigo"); if (novo == null) { para(); return START_NOT_STICKY }
        codigo = novo; chave = i.getStringExtra("chave").orEmpty(); desde = SystemClock.elapsedRealtime(); visto = ""
        if (!ligado) { ligado = true; LocationServices.getFusedLocationProviderClient(this).requestLocationUpdates(LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, 2500).setMinUpdateIntervalMillis(2000).build(), posicao, Looper.getMainLooper()) }
        return START_NOT_STICKY
    }

    private fun manda(lat: Double, lng: Double, rumo: Float?, passo: Float?) {
        val idade = SystemClock.elapsedRealtime() - desde
        if (idade > 6 * 3_600_000L) { para(); return } // esqueceu ligado: o celular do motorista não é rastreado o dia todo
        if (!ligado || !ocupado.compareAndSet(false, true)) return
        rede.execute {
            try {
                val (r, j) = Elo.manda("/api/driver/$codigo/location", JSONObject().put("lat", lat).put("lng", lng).put("heading", rumo?.toDouble() ?: JSONObject.NULL).put("speed", passo?.toDouble() ?: JSONObject.NULL), if (chave.isEmpty()) emptyMap() else mapOf("x-driver-key" to chave))
                // No primeiro minuto o site ainda pode estar abrindo o trajeto.
                if ((j?.optBoolean("fim") == true && idade > 60_000) || r == 401 || r == 403 || r == 404) mainExecutorCompat { para() }
                else j?.optJSONObject("cartao")?.let(Cartao::le)?.let { if (ligado && it.cara != visto) { visto = it.cara; Aviso.mostra(this, it) } }
            } catch (_: Exception) { /* sem sinal: a próxima posição tenta de novo */ } finally { ocupado.set(false) }
        }
    }

    private fun mainExecutorCompat(f: () -> Unit) = android.os.Handler(Looper.getMainLooper()).post(f)
    private fun para() { ligado = false; LocationServices.getFusedLocationProviderClient(this).removeLocationUpdates(posicao); ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE); stopSelf() }
    override fun onDestroy() { if (ligado) { ligado = false; LocationServices.getFusedLocationProviderClient(this).removeLocationUpdates(posicao) }; rede.shutdown(); super.onDestroy() }

    private fun comecando(): Notification = NotificationCompat.Builder(this, Elo.CANAL).setSmallIcon(R.drawable.aviso).setColor(getColor(R.color.marca)).setContentTitle("Trajeto iniciado").setContentText("Os pais acompanham a viagem ao vivo.").setOngoing(true).setSilent(true)
        .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE).setContentIntent(PendingIntent.getActivity(this, 7, Intent(this, Abre::class.java), PendingIntent.FLAG_IMMUTABLE)).build()
}
