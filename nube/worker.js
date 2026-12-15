// SPDX-License-Identifier: AGPL-3.0-or-later
import { enviarAHoja } from './hoja.js';
import { SW, hayPush, enviarPush, guardarSuscripcion, quitarSuscripcion } from './push.js';
// Receptor en Cloudflare Workers + D1. Sin las dos claves configuradas no sirve nada.
const texto = (t, status = 200, extra = {}) => new Response(t, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', ...extra } });

async function igual(a, b) {
  const h = async v => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v)));
  const [x, y] = await Promise.all([h(a), h(b)]);
  return x.reduce((d, v, i) => d | (v ^ y[i]), 0) === 0;
}

function claveBasica(cabecera) {
  if (!cabecera.startsWith('Basic ')) return '';
  try { const t = atob(cabecera.slice(6)); return t.slice(t.indexOf(':') + 1); } catch { return ''; }
}

// Acceso por enlace secreto: «…/?k=CLAVE» guarda un permiso en el navegador y ya no vuelve a pedirla.
// El permiso es un resumen de la clave (no la clave) y viaja en una cookie que solo se envía a este sitio.
async function permiso(clave) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('acceso-ver:' + clave));
  return [...new Uint8Array(h)].map(v => v.toString(16).padStart(2, '0')).join('');
}
function leerCookie(cabecera, nombre) {
  for (const par of cabecera.split(';')) {
    const i = par.indexOf('=');
    if (i > 0 && par.slice(0, i).trim() === nombre) return par.slice(i + 1).trim();
  }
  return '';
}

const numero = s => Number(/,\d{3}/.test(s) ? s.replace(/,/g, '') : s.replace(',', '.'));
const MONTO = String.raw`S\/\.?\s*(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:[.,]\d{1,2})?)`;
const SALIDA = /\b(enviaste|yapeaste|pagaste|plineaste|transferiste|compraste|retiraste)\b/i;

// Solo pagos recibidos, por Yape o por Plin. Se guardan nombre, monto, medio y (Yape) el código de seguridad.
export function leerAviso(mensaje) {
  // BBVA manda el título «¡Recibiste un Plin! 💸» y luego «NOMBRE te plineó S/1 .»: se quita el título y los emojis para no confundirlo con el nombre.
  const t = String(mensaje || '').replace(/\p{Extended_Pictographic}|️/gu, ' ').replace(/\s+/g, ' ').trim()
    .replace(/^[¡!\s]*recibiste un plin\s*[!.:]+\s*/i, '');
  if (!t || SALIDA.test(t)) return null;
  const codigo = t.match(/c[oó]d(?:\.|igo)? de seguridad es:?\s*(\d{3,6})/i);
  const medio = /plin/i.test(t) && !/yape/i.test(t) ? 'plin' : 'yape';
  // Yape: «Yape! NOMBRE te envió un pago por S/ 10»
  const quien = t.match(/^(?:.*(?:Yape!|Confirmaci[oó]n de [Pp]ago:?))?\s*(.+?) te (?:envi[oó]|yape[oó])/i);
  const monto = t.match(new RegExp('te (?:envi[oó]|yape[oó]).*?' + MONTO, 'i'));
  const valido = n => n > 0 && n < 100000; // un monto imposible no es un pago: se responde 422 y el celular lo descarta
  if (quien && monto) return !valido(numero(monto[1])) ? null : { nombre: quien[1].trim(), monto: numero(monto[1]), medio, ...(codigo && { codigo: codigo[1] }) };
  // Plin (cada banco lo redacta distinto): «Recibiste un Plin de S/ 10 de NOMBRE», «NOMBRE te plineó S/ 10», «Te plinearon S/ 10»
  if (!/plin|recibiste|te (?:enviaron|transfirieron|abonaron)/i.test(t)) return null;
  const m = t.match(new RegExp(MONTO, 'i'));
  if (!m || !valido(numero(m[1]))) return null;
  const nom = t.match(/^(.+?) te (?:plineo|plineó|plinearon|transfiri[oó]|envi[oó])/i)
    || t.match(/\b(?:de|desde)\s+([A-ZÁÉÍÓÚÑ][^.,;:\d]{2,50}?)(?=\s+(?:por|a trav[eé]s|v[ií]a|el|con|S\/)|[.,;]|$)/);
  return { nombre: (nom ? nom[1] : 'Plin').trim(), monto: numero(m[1]), medio: 'plin' };
}
export default function crearReceptor({ carta, html, crearMotor }) {
  async function cargar(db) {
    await db.prepare('CREATE TABLE IF NOT EXISTS estado (id INTEGER PRIMARY KEY, version INTEGER NOT NULL, datos TEXT NOT NULL)').run();
    await db.prepare("INSERT OR IGNORE INTO estado VALUES (1, 0, 'null')").run();
    return db.prepare('SELECT version, datos FROM estado WHERE id = 1').first();
  }

  // Reintenta si otro equipo guardó entre la lectura y la escritura.
  async function aplicar(db, accion, cuerpo, env, ctx) {
    for (let i = 0; i < 5; i++) {
      const fila = await cargar(db);
      const motor = crearMotor(carta, JSON.parse(fila.datos));
      const hecho = motor.acciones[accion](cuerpo);
      const r = await db.prepare('UPDATE estado SET version = version + 1, datos = ?1 WHERE id = 1 AND version = ?2').bind(JSON.stringify(motor.guardar()), fila.version).run();
      if (r.meta.changes === 1) { if (ctx && env) ctx.waitUntil(enviarAHoja(env, motor.foto(), Date.now() - 36 * 3600000)); return { ...motor.foto(), repetido: hecho === false }; }
    }
    throw new Error('Hay muchos cambios a la vez. Intenta de nuevo.');
  }

  // Si el pago recién guardado no es de alguien ignorado, avisa a los celulares suscritos (suena con la app cerrada).
  function avisarPago(foto, env, ctx, origen) {
    const ultimo = foto && [...foto.pagos].sort((a, b) => b.hora - a.hora)[0];
    if (ultimo && !ultimo.ajeno && Date.now() - ultimo.hora < 20000 && ctx) ctx.waitUntil(enviarPush(env, origen, ultimo));
  }

  return {
    async fetch(req, env, ctx) {
      if (!(env.CLAVE_VER?.length >= 12 && env.CLAVE_ENVIO?.length >= 12)) return texto('Falta configurar las claves.', 503);
      const url = new URL(req.url);
      const auth = req.headers.get('Authorization') || '';
      const tipoCuerpo = req.headers.get('Content-Type') || '';
      const esJson = tipoCuerpo.startsWith('application/json');
      const esTexto = tipoCuerpo.startsWith('text/plain');
      const leerCuerpo = async () => {
        const t = await req.text();
        if (t.length > 5000) throw new Error('Mensaje demasiado largo');
        return JSON.parse(t || '{}');
      };
      try {
        if (url.pathname === '/api/notificacion' || url.pathname === '/api/latido') {
          if (!await igual(auth, 'Bearer ' + env.CLAVE_ENVIO)) return texto('Clave de envío incorrecta.', 401);
          if (url.pathname === '/api/latido') { await aplicar(env.DB, 'senal', { cada: Number(url.searchParams.get('cada')) }); return texto('Señal recibida'); } // el celular avisa que sigue vivo
          if (req.method !== 'POST' || !(esJson || esTexto)) return texto('Se espera POST con JSON o con texto.', 400);
          // Cualquier llamada con la clave correcta prueba que el celular está vivo (iPhone: ritmo habitual de 2 h, salvo ?cada=).
          await aplicar(env.DB, 'senal', { cada: Number(url.searchParams.get('cada')) || 120 });
          const crudo = esTexto ? (await req.text()).slice(0, 2000) : (await leerCuerpo()).texto;
          if (!String(crudo || '').trim()) return texto('Señal recibida (sin aviso de pago)'); // atajo tocado a mano: sirve de prueba
          const aviso = leerAviso(crudo);
          if (!aviso) return texto('Ignorado: no se reconoció como un yapeo o plin recibido.', 422);
          const ref = req.headers.get('X-Aviso') || '';
          const foto = await aplicar(env.DB, 'aviso', { ...aviso, ...(/^[0-9a-f]{16,64}$/.test(ref) && { ref }) }, env, ctx);
          if (!foto.repetido) avisarPago(foto, env, ctx, url.origin); // un reenvío no vuelve a sonar
          return texto(`Recibido: S/ ${aviso.monto.toFixed(2)}`);
        }
        if (req.method === 'GET' && url.pathname === '/sw.js') { // sin datos: Chrome lo pide para ofrecer «Instalar aplicación»
          return new Response(SW, { headers: { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store' } });
        }
        const esperado = await permiso(env.CLAVE_VER);
        const enlace = url.searchParams.get('k');
        if (req.method === 'GET' && enlace !== null) { // enlace secreto: guarda el permiso y limpia la dirección
          if (!await igual(enlace, env.CLAVE_VER)) return texto('Enlace incorrecto. Pide el enlace completo.', 401);
          url.searchParams.delete('k');
          return new Response(null, { status: 303, headers: { Location: url.pathname + url.search, 'Cache-Control': 'no-store', 'Set-Cookie': `acceso=${esperado}; Path=/; Max-Age=31536000; HttpOnly; Secure; SameSite=Lax` } });
        }
        const conCookie = await igual(leerCookie(req.headers.get('Cookie') || '', 'acceso'), esperado);
        if (!conCookie && !await igual(claveBasica(auth), env.CLAVE_VER)) return texto('Acceso restringido. Abre el enlace completo que te enviaron.', 401);
        if (req.method === 'GET' && url.pathname === '/') return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex', 'X-Frame-Options': 'DENY' } });
        if (req.method === 'GET' && url.pathname === '/api/estado') {
          const motor = crearMotor(carta, JSON.parse((await cargar(env.DB)).datos));
          return Response.json(motor.foto(), { headers: { 'Cache-Control': 'no-store' } });
        }
        if (req.method === 'POST' && url.pathname === '/api/hoja') { // envía todo el historial guardado
          const motor = crearMotor(carta, JSON.parse((await cargar(env.DB)).datos));
          const res = await enviarAHoja(env, motor.foto(), 0);
          return Response.json(res, { status: res.ok ? 200 : res.omitido ? 503 : 502, headers: { 'Cache-Control': 'no-store' } });
        }
        if (url.pathname === '/api/push/clave' && req.method === 'GET') return hayPush(env) ? texto(env.VAPID_PUB) : texto('Los avisos con la app cerrada no están configurados.', 503);
        if (req.method === 'POST' && (url.pathname === '/api/push/suscribir' || url.pathname === '/api/push/baja') && esJson && (!req.headers.get('Origin') || req.headers.get('Origin') === url.origin)) {
          const cuerpo = await leerCuerpo();
          if (url.pathname === '/api/push/suscribir') await guardarSuscripcion(env.DB, cuerpo); else await quitarSuscripcion(env.DB, cuerpo.endpoint);
          return new Response(null, { status: 204 });
        }
        const accion = url.pathname.startsWith('/api/') && url.pathname.slice(5);
        const origen = req.headers.get('Origin');
        if (req.method === 'POST' && ['senal', 'pago', 'pedido', 'asociar', 'ajeno', 'deshacer', 'cobrar', 'efectivo', 'cocina', 'anular', 'dividir', 'esperar', 'ignorarRemitente', 'dejarDeIgnorar', 'tarjeta', 'gasto', 'quitarGasto', 'cierre', 'cambiar'].includes(accion) && esJson && (!origen || origen === url.origin)) {
          const foto = await aplicar(env.DB, accion, await leerCuerpo(), env, ctx);
          if (accion === 'pago') avisarPago(foto, env, ctx, url.origin); // pago de ejemplo: sirve para probar los avisos
          return new Response(null, { status: 204 });
        }
        return texto('No encontrado.', 404);
      } catch (e) {
        return texto(e.message, 400);
      }
    },
  };
}
