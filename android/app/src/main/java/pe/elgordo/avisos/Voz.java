// SPDX-License-Identifier: AGPL-3.0-or-later
package pe.elgordo.avisos;

import android.content.Context;
import android.media.AudioAttributes;
import android.speech.tts.TextToSpeech;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/** Voz del sistema. Lo que llegue antes de que esté lista se dice apenas arranque. */
final class Voz {
    private static TextToSpeech tts;
    private static boolean lista;
    private static final List<String> ESPERA = new ArrayList<>();

    static synchronized void decir(Context c, String frase) {
        if (lista) { hablar(frase); return; }
        ESPERA.add(frase);
        if (tts == null) tts = new TextToSpeech(c.getApplicationContext(), Voz::iniciada);
    }

    private static synchronized void iniciada(int estado) {
        if (estado != TextToSpeech.SUCCESS) { tts = null; return; } // se vuelve a intentar con el próximo aviso
        if (tts.setLanguage(new Locale("es", "MX")) < TextToSpeech.LANG_AVAILABLE) tts.setLanguage(new Locale("es", "US"));
        tts.setAudioAttributes(new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build());
        lista = true;
        for (String f : ESPERA) hablar(f);
        ESPERA.clear();
    }

    private static void hablar(String frase) {
        if (tts.speak(frase, TextToSpeech.QUEUE_ADD, null, "aviso" + System.nanoTime()) == TextToSpeech.ERROR) {
            tts.shutdown(); // el motor de voz se cerró: se crea otro
            tts = null;
            lista = false;
        }
    }
}
