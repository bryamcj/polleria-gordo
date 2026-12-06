// SPDX-License-Identifier: AGPL-3.0-or-later
import { enviarAHoja } from './hoja.js';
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

// Solo yapeos recibidos. Del mensaje se guardan nombre, monto y código de seguridad; el resto se descarta.
export function leerAviso(mensaje) {
  const t = String(mensaje || '').replace(/\s+/g, ' ').trim();
  const quien = t.match(/^(?:.*(?:Yape!|Confirmaci[oó]n de [Pp]ago:?))?\s*(.+?) te (?:envi[oó]|yape[oó])/i);
  const monto = t.match(/te (?:envi[oó]|yape[oó]).*?S\/\.?\s*(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:[.,]\d{1,2})?)/i);
  if (!quien || !monto) return null;
  const n = /,\d{3}/.test(monto[1]) ? monto[1].replace(/,/g, '') : monto[1].replace(',', '.');
  const codigo = t.match(/c[oó]d(?:\.|igo)? de seguridad es:?\s*(\d{3,6})/i);
  return { nombre: quien[1].trim(), monto: Number(n), ...(codigo && { codigo: codigo[1] }) };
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
      motor.acciones[accion](cuerpo);
      const r = await db.prepare('UPDATE estado SET version = version + 1, datos = ?1 WHERE id = 1 AND version = ?2').bind(JSON.stringify(motor.guardar()), fila.version).run();
      if (r.meta.changes === 1) { if (ctx && env) ctx.waitUntil(enviarAHoja(env, motor.foto(), Date.now() - 36 * 3600000)); return; }
    }
    throw new Error('Hay muchos cambios a la vez. Intenta de nuevo.');
  }

  return {
    async fetch(req, env, ctx) {
      if (!(env.CLAVE_VER?.length >= 12 && env.CLAVE_ENVIO?.length >= 12)) return texto('Falta configurar las claves.', 503);
      const url = new URL(req.url);
      const auth = req.headers.get('Authorization') || '';
      const esJson = req.headers.get('Content-Type')?.startsWith('application/json');
      const leerCuerpo = async () => {
        const t = await req.text();
        if (t.length > 5000) throw new Error('Mensaje demasiado largo');
        return JSON.parse(t || '{}');
      };
      try {
        if (url.pathname === '/api/notificacion') {
          if (!await igual(auth, 'Bearer ' + env.CLAVE_ENVIO)) return texto('Clave de envío incorrecta.', 401);
          if (req.method !== 'POST' || !esJson) return texto('Se espera POST con JSON.', 400);
          const aviso = leerAviso((await leerCuerpo()).texto);
          if (!aviso) return texto('Ignorado: no se reconoció como un yapeo recibido.', 422);
          await aplicar(env.DB, 'aviso', aviso, env, ctx);
          return texto(`Recibido: S/ ${aviso.monto.toFixed(2)}`);
        }
        if (!await igual(claveBasica(auth), env.CLAVE_VER)) return texto('Acceso restringido.', 401, { 'WWW-Authenticate': 'Basic realm="Pedidos y caja", charset="UTF-8"' });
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
        const accion = url.pathname.startsWith('/api/') && url.pathname.slice(5);
        const origen = req.headers.get('Origin');
        if (req.method === 'POST' && ['senal', 'pago', 'pedido', 'asociar', 'ajeno', 'deshacer', 'cobrar', 'efectivo', 'cocina', 'anular', 'dividir', 'esperar', 'ignorarRemitente', 'dejarDeIgnorar', 'tarjeta', 'gasto', 'quitarGasto', 'cierre', 'cambiar'].includes(accion) && esJson && (!origen || origen === url.origin)) {
          await aplicar(env.DB, accion, await leerCuerpo(), env, ctx);
          return new Response(null, { status: 204 });
        }
        return texto('No encontrado.', 404);
      } catch (e) {
        return texto(e.message, 400);
      }
    },
  };
}
