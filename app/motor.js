// SPDX-License-Identifier: AGPL-3.0-or-later
function crearMotor(CARTA, previo) {
const estado = { pagos: [], pedidos: [], ultimaSenal: 0, ...previo?.estado };
let sig = previo?.sig || 1;
function falla(msg) { throw new Error(msg); }

// Asociación automática: solo cuando hay una única cuenta con el mismo monto.
const ESPERA_PAGO = 30 * 60000; // desde el último pedido o desde que pidieron la cuenta
const PAGO_ADELANTADO = 5 * 60000; // o hasta 5 min antes de anotarlo
const MAX_MESAS = 99;
const redondo = n => Math.round(n * 100) / 100;
// Una mesa junta sus pedidos sin pagar en una cuenta; cada pedido para llevar es su propia cuenta.
const claveCuenta = q => q.mesa ? 'm' + q.mesa : 'p' + q.id;
function cuentas() {
  const c = new Map();
  for (const q of estado.pedidos) {
    if (q.pagado || q.anulado) continue;
    const k = claveCuenta(q), x = c.get(k) || { clave: k, pedidos: [], total: 0, desde: 0 };
    x.pedidos.push(q); x.total = redondo(x.total + q.total); x.desde = Math.max(x.desde, q.hora, q.cuentaPedida || 0);
    c.set(k, x);
  }
  return [...c.values()];
}
const candidatas = (monto, ahora) => cuentas().filter(c => c.total === monto && ahora - c.desde <= ESPERA_PAGO);
function unir(pago, pedidos, auto) {
  pago.pedidoId = pedidos[0].id; pago.auto = auto;
  for (const q of pedidos) { q.pagado = true; q.pagoId = pago.id; }
}
const buscarCuenta = clave => cuentas().find(c => c.clave === clave) || falla('Esa cuenta ya no está pendiente');
const buscarPedido = id => estado.pedidos.find(q => q.id === id && !q.anulado) || falla('Pedido no encontrado');

const acciones = {
  senal() { estado.ultimaSenal = Date.now(); },
  pago({ nombre, monto, codigo }) {
    const m = redondo(Number(monto));
    if (!(m > 0 && m < 100000)) falla('Monto no válido');
    const pago = { id: sig++, nombre: String(nombre || 'Sin nombre').slice(0, 60), monto: m, hora: Date.now(), pedidoId: null };
    if (/^\d{3,6}$/.test(codigo)) pago.codigo = String(codigo);
    estado.pagos.push(pago);
    estado.ultimaSenal = Date.now();
    const c = candidatas(m, pago.hora);
    if (c.length === 1) unir(pago, c[0].pedidos, true);
  },
  pedido({ items, forma, mesa, nota }) {
    const lineas = CARTA.map(p => ({ ...p, cant: Math.floor(Number(items?.[p.id]) || 0) })).filter(l => l.precio !== null && l.cant > 0 && l.cant < 100);
    if (!lineas.length) falla('El pedido está vacío');
    const n = Number(mesa) || 0;
    if (!Number.isInteger(n) || n < 0 || n > MAX_MESAS) falla('Mesa no válida');
    const total = redondo(lineas.reduce((s, l) => s + l.cant * l.precio, 0));
    const f = forma === 'efectivo' ? 'efectivo' : 'yape';
    const nuevo = { id: sig++, mesa: n || null, nota: String(nota || '').trim().slice(0, 120), lineas, total, forma: f, pagado: f === 'efectivo', cocina: 'pendiente', hora: Date.now() };
    estado.pedidos.push(nuevo);
    if (nuevo.pagado) return;
    const cuenta = buscarCuenta(claveCuenta(nuevo));
    if (candidatas(cuenta.total, nuevo.hora).length !== 1) return;
    const libres = estado.pagos.filter(p => !p.pedidoId && !p.ajeno && !p.suelto && p.monto === cuenta.total && nuevo.hora - p.hora <= PAGO_ADELANTADO);
    if (libres.length === 1) unir(libres[0], cuenta.pedidos, true);
  },
  // La mesa pide la cuenta: vuelve a esperar el Yape durante 30 min.
  cobrar({ cuenta }) {
    const c = buscarCuenta(cuenta), ahora = Date.now();
    for (const q of c.pedidos) q.cuentaPedida = ahora;
  },
  efectivo({ cuenta }) {
    for (const q of buscarCuenta(cuenta).pedidos) { q.forma = 'efectivo'; q.pagado = true; }
  },
  cocina({ pedidoId, paso }) {
    if (!['pendiente', 'listo', 'entregado'].includes(paso)) falla('Paso no válido');
    buscarPedido(pedidoId).cocina = paso;
  },
  anular({ pedidoId }) {
    const q = buscarPedido(pedidoId);
    if (q.pagado) falla('Primero deshaz el pago');
    q.anulado = true;
  },
  aviso({ nombre, monto, codigo }) {
    // Un mismo aviso repetido en menos de 30 s no se duplica.
    if (estado.pagos.some(p => p.nombre === String(nombre).slice(0, 60) && p.monto === monto && p.codigo === codigo && Date.now() - p.hora < 30000)) return;
    acciones.pago({ nombre, monto, codigo });
  },
  ajeno({ pagoId }) {
    const pago = estado.pagos.find(p => p.id === pagoId);
    if (!pago || pago.pedidoId) falla('No se puede cambiar');
    pago.ajeno = !pago.ajeno;
  },
  asociar({ pagoId, cuenta }) {
    const pago = estado.pagos.find(p => p.id === pagoId);
    if (!pago || pago.pedidoId || pago.ajeno) falla('No se puede asociar');
    const c = buscarCuenta(cuenta);
    if (pago.monto !== c.total) falla('El monto no coincide con la cuenta');
    unir(pago, c.pedidos, false);
  },
  deshacer({ pagoId }) {
    const pago = estado.pagos.find(p => p.id === pagoId);
    if (!pago?.pedidoId) falla('No se puede deshacer');
    for (const q of estado.pedidos) if (q.pagoId === pago.id || q.id === pago.pedidoId) { q.pagado = false; delete q.pagoId; }
    pago.pedidoId = null;
    delete pago.auto;
    pago.suelto = true; // lo soltó una persona: no volver a asociarlo solo
  },
};
return { acciones, guardar: () => ({ estado, sig }), foto: () => ({ ...estado, carta: CARTA, ahora: Date.now() }) };
}
if (typeof module !== 'undefined') module.exports = crearMotor;
