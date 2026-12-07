// SPDX-License-Identifier: AGPL-3.0-or-later
// Avisos push (Web Push, VAPID) para que el celular suene con la app cerrada.
// El mensaje va sin contenido: al llegar, el service worker consulta /api/estado y arma el texto.
// Sin las claves VAPID_PRIV y VAPID_PUB no hace nada.
const b64u = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function firmar(env, audiencia, sujeto) {
  const clave = await crypto.subtle.importKey('jwk', JSON.parse(env.VAPID_PRIV), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const enc = o => b64u(new TextEncoder().encode(JSON.stringify(o)));
  const cuerpo = enc({ typ: 'JWT', alg: 'ES256' }) + '.' + enc({ aud: audiencia, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: sujeto });
  return cuerpo + '.' + b64u(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, clave, new TextEncoder().encode(cuerpo)));
}

export const hayPush = env => Boolean(env.VAPID_PRIV && env.VAPID_PUB);
const tabla = db => db.prepare('CREATE TABLE IF NOT EXISTS suscripciones (endpoint TEXT PRIMARY KEY, datos TEXT NOT NULL)').run();

export async function guardarSuscripcion(db, s) {
  if (!s || typeof s.endpoint !== 'string' || !/^https:\/\//.test(s.endpoint) || s.endpoint.length > 1000) throw new Error('Suscripción no válida.');
  await tabla(db);
  const { results } = await db.prepare('SELECT COUNT(*) AS n FROM suscripciones').all();
  if (results[0].n >= 30) throw new Error('Demasiados equipos con avisos.');
  await db.prepare('INSERT OR REPLACE INTO suscripciones (endpoint, datos) VALUES (?1, ?2)').bind(s.endpoint, JSON.stringify({ endpoint: s.endpoint })).run();
}
export async function quitarSuscripcion(db, endpoint) {
  await tabla(db);
  await db.prepare('DELETE FROM suscripciones WHERE endpoint = ?1').bind(String(endpoint)).run();
}

// Avisa a todos los equipos suscritos. Devuelve cuántos se enviaron.
export async function enviarPush(env, origen) {
  if (!hayPush(env)) return 0;
  await tabla(env.DB);
  const { results } = await env.DB.prepare('SELECT endpoint FROM suscripciones').all();
  let enviados = 0;
  await Promise.all(results.map(async ({ endpoint }) => {
    try {
      const jwt = await firmar(env, new URL(endpoint).origin, origen);
      const r = await fetch(endpoint, { method: 'POST', headers: { Authorization: `vapid t=${jwt}, k=${env.VAPID_PUB}`, TTL: '300', Urgency: 'high' } });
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
    const r = await fetch('/api/estado', { cache: 'no-store' });
    if (r.ok) {
      const d = await r.json();
      const p = d.pagos.filter(x => !x.ajeno).sort((a, b) => b.hora - a.hora)[0];
      if (p && d.ahora - p.hora < 180000) {
        // El cuerpo es una frase completa, lista para que una app lectora (MacroDroid) la diga en voz alta.
        const medio = p.medio === 'plin' ? 'Plin' : 'Yape', soles = Math.floor(p.monto), cent = Math.round((p.monto - soles) * 100);
        const nombre = String(p.nombre).replace(/[^\\p{L}\\s]/gu, ' ').toLowerCase().split(/\\s+/).filter(Boolean).slice(0, 2).map(x => x.charAt(0).toUpperCase() + x.slice(1)).join(' ');
        const dinero = soles ? (soles === 1 ? 'un sol' : soles + ' soles') + (cent ? ' con ' + cent : '') : cent + ' céntimos';
        titulo = medio + ' S/ ' + Number(p.monto).toFixed(2);
        cuerpo = '¡' + medio + ' recibido! ' + (nombre || 'Un cliente') + ' pagó ' + dinero + '.';
      }
    }
  } catch (e) {}
  await self.registration.showNotification(titulo, { body: cuerpo, vibrate: [250, 100, 250], requireInteraction: false });
})()));
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(l => l.length ? l[0].focus() : clients.openWindow('/')));
});
`;
