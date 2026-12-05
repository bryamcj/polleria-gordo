// SPDX-License-Identifier: AGPL-3.0-or-later
function crearMotor(CARTA) {
const estado = { pagos: [], pedidos: [], ultimaSenal: 0 };
let sig = 1;
function falla(msg) { throw new Error(msg); }

const acciones = {
  senal() { estado.ultimaSenal = Date.now(); },
  pago({ nombre, monto }) {
    const m = Math.round(Number(monto) * 100) / 100;
    if (!(m > 0 && m < 100000)) falla('Monto no válido');
    estado.pagos.push({ id: sig++, nombre: String(nombre || 'Sin nombre').slice(0, 60), monto: m, hora: Date.now(), pedidoId: null });
    estado.ultimaSenal = Date.now();
  },
  pedido({ items, forma }) {
    const lineas = CARTA.map(p => ({ ...p, cant: Math.floor(Number(items?.[p.id]) || 0) })).filter(l => l.precio !== null && l.cant > 0 && l.cant < 100);
    if (!lineas.length) falla('El pedido está vacío');
    const total = lineas.reduce((s, l) => s + l.cant * l.precio, 0);
    const f = forma === 'efectivo' ? 'efectivo' : 'yape';
    estado.pedidos.push({ id: sig++, lineas, total, forma: f, pagado: f === 'efectivo', hora: Date.now() });
  },
  asociar({ pagoId, pedidoId }) {
    const pago = estado.pagos.find(p => p.id === pagoId);
    const pedido = estado.pedidos.find(p => p.id === pedidoId);
    if (!pago || !pedido || pago.pedidoId || pedido.pagado) falla('No se puede asociar');
    if (pago.monto !== pedido.total) falla('El monto no coincide con el pedido');
    pago.pedidoId = pedido.id;
    pedido.pagado = true;
  },
};
return { acciones, foto: () => ({ ...estado, carta: CARTA, ahora: Date.now() }) };
}
if (typeof module !== 'undefined') module.exports = crearMotor;
