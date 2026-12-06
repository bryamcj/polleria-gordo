# Celular de cobros con iPhone: confirmar que está conectado

Tu iPhone ya manda los Yape con el Atajo que tienes. **No hace falta crear otro atajo**: ese mismo sirve para confirmar la conexión.

## Cómo confirmar la conexión (con tu atajo actual)

1. Abre en la laptop la página de pruebas y déjala a la vista.
2. En el iPhone, abre **Atajos** y **toca a mano** el atajo que manda los Yape (el de la notificación). Al tocarlo no hay ninguna notificación de Yape, así que no registra ningún pago: solo avisa «estoy vivo».
3. En la laptop, la barra debe ponerse **verde**: «Celular de cobros conectado · señal hace…».

El servidor toma **cualquier** llamada con la clave de envío como señal de vida: un pago, un aviso que no es de pago, o el atajo tocado a mano.

Si al tocarlo a mano el atajo muestra un error, es porque espera una notificación y no hay ninguna. En ese caso, en el atajo, agrega al comienzo la acción **Si** → «Entrada del atajo» **no tiene ningún valor** → **Texto** `prueba`, para que mande ese texto en su lugar. La página lo recibe, lo ignora como pago y lo cuenta como señal.

## Cuánto dura el verde

El iPhone no puede avisar cada minuto. La página supone que el iPhone avisa **cada unas 2 horas**: se mantiene verde hasta **6 horas** después de la última señal y pasa a **rojo** si no llega nada más. Para cambiarlo, agrega `?cada=N` (minutos) al final de la dirección del atajo, por ejemplo `?cada=60` para 3 horas de verde.

Por eso conviene tocar el atajo al abrir el local, o crear una automatización por hora (Atajos → Automatización → Personal → **Hora del día** → ejecutar tu atajo, sin preguntar). iOS puede demorarlas con el teléfono bloqueado.

## Cómo se ve en la página

| Barra | Qué significa |
|---|---|
| Verde «conectado · señal hace X» | Llegó una señal o un pago dentro del plazo. |
| Gris «Último aviso de Yape o Plin: HH:MM» | Solo han llegado pagos antiguos; ninguna señal reciente. |
| Rojo «sin señal desde hace X» | Hubo señal y se perdió. Revisa internet y que el atajo siga activo. |

> Probado en el servidor; **no probado con un iPhone real**. Con el iPhone bloqueado, iOS puede no ejecutar el atajo de los pagos: sigue siendo lo que falta comprobar de verdad.
