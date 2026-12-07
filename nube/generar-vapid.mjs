// SPDX-License-Identifier: AGPL-3.0-or-later
// Crea el par de claves para los avisos push de UNA instalación y lo guarda en un archivo (no lo muestra).
//   node nube/generar-vapid.mjs D:\ruta\privada\VAPID-real.json
import { writeFileSync } from 'node:fs';
const salida = process.argv[2];
if (!salida) { console.error('Indica dónde guardar el archivo.'); process.exit(1); }
const par = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign']);
const privada = await crypto.subtle.exportKey('jwk', par.privateKey);
const publica = Buffer.from(await crypto.subtle.exportKey('raw', par.publicKey)).toString('base64url');
writeFileSync(salida, JSON.stringify({ VAPID_PRIV: JSON.stringify(privada), VAPID_PUB: publica }));
console.log('Claves guardadas en ' + salida);
