// SPDX-License-Identifier: AGPL-3.0-or-later
// Convierte el estado de la app en filas para la hoja maestra (ver hoja/Code.gs). Hora de Lima (UTC-5).
const lima = ms => new Date(ms - 5 * 3600000).toISOString();
const fecha = ms => lima(ms).slice(0, 10), hora = ms => lima(ms).slice(11, 19);

export function filasHoja(foto, desde = 0) {
  const ventas = [], anulados = [], pagos = [], gastos = [], cierres = [];
  for (const q of foto.pedidos) {
    if (q.hora < desde) continue;
    const mesa = q.mesa ? 'Mesa ' + q.mesa : 'Para llevar';
    const formas = [...new Set((foto.abonos || []).filter(a => a.partes.some(p => p.pedidoId === q.id)).map(a => a.forma))].join(' + ');
    for (const l of q.lineas) {
      if (q.anulado) anulados.push([q.id + '-' + l.id, fecha(q.hora), hora(q.hora), q.id, mesa, l.nombre, l.cant, l.cant * l.precio, 'Pedido anulado']);
      else ventas.push([q.id + '-' + l.id, fecha(q.hora), hora(q.hora), q.id, mesa, l.cat, l.nombre, l.cant, l.precio, l.cant * l.precio, q.pagado ? 'Pagado' : 'Pendiente', formas || (q.pagado ? q.forma : ''), q.nota || '']);
    }
  }
  for (const p of foto.pagos) {
    if (p.hora < desde) continue;
    const situacion = p.ignorado ? 'Ignorado' : p.ajeno ? 'Ajeno' : p.pedidoId ? 'Asociado' : 'Sin asignar';
    pagos.push([p.id, fecha(p.hora), hora(p.hora), p.nombre, p.monto, p.codigo || '', situacion, p.pedidoId || '']);
  }
  for (const g of foto.gastos || []) if (g.hora >= desde) gastos.push(['g' + g.id, fecha(g.hora), hora(g.hora), g.concepto, g.monto, g.pagado, g.nota || '']);
  for (const c of foto.cierres || []) cierres.push([c.id, c.fecha, c.inicial, c.yape, c.efectivo, c.gastosEfectivo, c.gastosYape, c.esperado, c.contado, c.diferencia, c.porCobrar, c.responsable || '']);
  return { Ventas: ventas, Anulados: anulados, Pagos: pagos, Gastos: gastos, Cierres: cierres };
}

// Envía las filas a la hoja. No falla la operación de la app si la hoja no responde.
export async function enviarAHoja(env, foto, desde) {
  if (!env.HOJA_URL || !(env.HOJA_CLAVE?.length >= 12)) return { omitido: true };
  const hojas = filasHoja(foto, desde);
  if (!Object.values(hojas).some(f => f.length)) return { ok: true, filas: 0 };
  try {
    const r = await fetch(env.HOJA_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ clave: env.HOJA_CLAVE, hojas }), redirect: 'follow' });
    const d = await r.json();
    return d.ok ? { ok: true } : { ok: false, error: d.error || 'La hoja rechazó el envío' };
  } catch (e) { return { ok: false, error: String(e.message || e) }; }
}
