// SPDX-License-Identifier: AGPL-3.0-or-later
const fs = require('fs');
const path = require('path');

function leerNegocio(dir) {
  const n = JSON.parse(fs.readFileSync(path.join(dir, 'negocio.json'), 'utf8'));
  const tipo = n.logo.endsWith('.svg') ? 'image/svg+xml' : 'image/png';
  const incrustar = a => 'data:' + (a.endsWith('.svg') ? 'image/svg+xml' : 'image/png') + ';base64,' + fs.readFileSync(path.join(dir, a)).toString('base64');
  n.icono = incrustar(n.icono || n.logo); // icono de la pestaña; si no hay, el mismo logo
  n.logo = incrustar(n.logo);
  // Mascota animada opcional para la bienvenida: SVG en línea con grupos .brazoI, .brazoD y .parpado.
  if (n.mascota) n.mascota = fs.readFileSync(path.join(dir, n.mascota), 'utf8');
  return n;
}

// modo: 'pruebas', 'familia' o 'servidor'
function pagina(negocio, modo) {
  const json = v => JSON.stringify(v).replace(/</g, '\\u003c');
  const motor = ['servidor', 'nube'].includes(modo) ? '' : fs.readFileSync(path.join(__dirname, 'motor.js'), 'utf8');
  const datos = `const MODO = ${json(modo)};\nconst NEGOCIO = ${json(negocio)};\n${motor}`;
  return fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8').replace('/*DATOS*/', () => datos);
}
module.exports = { leerNegocio, pagina };
