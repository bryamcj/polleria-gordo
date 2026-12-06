# Instalar una pollería nueva

Cada pollería tiene su **propia instalación**: enlace, base de datos, claves y hoja de Google. El código es el mismo y no se modifica.

## Qué necesitas

- Node.js y una cuenta gratuita de Cloudflare (`npx wrangler login` una vez).
- Una carpeta del negocio **fuera de este repositorio** con `negocio.json` (nombre, mesas, colores, carta) y el logo. Parte de `negocios/ejemplo`.

## Pasos

```powershell
.\nube\instalar.ps1 -Negocio D:\mis-negocios\mipolleria -Nombre polleria-mipolleria
```

El script crea la base de datos, arma la página, publica el Worker y genera las dos claves, que se muestran **una sola vez**: guárdalas en un gestor de contraseñas.

- **Clave para ver**: la usan las personas del local (usuario: cualquiera).
- **Clave de envío**: solo va en el celular de cobros.

Con `-SoloPreparar` genera los archivos sin tocar Cloudflare (sirve para revisar).

## Después

1. **Celular de cobros:** [CELULAR_ANDROID.md](CELULAR_ANDROID.md).
2. **Historial en Google Sheets (opcional):** pegar `hoja/Code.gs` en una hoja nueva, publicarla como aplicación web y guardar `HOJA_URL` y `HOJA_CLAVE` como secretos del Worker (`wrangler secret put`). Si no la usas, la app funciona igual y guarda solo la última semana.
3. **Probar:** `nube/probar-celular.ps1`.

## Para actualizar una instalación

Cuando el código cambie, vuelve a ejecutar `instalar.ps1` con el mismo `-Nombre` **no** sirve (intentaría crear otra base). Para actualizar, entra a la carpeta de la instalación, ejecuta `node <ruta-al-repo>/construir.js <negocio> public nube` y luego `npx wrangler deploy`. Las claves y los datos se conservan.

> Estado: el script se probó solo en modo `-SoloPreparar` (genera los archivos y compila). Los pasos que hablan con Cloudflare (crear base, publicar, guardar claves) todavía no se han ejecutado con él.
