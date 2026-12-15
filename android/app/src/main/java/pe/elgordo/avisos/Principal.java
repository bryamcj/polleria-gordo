// SPDX-License-Identifier: AGPL-3.0-or-later
package pe.elgordo.avisos;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ComponentName;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.provider.Settings;
import android.text.InputType;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.Switch;
import android.widget.TextView;
import android.widget.Toast;

/** La única pantalla: estado, datos de conexión y permisos. */
public class Principal extends Activity {
    private final Handler reloj = new Handler(Looper.getMainLooper());
    private LinearLayout caja;
    private TextView estado;

    @Override
    protected void onCreate(Bundle guardado) {
        super.onCreate(guardado);
        int margen = (int) (20 * getResources().getDisplayMetrics().density);
        caja = new LinearLayout(this);
        caja.setOrientation(LinearLayout.VERTICAL);
        caja.setPadding(margen, margen, margen, margen);
        ScrollView rollo = new ScrollView(this);
        rollo.setFitsSystemWindows(true);
        rollo.addView(caja);
        setContentView(rollo);

        estado = new TextView(this);
        estado.setTextSize(16);
        caja.addView(estado);

        EditText url = campo("Dirección de la página (https://…)", InputType.TYPE_TEXT_VARIATION_URI);
        url.setText(Ajustes.url(this));
        EditText clave = campo("Clave de envío", InputType.TYPE_TEXT_VARIATION_PASSWORD);
        if (!Ajustes.clave(this).isEmpty()) clave.setHint("Clave guardada (escribe solo para cambiarla)");

        Switch enviar = interruptor("Enviar los pagos de este celular", Ajustes.enviar(this));
        Switch hablar = interruptor("Leer en voz alta los avisos de El Gordo", Ajustes.hablar(this));

        boton("Guardar", () -> {
            android.content.SharedPreferences.Editor e = Ajustes.de(this).edit()
                    .putString("url", url.getText().toString().trim())
                    .putBoolean("enviar", enviar.isChecked())
                    .putBoolean("hablar", hablar.isChecked());
            String nueva = clave.getText().toString().trim();
            if (!nueva.isEmpty()) e.putString("clave", nueva);
            e.apply();
            clave.setText("");
            if (enviar.isChecked() && !Ajustes.configurado(this)) {
                Toast.makeText(this, "Para enviar faltan la dirección https o la clave", Toast.LENGTH_LONG).show();
                return;
            }
            stopService(new Intent(this, Servicio.class));
            Lector.reconectar(this);
            Servicio.arrancar(this);
            Cola.despachar(this);
            Toast.makeText(this, "Guardado", Toast.LENGTH_SHORT).show();
        });
        boton("1. Permitir leer notificaciones", () -> abrir(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)));
        boton("2. Batería sin restricciones", this::pedirBateria);
        boton("3. Autoinicio (Xiaomi)", () -> abrir(new Intent().setComponent(new ComponentName(
                "com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity"))));
        boton("Probar la voz", () -> Voz.decir(this, "¡Yape recibido! Prueba pagó un sol."));

        if (Build.VERSION.SDK_INT >= 33) requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 1);
    }

    @Override
    protected void onResume() {
        super.onResume();
        Servicio.arrancar(this);
        refrescar();
    }

    @Override
    protected void onPause() {
        reloj.removeCallbacksAndMessages(null);
        super.onPause();
    }

    private void refrescar() {
        String permitidos = Settings.Secure.getString(getContentResolver(), "enabled_notification_listeners");
        boolean permiso = permitidos != null && permitidos.contains(getPackageName() + "/");
        boolean bateria = getSystemService(PowerManager.class).isIgnoringBatteryOptimizations(getPackageName());
        estado.setText((permiso ? (Lector.conectado ? "✔ Leyendo notificaciones" : "✖ Lector desconectado") : "✖ Falta el permiso de notificaciones")
                + "\n" + (bateria ? "✔ Batería sin restricciones" : "✖ Falta quitar la restricción de batería")
                + "\nPagos por enviar: " + Cola.pendientes(this)
                + "\nÚltimo pago: " + (Ajustes.leer(this, "ultimoPago").isEmpty() ? "ninguno" : Ajustes.leer(this, "ultimoPago")));
        reloj.removeCallbacksAndMessages(null);
        reloj.postDelayed(this::refrescar, 2000);
    }

    @SuppressLint("BatteryLife")
    private void pedirBateria() {
        abrir(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getPackageName())));
    }

    private void abrir(Intent i) {
        try { startActivity(i); }
        catch (RuntimeException e) {
            startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName())));
        }
    }

    private EditText campo(String pista, int tipo) {
        EditText t = new EditText(this);
        t.setHint(pista);
        t.setSingleLine(true);
        t.setInputType(InputType.TYPE_CLASS_TEXT | tipo);
        caja.addView(t);
        return t;
    }

    private Switch interruptor(String nombre, boolean valor) {
        Switch s = new Switch(this);
        s.setText(nombre);
        s.setChecked(valor);
        s.setMinHeight((int) (48 * getResources().getDisplayMetrics().density));
        caja.addView(s);
        return s;
    }

    private void boton(String nombre, Runnable accion) {
        Button b = new Button(this);
        b.setText(nombre);
        b.setAllCaps(false);
        b.setOnClickListener(v -> accion.run());
        caja.addView(b);
    }
}
