// SPDX-License-Identifier: AGPL-3.0-or-later
// Servidor local de pruebas, sin usuarios. Datos en memoria.
// Uso: node app/server.js [carpeta-del-negocio] [--lan]
const http = require('http');
const os = require('os');
const path = require('path');
const crearMotor = require('./motor');
const { leerNegocio, pagina } = require('./pagina');

const PORT = Number(process.env.PORT) || 4545;
const LAN = process.argv.includes('--lan');
const dir = process.argv.slice(2).find(a => !a.startsWith('--')) || path.join(__dirname, '..', 'negocios', 'ejemplo');
const negocio = leerNegocio(dir);
const motor = crearMotor(negocio.carta);
const clientes = new Set();
const foto = () => JSON.stringify(motor.foto());
const emitir = () => { for (const r of clientes) r.write(`data: ${foto()}\n\n`); };
setInterval(emitir, 5000);

http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  if (req.method === 'GET' && url === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(pagina(negocio, 'servidor'));
  }
  if (req.method === 'GET' && url === '/eventos') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
    res.write(`data: ${foto()}\n\n`);
    clientes.add(res);
    return req.on('close', () => clientes.delete(res));
  }
  const accion = url.startsWith('/api/') && url.slice(5);
  if (req.method === 'POST' && Object.hasOwn(motor.acciones, accion) && req.headers['content-type']?.startsWith('application/json')) {
    let cuerpo = '';
    req.on('data', d => { cuerpo += d; if (cuerpo.length > 5000) req.destroy(); });
    return req.on('end', () => {
      try {
        motor.acciones[accion](JSON.parse(cuerpo || '{}'));
        emitir();
        res.writeHead(204).end();
      } catch (e) {
        res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' }).end(e.message);
      }
    });
  }
  res.writeHead(404).end();
}).listen(PORT, LAN ? '0.0.0.0' : '127.0.0.1', () => {
  console.log(`Computadora: http://localhost:${PORT}`);
  if (LAN) for (const i of Object.values(os.networkInterfaces()).flat()) {
    if (i.family === 'IPv4' && !i.internal) console.log(`Celular (mismo wifi): http://${i.address}:${PORT}`);
  }
});
