// SPDX-License-Identifier: AGPL-3.0-or-later
package pe.elgordo.avisos;

import android.content.Context;
import android.content.SharedPreferences;

/** Lo que la persona configura y el último resultado. Todo queda solo en este celular. */
final class Ajustes {
    static SharedPreferences de(Context c) {
        return c.getApplicationContext().getSharedPreferences("ajustes", Context.MODE_PRIVATE);
    }
    static String url(Context c) { return de(c).getString("url", ""); }
    static String clave(Context c) { return de(c).getString("clave", ""); }
    static boolean enviar(Context c) { return de(c).getBoolean("enviar", false); }
    static boolean hablar(Context c) { return de(c).getBoolean("hablar", false); }
    static boolean configurado(Context c) { return url(c).startsWith("https://") && !clave(c).isEmpty(); }
    static void anotar(Context c, String que, String valor) { de(c).edit().putString(que, valor).apply(); }
    static String leer(Context c, String que) { return de(c).getString(que, ""); }
}
