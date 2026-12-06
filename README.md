# Pedidos y caja para pollerías

Demostración reutilizable: pedidos, pagos de ejemplo, cruce pago–pedido automático cuando hay un solo candidato (con opción de deshacer) y resumen.

**Estado:** en pruebas con un negocio real. Sin usuarios individuales: se protege con dos claves. Probado en navegador; **sin probar aún con un celular Android real**.

## Uso (Node.js, sin dependencias)

    node app/server.js                         # negocio de ejemplo, http://localhost:4545
    node app/server.js ruta/a/mi-negocio       # tu negocio
    node construir.js ruta/a/mi-negocio dist familia    # página estática de demostración

`--lan` abre el servidor a la red local: no tiene contraseña.

## Tu negocio

Copia `negocios/ejemplo` fuera del repositorio y edita `negocio.json` (nombre, logo, colores, teléfono, carta). `mesas` es el número de mesas (12 si falta). `precio: null` significa "sin precio". Completa `codigoFuente` con la dirección `https` de tu código: la AGPL pide ofrecerlo a quienes usan por red una versión modificada.

Nunca subas ventas, datos de clientes ni claves.

## Salón, cocina y hoja de cálculo

Incluye mesas, pedidos para llevar y vista de cocina. `hoja/Code.gs` recibe en Google Sheets las ventas, pagos, gastos y cierres que envía la nube.

## Flujo de trabajo

Cambios en una rama, revisión, y `main` como versión publicada.

## Licencia

Copyright (C) 2026 bryamcj. GNU Affero General Public License, versión 3 o posterior (`AGPL-3.0-or-later`). Texto completo: archivo [`LICENSE`](LICENSE) y <https://www.gnu.org/licenses/agpl-3.0.html>. Sin garantía. La licencia cubre el código; no los nombres, logos ni diseños de cada negocio.

## Más guías
- Celular de cobros (Android, Yape y Plin): [docs/CELULAR_ANDROID.md](docs/CELULAR_ANDROID.md)
- Instalar una pollería nueva: [docs/NUEVA_POLLERIA.md](docs/NUEVA_POLLERIA.md)
