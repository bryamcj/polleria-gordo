// SPDX-License-Identifier: AGPL-3.0-or-later
// Hoja maestra en Google Sheets. Pegar en Extensiones > Apps Script.
// 1) Ejecutar «preparar» una vez: crea las pestañas y una clave.
// 2) Implementar como aplicación web. La app envía filas; se actualizan por ID.
const HOJAS = {
  Cierres: ['ID', 'Fecha', 'Efectivo inicial', 'Ventas Yape', 'Ventas efectivo', 'Gastos efectivo', 'Gastos Yape', 'Efectivo esperado', 'Efectivo contado', 'Diferencia', 'Por cobrar', 'Responsable'],
  Ventas: ['ID', 'Fecha', 'Hora', 'Pedido', 'Mesa', 'Categoría', 'Plato', 'Cantidad', 'Precio', 'Subtotal', 'Estado', 'Forma de pago', 'Indicación'],
  Pagos: ['ID', 'Fecha', 'Hora', 'Nombre', 'Monto', 'Código', 'Situación', 'Pedido'],
  Gastos: ['ID', 'Fecha', 'Hora', 'Concepto', 'Monto', 'Pagado con', 'Nota'],
  Anulados: ['ID', 'Fecha', 'Hora', 'Pedido', 'Mesa', 'Plato', 'Cantidad', 'Importe', 'Motivo'],
  Perdidas: ['ID', 'Fecha', 'Hora', 'Tipo', 'Plato', 'Cantidad', 'Valor de venta', 'Motivo'],
};

function preparar() {
  const libro = SpreadsheetApp.getActiveSpreadsheet();
  for (const [nombre, columnas] of Object.entries(HOJAS)) {
    const h = libro.getSheetByName(nombre) || libro.insertSheet(nombre);
    h.getRange(1, 1, 1, columnas.length).setValues([columnas]).setFontWeight('bold').setBackground('#2C2826').setFontColor('#FFFFFF');
    h.setFrozenRows(1);
  }
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('CLAVE')) props.setProperty('CLAVE', (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''));
  Logger.log('Listo. La clave está en Configuración del proyecto > Propiedades de la secuencia de comandos > CLAVE');
}

// Un texto que empieza como fórmula se guarda como texto.
const seguro = v => typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? "'" + v : v === undefined || v === null ? '' : v;

function guardar(h, columnas, filas) {
  const ultima = h.getLastRow();
  const ids = ultima > 1 ? h.getRange(2, 1, ultima - 1, 1).getValues().map(f => String(f[0])) : [];
  const nuevas = [];
  for (const f of filas) {
    const fila = columnas.map((_, i) => seguro(f[i]));
    const n = ids.indexOf(String(f[0]));
    if (n >= 0) h.getRange(n + 2, 1, 1, columnas.length).setValues([fila]);
    else { const m = nuevas.findIndex(x => String(x[0]) === String(fila[0])); if (m >= 0) nuevas[m] = fila; else nuevas.push(fila); }
  }
  if (nuevas.length) h.getRange(ultima + 1, 1, nuevas.length, columnas.length).setValues(nuevas);
}

function doPost(e) {
  const responder = o => ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
  const candado = LockService.getScriptLock();
  try {
    const d = JSON.parse(e.postData.contents);
    const clave = PropertiesService.getScriptProperties().getProperty('CLAVE');
    if (!clave || d.clave !== clave) return responder({ ok: false, error: 'clave' });
    candado.waitLock(20000);
    const libro = SpreadsheetApp.getActiveSpreadsheet();
    for (const [nombre, columnas] of Object.entries(HOJAS)) if (d.hojas && d.hojas[nombre]) guardar(libro.getSheetByName(nombre), columnas, d.hojas[nombre]);
    SpreadsheetApp.flush();
    return responder({ ok: true });
  } catch (error) {
    return responder({ ok: false, error: String(error) });
  } finally {
    candado.releaseLock();
  }
}
