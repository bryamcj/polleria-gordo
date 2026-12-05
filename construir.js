// SPDX-License-Identifier: AGPL-3.0-or-later
// Uso: node construir.js [carpeta-del-negocio] [carpeta-de-salida] [pruebas|familia|nube]
const fs = require('fs');
const path = require('path');
const { leerNegocio, pagina } = require('./app/pagina');
const [dir = path.join(__dirname, 'negocios', 'ejemplo'), salida = path.join(__dirname, 'dist'), modo = 'familia'] = process.argv.slice(2);
if (!['pruebas', 'familia', 'nube'].includes(modo)) throw new Error('Modo no válido: ' + modo);
fs.mkdirSync(salida, { recursive: true });
fs.writeFileSync(path.join(salida, 'index.html'), pagina(leerNegocio(dir), modo));
console.log('Creado: ' + path.join(salida, 'index.html'));
