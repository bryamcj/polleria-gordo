# Conectar el celular de cobros (Android) — Yape y Plin

El celular que **recibe los pagos** (el de la caja) manda a la página cada aviso de Yape o de Plin que le llega. La página lo asocia sola a la cuenta que lo espera. No hace falta instalar nada propio: se usa una app de automatización (aquí, **MacroDroid**, gratis para pocas reglas).

> Esto está **listo en el servidor, pero sin probar con un celular real**. Los textos exactos de los avisos de Plin cambian según el banco; por eso al final hay una prueba y un paso para ajustarlo.

## Lo que se necesita

| Dato | De dónde sale |
|---|---|
| **URL del receptor** | `https://TU-INSTALACION.workers.dev` |
| **Clave de envío** (`CLAVE_ENVIO`) | Se generó con `configurar-claves.ps1` y está guardada en tus contraseñas. **No** es la clave para ver la página. Si se perdió, se vuelve a generar ejecutando de nuevo `configurar-claves.ps1` (genera las dos claves nuevas). |
| Celular Android | El que recibe los Yape/Plin, con la app de Yape y la de los bancos donde se recibe Plin, con sus notificaciones activadas. |

La clave de envío va **solo en ese celular**. No la pegues en chats ni en la página.

## Cómo funciona

1. Llega una notificación de Yape o de un banco con Plin.
2. MacroDroid la lee y la manda por internet al receptor (`/api/notificacion?cada=1`) con la clave de envío.
3. El receptor se queda con **nombre, monto y medio** (y el código de seguridad de Yape) y descarta el resto. Solo acepta pagos **recibidos**; ignora los que el celular envía.
4. La página asocia el pago a la cuenta que lo espera. Si hay dudas, queda en «Por revisar».
5. Cada minuto, otra regla manda un **latido** (`/api/latido`). Si pasan 3 minutos sin señal, la página avisa «Celular de cobros sin señal».

## Paso 1: preparar el celular

1. Instala **MacroDroid** desde Play Store.
2. Abre MacroDroid y concede lo que pide, sobre todo **Acceso a las notificaciones** (Ajustes → Notificaciones → Acceso a notificaciones → MacroDroid activado).
3. Evita que Android lo duerma:
   - Ajustes → Aplicaciones → MacroDroid → Batería → **Sin restricciones**.
   - Samsung: Batería → Límites de uso en segundo plano → quitar a MacroDroid de «apps en reposo» y agregarlo a «apps que nunca se suspenden».
   - Xiaomi/Redmi/Oppo/Realme: activar **Inicio automático** para MacroDroid y bloquearlo en las apps recientes.
   - **Xiaomi con HyperOS (Android 14):** es el que más cierra apps en segundo plano. Hay que hacer las cuatro cosas: (a) Ajustes → Aplicaciones → Permisos → **Inicio automático** → activar MacroDroid; (b) Ajustes → Aplicaciones → Administrar aplicaciones → MacroDroid → **Ahorro de batería** → **Sin restricciones**; (c) en Recientes, mantener presionada la tarjeta de MacroDroid y tocar el **candado**; (d) en Ajustes → Batería, desactivar el ahorro de energía. Si se saltan, funciona unas horas y luego deja de avisar.
4. Deja el celular con datos móviles o Wi‑Fi y con carga. No cierres MacroDroid deslizándolo.

## Paso 2: regla de los pagos (Yape y Plin)

En MacroDroid: **Agregar macro**.

**Desencadenante** → Notificación → *Notificación recibida*:
- Elige las apps: **Yape** y las apps de los bancos donde llega Plin (Interbank, BBVA, Scotiabank, BCP, etc.). Búscalas en la lista de la propia app para no escribir nombres de paquete.
- Texto de la notificación: cualquiera.

**Acción** → Conectividad → *Solicitud HTTP*:
- Método: **POST**
- URL: `https://TU-INSTALACION.workers.dev/api/notificacion?cada=1`
- Encabezados (uno por línea, `nombre:valor`):
  - `Authorization:Bearer TU_CLAVE_DE_ENVIO`
  - `Content-Type:text/plain`
- Cuerpo: el **título** y el **texto** de la notificación, juntos. En el editor, el botón de «texto mágico» (`{…}`) inserta esos dos valores (se llaman algo como *Título de la notificación* y *Texto de la notificación*). Escribe uno detrás del otro, separados por un espacio.

Se manda como texto simple a propósito: así las comillas o emojis de un aviso no rompen el mensaje.

## Paso 3: regla del latido

Otra macro:
- **Desencadenante**: Fecha/Hora → *Intervalo regular* → cada **1 minuto**.
- **Acción**: Solicitud HTTP → **POST** → `https://TU-INSTALACION.workers.dev/api/latido` con el mismo encabezado `Authorization:Bearer TU_CLAVE_DE_ENVIO`.

## Paso 4: probar

Desde la computadora, con el script `nube/probar-celular.ps1` (te pide la clave de envío):

```powershell
.\nube\probar-celular.ps1         # latido + un Yape de prueba + un Plin de prueba
```

Debe verse «Recibido» para cada caso y, en la página, la barra «Celular de cobros conectado» y dos pagos de prueba. **Esos pagos de prueba hay que marcarlos como «no es de la pollería»** (o ignorarlos) para que no entren al resumen.

Luego, con el celular real: pídele a alguien un Yape de S/ 1 y otro por Plin. En MacroDroid → **Registro** se ve si la solicitud salió (código 200 = bien).

## Ver la página sin teclear clave (enlace secreto) e instalarla como app

La página no pide usuario ni contraseña: se entra con un **enlace secreto** que lleva la clave para ver, `https://TU-INSTALACION.workers.dev/?k=CLAVE_VER`. Al abrirlo una vez, el navegador guarda un permiso (cookie, un año) y ya no lo vuelve a pedir. Sin el enlace completo, la página responde «Acceso restringido». Guarda ese enlace fuera del repositorio y compártelo solo con quien deba ver el negocio. Para sacar a alguien, cambia la clave para ver (`configurar-claves.ps1`) y entrega el enlace nuevo.

Para tenerla como aplicación en Android: abre el enlace en **Chrome** → menú ⋮ → «Instalar y crear acceso directo» → «Instalar». Queda un ícono con el logo y se abre a pantalla completa. En iPhone: Safari → Compartir → «Añadir a pantalla de inicio»; la primera vez desde el ícono puede pedir el enlace de nuevo.

## Si algo no funciona

| Síntoma | Qué mirar |
|---|---|
| El registro de MacroDroid dice 401 | Clave de envío mal escrita, o sin `Bearer ` delante. |
| 422 «Ignorado» | El receptor no reconoció el aviso. Copia el texto exacto de la notificación y pásalo para ajustar el lector (Plin cambia por banco). |
| No sale nada en el registro | MacroDroid no tiene acceso a notificaciones, o Android lo suspendió (paso 1). |
| La página dice «sin señal» | Falla la regla del latido, no hay internet, o el celular suspendió MacroDroid. |
| Un pago llega y no se asocia | Normal si ninguna cuenta lo espera: queda en «Por revisar». |

## Qué reconoce hoy el lector

- **Yape:** «Yape! NOMBRE te envió un pago por S/ 10. El cód. de seguridad es: 123» y «Confirmación de Pago: NOMBRE te yapeó S/ 10».
- **Plin** (formas probadas en el código, **no con avisos reales**): «Recibiste un Plin de S/ 45.00 de NOMBRE», «NOMBRE te plineó S/ 12.50», «Te plinearon S/ 8», «Recibiste S/ 30.00 de NOMBRE por Plin».
- **Ignora** lo enviado o pagado por el celular («Yapeaste…», «Enviaste un Plin…») y cualquier aviso sin monto.

El primer aviso real de Plin de cada banco sirve para afinar el lector: se necesita copiar su texto exacto.
