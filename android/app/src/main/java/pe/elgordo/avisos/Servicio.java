// SPDX-License-Identifier: AGPL-3.0-or-later
package pe.elgordo.avisos;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

/**
 * Mantiene viva la app y, cada minuto, comprueba el lector, avisa al servidor y vacía la cola.
 * La señal solo se envía si el lector está conectado: «conectado» en la página significa que sí se leen pagos.
 */
public class Servicio extends Service {
    private static final String CANAL = "activo";
    private ScheduledExecutorService reloj;
    private PowerManager.WakeLock despierto;
    private int desconectado;

    static void arrancar(Context c) {
        if (!Ajustes.enviar(c) && !Ajustes.hablar(c)) return;
        try { c.startForegroundService(new Intent(c, Servicio.class)); } catch (RuntimeException ignorado) { }
    }

    @Override
    public void onCreate() {
        super.onCreate();
        getSystemService(NotificationManager.class)
                .createNotificationChannel(new NotificationChannel(CANAL, "Estado de la app", NotificationManager.IMPORTANCE_LOW));
        Notification n = aviso("Iniciando…");
        if (Build.VERSION.SDK_INT >= 34) startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
        else startForeground(1, n);
        despierto = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "avisos:activo");
        despierto.setReferenceCounted(false);
        reloj = Executors.newSingleThreadScheduledExecutor();
        reloj.scheduleWithFixedDelay(this::revisar, 5, 60, TimeUnit.SECONDS);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (!Ajustes.enviar(this) && !Ajustes.hablar(this)) { stopSelf(); return START_NOT_STICKY; }
        // Solo el celular que envía necesita quedarse despierto para la señal de cada minuto.
        if (Ajustes.enviar(this)) despierto.acquire();
        else if (despierto.isHeld()) despierto.release();
        return START_STICKY;
    }

    private void revisar() {
        try {
            String estado;
            if (Lector.conectado) {
                desconectado = 0;
                estado = "Leyendo avisos";
                if (Ajustes.enviar(this) && Ajustes.configurado(this)) {
                    int codigo = Red.post(this, "/api/latido?cada=1", "", "");
                    if (codigo >= 200 && codigo < 300) estado = "Conectado";
                    else estado = codigo == 401 ? "Clave de envío incorrecta" : "Sin conexión con el servidor";
                }
            } else {
                estado = "El lector está desconectado";
                Lector.reconectar(this);
                if (++desconectado >= 2) reiniciarLector();
            }
            if (Ajustes.enviar(this)) Cola.despachar(this);
            getSystemService(NotificationManager.class).notify(1, aviso(estado));
        } catch (RuntimeException e) {
            Ajustes.anotar(this, "ultimoError", String.valueOf(e));
        }
    }

    /** Apagar y encender el componente obliga a Android a enlazarlo de nuevo, sin quitar el permiso. */
    private void reiniciarLector() {
        ComponentName lector = new ComponentName(this, Lector.class);
        PackageManager pm = getPackageManager();
        pm.setComponentEnabledSetting(lector, PackageManager.COMPONENT_ENABLED_STATE_DISABLED, PackageManager.DONT_KILL_APP);
        pm.setComponentEnabledSetting(lector, PackageManager.COMPONENT_ENABLED_STATE_ENABLED, PackageManager.DONT_KILL_APP);
        Lector.reconectar(this);
    }

    private Notification aviso(String estado) {
        PendingIntent abrir = PendingIntent.getActivity(this, 0, new Intent(this, Principal.class), PendingIntent.FLAG_IMMUTABLE);
        return new Notification.Builder(this, CANAL)
                .setSmallIcon(R.drawable.icono)
                .setContentTitle("Avisos El Gordo")
                .setContentText(estado)
                .setContentIntent(abrir)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .build();
    }

    @Override
    public void onDestroy() {
        if (reloj != null) reloj.shutdownNow();
        if (despierto != null && despierto.isHeld()) despierto.release();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) { return null; }
}
