// SPDX-License-Identifier: AGPL-3.0-or-later
package pe.elgordo.avisos;

import android.content.Context;
import android.content.SharedPreferences;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Pagos por enviar. Se guardan en disco antes de enviarlos y solo salen de la cola cuando
 * el servidor los recibe (2xx) o dice que no son un pago (422). Cualquier otro fallo se reintenta.
 */
final class Cola {
    private static final ScheduledExecutorService HILO = Executors.newSingleThreadScheduledExecutor();
    private static final long CADUCA_MS = 24 * 3600 * 1000L;
    private static final int MAXIMO = 200, VISTOS = 100, RECHAZOS = 6;
    private static boolean reintentoPendiente;
    private static int fallos;

    private static SharedPreferences disco(Context c) {
        return c.getApplicationContext().getSharedPreferences("cola", Context.MODE_PRIVATE);
    }

    private static JSONArray lista(Context c, String nombre) {
        try { return new JSONArray(disco(c).getString(nombre, "[]")); }
        catch (JSONException e) { return new JSONArray(); }
    }

    static synchronized int pendientes(Context c) { return lista(c, "pagos").length(); }

    /** Agrega el aviso una sola vez: la misma notificación repetida o actualizada no se duplica. */
    static void agregar(Context c, String id, String texto) {
        synchronized (Cola.class) {
            JSONArray vistos = lista(c, "vistos");
            for (int i = 0; i < vistos.length(); i++) if (id.equals(vistos.optString(i))) return;
            vistos.put(id);
            while (vistos.length() > VISTOS) vistos.remove(0);
            JSONArray pagos = lista(c, "pagos");
            try { pagos.put(new JSONObject().put("id", id).put("texto", texto).put("hora", System.currentTimeMillis())); }
            catch (JSONException e) { return; }
            while (pagos.length() > MAXIMO) pagos.remove(0);
            disco(c).edit().putString("vistos", vistos.toString()).putString("pagos", pagos.toString()).commit();
        }
        despachar(c);
    }

    static void despachar(Context c) {
        Context app = c.getApplicationContext();
        HILO.execute(() -> vaciar(app));
    }

    private static synchronized JSONObject primero(Context c) { return lista(c, "pagos").optJSONObject(0); }

    private static synchronized void quitar(Context c, String id) {
        JSONArray pagos = lista(c, "pagos");
        for (int i = 0; i < pagos.length(); i++) {
            JSONObject p = pagos.optJSONObject(i);
            if (p != null && id.equals(p.optString("id"))) { pagos.remove(i); break; }
        }
        disco(c).edit().putString("pagos", pagos.toString()).commit();
    }

    // Corre siempre en HILO, así que nunca hay dos envíos a la vez.
    private static void vaciar(Context c) {
        if (!Ajustes.configurado(c)) return;
        JSONObject p;
        int rechazados = 0;
        while ((p = primero(c)) != null) {
            String id = p.optString("id");
            if (System.currentTimeMillis() - p.optLong("hora") > CADUCA_MS) { quitar(c, id); continue; }
            int codigo = Red.post(c, "/api/notificacion?cada=1", p.optString("texto"), referencia(id));
            String hora = new SimpleDateFormat("dd/MM HH:mm:ss", Locale.US).format(new Date());
            if (codigo >= 200 && codigo < 300) Ajustes.anotar(c, "ultimoPago", hora + " enviado");
            else if (codigo == 422) Ajustes.anotar(c, "ultimoPago", hora + " no era un pago recibido");
            else if (codigo == 400 || codigo == 413) {
                // El servidor rechaza este aviso en particular: no debe detener a los que vienen detrás.
                if (rechazar(c, id) < RECHAZOS) {
                    Ajustes.anotar(c, "ultimoPago", hora + " rechazado (error " + codigo + "), se reintenta");
                    if (++rechazados < pendientes(c)) continue;
                    reintentar(c);
                    return;
                }
                Ajustes.anotar(c, "ultimoPago", hora + " descartado: el servidor lo rechazó " + RECHAZOS + " veces");
            } else {
                // Sin conexión, clave equivocada o servidor caído: fallarían todos, se espera.
                Ajustes.anotar(c, "ultimoPago", hora + " sin enviar (" + (codigo == 0 ? "sin conexión" : "error " + codigo) + "), se reintenta");
                reintentar(c);
                return;
            }
            fallos = 0;
            quitar(c, id);
        }
    }

    /** Pasa el aviso rechazado al final de la fila y devuelve cuántas veces lo ha sido. */
    private static synchronized int rechazar(Context c, String id) {
        JSONArray pagos = lista(c, "pagos");
        for (int i = 0; i < pagos.length(); i++) {
            JSONObject p = pagos.optJSONObject(i);
            if (p == null || !id.equals(p.optString("id"))) continue;
            int veces = p.optInt("rechazos") + 1;
            try { p.put("rechazos", veces); } catch (JSONException e) { return RECHAZOS; }
            pagos.remove(i);
            pagos.put(p);
            disco(c).edit().putString("pagos", pagos.toString()).commit();
            return veces;
        }
        return RECHAZOS;
    }

    /** Identifica la notificación ante el servidor sin mandar su contenido dos veces. */
    private static String referencia(String id) {
        try {
            StringBuilder s = new StringBuilder();
            byte[] h = MessageDigest.getInstance("SHA-256").digest(id.getBytes(StandardCharsets.UTF_8));
            for (int i = 0; i < 16; i++) s.append(String.format(Locale.US, "%02x", h[i] & 0xff));
            return s.toString();
        } catch (NoSuchAlgorithmException e) { return ""; }
    }

    private static void reintentar(Context c) {
        if (reintentoPendiente) return;
        reintentoPendiente = true;
        long[] esperas = {2, 5, 15, 30, 60};
        long espera = esperas[Math.min(fallos++, esperas.length - 1)];
        HILO.schedule(() -> { reintentoPendiente = false; vaciar(c); }, espera, TimeUnit.SECONDS);
    }
}
