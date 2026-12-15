// SPDX-License-Identifier: AGPL-3.0-or-later
// Avisos push (Web Push, VAPID) para que el celular suene con la app cerrada.
// El pago viaja cifrado dentro del aviso (RFC 8291), así no hay que volver a preguntar al servidor y dos pagos seguidos no se confunden.
// Si el equipo no dejó sus claves de cifrado, el aviso va vacío y el service worker consulta /api/estado.
// Sin las claves VAPID_PRIV y VAPID_PUB no hace nada.
const b64u = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function firmar(env, audiencia, sujeto) {
  const clave = await crypto.subtle.importKey('jwk', JSON.parse(env.VAPID_PRIV), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const enc = o => b64u(new TextEncoder().encode(JSON.stringify(o)));
  const cuerpo = enc({ typ: 'JWT', alg: 'ES256' }) + '.' + enc({ aud: audiencia, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: sujeto });
  return cuerpo + '.' + b64u(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, clave, new TextEncoder().encode(cuerpo)));
}

const deB64u = s => Uint8Array.from(atob(String(s).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const unir = (...partes) => { const u = new Uint8Array(partes.reduce((n, p) => n + p.length, 0)); let i = 0; for (const p of partes) { u.set(p, i); i += p.length; } return u; };
const ascii = s => new TextEncoder().encode(s);
async function hkdf(sal, material, info, bytes) {
  const k = await crypto.subtle.importKey('raw', material, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: sal, info }, k, bytes * 8));
}
// Cifra el texto para un solo equipo (Web Push: aes128gcm, un único registro).
export async function cifrar(claves, texto) {
  const equipo = deB64u(claves.p256dh), secreto = deB64u(claves.auth), curva = { name: 'ECDH', namedCurve: 'P-256' };
  const efimera = await crypto.subtle.generateKey(curva, true, ['deriveBits']);
  const publica = new Uint8Array(await crypto.subtle.exportKey('raw', efimera.publicKey));
  const destino = await crypto.subtle.importKey('raw', equipo, curva, false, []);
  const comun = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: destino }, efimera.privateKey, 256));
  const ikm = await hkdf(secreto, comun, unir(ascii('WebPush: info\0'), equipo, publica), 32);
  const sal = crypto.getRandomValues(new Uint8Array(16));
  const cek = await crypto.subtle.importKey('raw', await hkdf(sal, ikm, ascii('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['encrypt']);
  const iv = await hkdf(sal, ikm, ascii('Content-Encoding: nonce\0'), 12);
  const cifrado = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, cek, unir(ascii(texto), new Uint8Array([2]))));
  return unir(sal, new Uint8Array([0, 0, 16, 0, publica.length]), publica, cifrado);
}

export const hayPush = env => Boolean(env.VAPID_PRIV && env.VAPID_PUB);
const tabla = db => db.prepare('CREATE TABLE IF NOT EXISTS suscripciones (endpoint TEXT PRIMARY KEY, datos TEXT NOT NULL)').run();

const clavesValidas = k => /^[A-Za-z0-9_-]{87}=?$/.test(k?.p256dh) && /^[A-Za-z0-9_-]{22}(==)?$/.test(k?.auth);

export async function guardarSuscripcion(db, s) {
  if (!s || typeof s.endpoint !== 'string' || !/^https:\/\//.test(s.endpoint) || s.endpoint.length > 1000) throw new Error('Suscripción no válida.');
  await tabla(db);
  const { results } = await db.prepare('SELECT COUNT(*) AS n FROM suscripciones WHERE endpoint <> ?1').bind(s.endpoint).all();
  if (results[0].n >= 30) throw new Error('Demasiados equipos con avisos.');
  await db.prepare('INSERT OR REPLACE INTO suscripciones (endpoint, datos) VALUES (?1, ?2)').bind(s.endpoint, JSON.stringify({ endpoint: s.endpoint, ...(clavesValidas(s.keys) && { keys: { p256dh: s.keys.p256dh, auth: s.keys.auth } }) })).run();
}
export async function quitarSuscripcion(db, endpoint) {
  await tabla(db);
  await db.prepare('DELETE FROM suscripciones WHERE endpoint = ?1').bind(String(endpoint)).run();
}

// Avisa a todos los equipos suscritos. Devuelve cuántos se enviaron.
export async function enviarPush(env, origen, pago) {
  if (!hayPush(env)) return 0;
  await tabla(env.DB);
  const { results } = await env.DB.prepare('SELECT datos FROM suscripciones').all();
  const texto = pago && JSON.stringify({ nombre: pago.nombre, monto: pago.monto, medio: pago.medio, hora: pago.hora });
  let enviados = 0;
  await Promise.all(results.map(async ({ datos }) => {
    try {
      const { endpoint, keys } = JSON.parse(datos);
      const jwt = await firmar(env, new URL(endpoint).origin, origen);
      const headers = { Authorization: `vapid t=${jwt}, k=${env.VAPID_PUB}`, TTL: '300', Urgency: 'high' };
      let body;
      if (keys && texto) try { body = await cifrar(keys, texto); Object.assign(headers, { 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream' }); } catch { /* claves dañadas: va vacío */ }
      const r = await fetch(endpoint, { method: 'POST', headers, body });
      if (r.status === 404 || r.status === 410) await env.DB.prepare('DELETE FROM suscripciones WHERE endpoint = ?1').bind(endpoint).run();
      else if (r.ok) enviados++;
    } catch { /* un equipo sin respuesta no frena a los demás */ }
  }));
  return enviados;
}

// Código del service worker: muestra el aviso aunque la página esté cerrada.
export const SW = `self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(clients.claim()));
self.addEventListener('fetch', () => {});
self.addEventListener('push', e => e.waitUntil((async () => {
  let titulo = 'Pago recibido', cuerpo = '';
  try {
    let p = null;
    try { p = e.data && e.data.json(); } catch (x) {}
    if (!(p && p.monto > 0)) {
      const r = await fetch('/api/estado', { cache: 'no-store' });
      if (r.ok) {
        const d = await r.json();
        const u = d.pagos.filter(x => !x.ajeno).sort((a, b) => b.hora - a.hora)[0];
        p = u && d.ahora - u.hora < 180000 ? u : null;
      }
    }
    if (p) {
        // El cuerpo es una frase completa, lista para que una app lectora (MacroDroid) la diga en voz alta.
        const medio = p.medio === 'plin' ? 'Plin' : 'Yape', soles = Math.floor(p.monto), cent = Math.round((p.monto - soles) * 100);
        const nombre = String(p.nombre).replace(/[^\\p{L}\\s]/gu, ' ').toLowerCase().split(/\\s+/).filter(Boolean).slice(0, 2).map(x => x.charAt(0).toUpperCase() + x.slice(1)).join(' ');
        const dinero = soles ? (soles === 1 ? 'un sol' : soles + ' soles') + (cent ? ' con ' + cent : '') : cent + ' céntimos';
        titulo = medio + ' S/ ' + Number(p.monto).toFixed(2);
        cuerpo = '¡' + medio + ' recibido! ' + (nombre || 'Un cliente') + ' pagó ' + dinero + '.';
    }
  } catch (x) {}
  await self.registration.showNotification(titulo, { body: cuerpo, vibrate: [250, 100, 250], requireInteraction: false });
})()));
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(l => l.length ? l[0].focus() : clients.openWindow('/')));
});
`;
