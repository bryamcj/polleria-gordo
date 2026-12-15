// SPDX-License-Identifier: AGPL-3.0-or-later
package pe.elgordo.avisos;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Al encender el celular o actualizar la app, vuelve a trabajar sin abrirla. */
public class Arranque extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent intent) {
        String accion = intent.getAction();
        if (!Intent.ACTION_BOOT_COMPLETED.equals(accion) && !Intent.ACTION_MY_PACKAGE_REPLACED.equals(accion)) return;
        Lector.reconectar(c);
        Servicio.arrancar(c);
    }
}
