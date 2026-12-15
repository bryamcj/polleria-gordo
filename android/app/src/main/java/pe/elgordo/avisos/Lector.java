// SPDX-License-Identifier: AGPL-3.0-or-later
package pe.elgordo.avisos;

import android.app.Notification;
import android.content.ComponentName;
import android.content.Context;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import java.util.Arrays;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.Set;
import java.util.regex.Pattern;

/** Lee solo los avisos de las apps de pago y los de la propia página de El Gordo. El resto se ignora. */
public class Lector extends NotificationListenerService {
    static volatile boolean conectado;

    private static final Set<String> PAGOS = new HashSet<>(Arrays.asList(
            "com.bcp.innovacxion.yapeapp", "com.bbva.nxt_peru", "com.bcp.bank.bcp"));
    /** Frase que arma la página (nube/push.js). */
    private static final Pattern FRASE = Pattern.compile("^¡(Yape|Plin) recibido! .*");
    private static final long RECUPERAR_MS = 10 * 60 * 1000L;
    private final Set<String> dichos = new LinkedHashSet<>();

    static void reconectar(Context c) {
        try { requestRebind(new ComponentName(c, Lector.class)); } catch (RuntimeException ignorado) { }
    }

    @Override
    public void onListenerConnected() {
        conectado = true;
        Servicio.arrancar(this);
        // Lo que llegó mientras estaba desconectado y sigue en la barra (la cola evita repetirlo).
        try {
            for (StatusBarNotification n : getActiveNotifications())
                if (System.currentTimeMillis() - n.getPostTime() < RECUPERAR_MS) tratar(n, false);
        } catch (RuntimeException ignorado) { }
    }

    @Override
    public void onListenerDisconnected() {
        conectado = false;
        reconectar(this);
    }

    @Override
    public void onNotificationPosted(StatusBarNotification n) {
        if (n != null) tratar(n, true);
    }

    private void tratar(StatusBarNotification sbn, boolean conVoz) {
        Notification n = sbn.getNotification();
        if ((n.flags & Notification.FLAG_GROUP_SUMMARY) != 0 || n.extras == null) return;
        String paquete = sbn.getPackageName();
        String titulo = texto(n, Notification.EXTRA_TITLE);
        String cuerpo = texto(n, Notification.EXTRA_TEXT);
        String id = paquete + '|' + sbn.getId() + '|' + n.when + '|' + (titulo + cuerpo).hashCode();

        if (Ajustes.enviar(this) && PAGOS.contains(paquete)) {
            Cola.agregar(this, id, (titulo + " " + cuerpo).trim());
        } else if (conVoz && Ajustes.hablar(this) && esPagina(paquete) && FRASE.matcher(cuerpo).matches() && dichos.add(id)) {
            if (dichos.size() > 50) dichos.remove(dichos.iterator().next());
            Voz.decir(this, cuerpo);
        }
    }

    private static boolean esPagina(String paquete) {
        return paquete.startsWith("org.chromium.webapk.") || paquete.equals("com.android.chrome");
    }

    private static String texto(Notification n, String campo) {
        CharSequence v = n.extras.getCharSequence(campo);
        return v == null ? "" : v.toString();
    }
}
