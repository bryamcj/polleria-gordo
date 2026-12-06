# Celular de cobros con iPhone: confirmar que está conectado

El iPhone ya manda los pagos de Yape con un Atajo (ver más abajo si falta crearlo). Lo que no puede hacer, a diferencia de Android, es avisar «sigo vivo» cada minuto: iOS no deja repetir un atajo tan seguido. Por eso hay **dos formas** de ver el verde en la página:

1. **Cuando entra un pago**, la página se pone verde unos minutos.
2. **Con el atajo «Probar conexión»**: lo tocas y la barra se pone verde al instante, sin esperar un Yape.

> Probado en el servidor. **El atajo en sí no se ha probado en un iPhone**: los nombres de los botones de la app Atajos están escritos de memoria y pueden variar un poco según la versión de iOS.

## Atajo «Probar conexión»

En la app **Atajos** → **+** (nuevo atajo) → nómbralo **Conexión**:

1. Agrega la acción **Obtener contenido de URL**.
2. **URL:** `https://polleria-gordo-pruebas.bryamcj.workers.dev/api/latido?cada=120`
3. Toca *Mostrar más*:
   - **Método:** POST
   - **Encabezados:** agrega `Authorization` con el valor `Bearer ` seguido de tu **clave de envío** (la misma del atajo de los Yape).
4. Agrega la acción **Mostrar resultado**. Al tocar el atajo debe decir «Señal recibida».
5. Mantén pulsado el atajo → **Compartir** → **Añadir a pantalla de inicio**, para tenerlo como botón.

El `cada=120` le dice a la página que este celular avisa «cada unas 2 horas», y la barra se mantiene verde hasta **6 horas** después del último aviso. Si lo vas a tocar menos seguido o más seguido, cambia el número (en minutos).

## Que avise solo (opcional)

En Atajos → **Automatización** → **+** → **Personal**:

- **Hora del día** (por ejemplo a la apertura y cada 2 o 3 horas del horario del local, una automatización por cada hora). En cada una: *Ejecutar atajo* → **Conexión**, y desactiva **Preguntar antes de ejecutar**.
- O **Cargador** (al conectarlo o desconectarlo) o **Abrir app** → Yape.

iOS ejecuta las automatizaciones cuando puede; con el teléfono bloqueado a veces las demora. Por eso la página usa un margen amplio y no se pone en rojo por un retraso corto.

## Cómo se ve en la página

| Barra | Qué significa |
|---|---|
| Verde «conectado · señal hace X» | El celular avisó dentro de su ritmo habitual (o entró un pago hace poco). |
| Gris «Último aviso de Yape o Plin: HH:MM» | Solo han llegado pagos; todavía no se ha usado «Conexión». |
| Rojo «sin señal desde hace X» | Había señal y se perdió. Revisa que el iPhone tenga internet y que el atajo siga activo. |

## Atajo de los pagos (el que ya tienes)

Se activa con una automatización **Notificación** de la app de Yape y manda el texto a `https://polleria-gordo-pruebas.bryamcj.workers.dev/api/notificacion` con `Authorization: Bearer <clave de envío>`. Acepta JSON `{"texto": "..."}` o texto simple. Con el iPhone **bloqueado** iOS puede no ejecutarlo; sigue siendo la parte por comprobar de verdad.
