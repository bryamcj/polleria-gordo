// SPDX-License-Identifier: AGPL-3.0-or-later
package pe.elgordo.avisos;

import android.content.Context;
import java.io.IOException;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/** Las dos únicas llamadas que hace la app, siempre a la dirección configurada. */
final class Red {
    /** Devuelve el código HTTP, o 0 si no hubo conexión. */
    static int post(Context c, String ruta, String texto, String referencia) {
        HttpURLConnection h = null;
        try {
            String base = Ajustes.url(c).replaceAll("/+$", "");
            h = (HttpURLConnection) new URL(base + ruta).openConnection();
            h.setConnectTimeout(15000);
            h.setReadTimeout(20000);
            h.setInstanceFollowRedirects(false);
            h.setRequestMethod("POST");
            h.setRequestProperty("Authorization", "Bearer " + Ajustes.clave(c));
            h.setRequestProperty("Content-Type", "text/plain; charset=utf-8");
            if (!referencia.isEmpty()) h.setRequestProperty("X-Aviso", referencia);
            byte[] cuerpo = texto.getBytes(StandardCharsets.UTF_8);
            h.setDoOutput(true);
            h.setFixedLengthStreamingMode(cuerpo.length);
            try (OutputStream o = h.getOutputStream()) { o.write(cuerpo); }
            return h.getResponseCode();
        } catch (IOException | RuntimeException e) {
            return 0;
        } finally {
            if (h != null) h.disconnect();
        }
    }
}
