// SPDX-License-Identifier: AGPL-3.0-or-later
function crearMotor(CARTA, previo) {
const estado = { pagos: [], pedidos: [], ultimaSenal: 0, ...previo?.estado };
let sig = previo?.sig || 1;
estado.abonos ||= []; // cada cobro, en Yape o efectivo, y a qué pedidos se aplicó
estado.ignorados ||= []; // remitentes que no son de la pollería (por nombre)
estado.divisiones ||= {}; // por cuenta: partes iguales o montos que se están esperando
estado.gastos ||= []; // compras y pagos del día
estado.cierres ||= []; // un cierre por fecha
function falla(msg) { throw new Error(msg); }

// Asociación automática: solo cuando hay una única cuenta con el mismo monto.
const ESPERA_PAGO = 30 * 60000; // desde el último pedido o desde que pidieron la cuenta
const PAGO_ADELANTADO = 5 * 60000; // o hasta 5 min antes de anotarlo
const MAX_MESAS = 99;
const redondo = n => Math.round(n * 100) / 100;
const diaDe = ms => new Date(ms - 5 * 3600000).toISOString().slice(0, 10); // fecha de Lima (UTC-5)
// Cifras de una fecha: lo cobrado por forma y lo gastado.
function resumenDia(fecha) {
  const cobrado = f => redondo(estado.abonos.filter(a => a.forma === f && diaDe(a.hora) === fecha).reduce((s, a) => s + a.monto, 0));
  const gastado = f => redondo(estado.gastos.filter(g => g.pagado === f && diaDe(g.hora) === fecha).reduce((s, g) => s + g.monto, 0));
  return { fecha, yape: cobrado('yape'), efectivo: cobrado('efectivo'), tarjeta: cobrado('tarjeta'), gastosEfectivo: gastado('efectivo'), gastosYape: gastado('yape') };
}
// Una mesa junta sus pedidos sin pagar en una cuenta; cada pedido para llevar es su propia cuenta.
const claveCuenta = q => q.mesa ? 'm' + q.mesa : 'p' + q.id;
const cubierto = q => redondo(estado.abonos.reduce((s, a) => s + a.partes.reduce((x, p) => x + (p.pedidoId === q.id ? p.monto : 0), 0), 0));
const saldo = q => q.pagado ? 0 : redondo(q.total - cubierto(q));
function cuentas() {
  const c = new Map();
  for (const q of estado.pedidos) {
    if (q.pagado || q.anulado) continue;
    const k = claveCuenta(q), x = c.get(k) || { clave: k, mesa: q.mesa || null, pedidos: [], total: 0, bruto: 0, desde: 0 };
    x.pedidos.push(q); x.total = redondo(x.total + saldo(q)); x.bruto = redondo(x.bruto + q.total); x.desde = Math.max(x.desde, q.hora, q.cuentaPedida || 0);
    c.set(k, x);
  }
  for (const x of c.values()) {
    const ids = new Set(x.pedidos.map(q => q.id)), d = estado.divisiones[x.clave] || {};
    x.abonos = estado.abonos.filter(a => a.partes.some(p => ids.has(p.pedidoId)));
    x.n = d.n || 0; x.cuota = d.cuota || 0; x.esperados = d.esperados || [];
  }
  return [...c.values()];
}
// Montos que la cuenta puede recibir sin preguntar: lo que falta, una parte igual o un monto anunciado.
const esperaMonto = (c, m) => m === c.total || (m < c.total && (m === c.cuota || c.esperados.includes(m)));
const candidatas = (monto, ahora) => cuentas().filter(c => ahora - c.desde <= ESPERA_PAGO && esperaMonto(c, monto));
// Aplica un cobro a los pedidos de la cuenta, del más antiguo al más nuevo.
function abonar(c, monto, forma, pago, auto) {
  if (!(monto > 0) || monto > c.total) falla('El monto supera lo que falta (S/ ' + c.total.toFixed(2) + ')');
  const abono = { id: sig++, forma, monto, hora: Date.now(), partes: [] };
  let resto = monto;
  for (const q of c.pedidos) {
    const m = redondo(Math.min(resto, saldo(q)));
    if (m <= 0) continue;
    abono.partes.push({ pedidoId: q.id, monto: m }); resto = redondo(resto - m);
    if (redondo(saldo(q) - m) <= 0) { q.pagado = true; if (pago) q.pagoId = pago.id; }
    estado.abonos.includes(abono) || estado.abonos.push(abono);
  }
  if (pago) { abono.pagoId = pago.id; pago.pedidoId = abono.partes[0].pedidoId; pago.auto = auto; }
  const d = estado.divisiones[c.clave];
  if (d) { const i = d.esperados?.indexOf(monto); if (i >= 0) d.esperados.splice(i, 1); }
  if (redondo(c.total - monto) <= 0) delete estado.divisiones[c.clave];
}
const cobroDirecto = (cuenta, monto, forma) => { const c = buscarCuenta(cuenta); abonar(c, monto === undefined ? c.total : redondo(Number(monto)), forma); };
const buscarCuenta = clave => cuentas().find(c => c.clave === clave) || falla('Esa cuenta ya no está pendiente');
// Un pedido se puede cambiar mientras cocina no lo haya preparado.
const enCola = q => (q.cocina || 'pendiente') === 'pendiente';
const buscarPedido = id => estado.pedidos.find(q => q.id === id && !q.anulado) || falla('Pedido no encontrado');

const acciones = {
  // El celular avisa que sigue vivo. cada = cada cuántos minutos suele avisar (Android: 1; iPhone: más, porque iOS no repite seguido).
  senal({ cada } = {}) { estado.ultimaSenal = estado.ultimoLatido = Date.now(); const c = Math.round(Number(cada)); estado.latidoCada = c >= 1 && c <= 720 ? c : 1; },
  pago({ nombre, monto, codigo, medio, ref }) {
    const m = redondo(Number(monto));
    if (!(m > 0 && m < 100000)) falla('Monto no válido');
    const pago = { id: sig++, nombre: String(nombre || 'Sin nombre').slice(0, 60), monto: m, hora: Date.now(), pedidoId: null };
    if (/^\d{3,6}$/.test(codigo)) pago.codigo = String(codigo);
    if (medio === 'plin') pago.medio = 'plin';
    if (ref) pago.ref = ref;
    estado.pagos.push(pago);
    estado.ultimaSenal = Date.now();
    if (estado.ignorados.includes(pago.nombre.toLowerCase())) { pago.ajeno = true; pago.ignorado = true; return; }
    const c = candidatas(m, pago.hora);
    if (c.length === 1) abonar(c[0], m, 'yape', pago, true);
  },
  // pagar: 'efectivo', 'tarjeta' (cobrado ya), 'yape' (espera el pago) o nada (se paga después). «forma» es el nombre antiguo.
  pedido({ items, forma, mesa, nota, pagar }) {
    const lineas = CARTA.map(p => ({ ...p, cant: Math.floor(Number(items?.[p.id]) || 0) })).filter(l => l.precio !== null && l.cant > 0 && l.cant < 100);
    if (!lineas.length) falla('El pedido está vacío');
    const n = Number(mesa) || 0;
    if (!Number.isInteger(n) || n < 0 || n > MAX_MESAS) falla('Mesa no válida');
    const total = redondo(lineas.reduce((s, l) => s + l.cant * l.precio, 0));
    const como = ['efectivo', 'tarjeta', 'yape'].includes(pagar) ? pagar : forma === 'efectivo' ? 'efectivo' : null;
    const nuevo = { id: sig++, mesa: n || null, nota: String(nota || '').trim().slice(0, 120), lineas, total, forma: como === 'efectivo' || como === 'tarjeta' ? como : 'pendiente', pagado: false, cocina: 'pendiente', hora: Date.now() };
    estado.pedidos.push(nuevo);
    if (como === 'efectivo' || como === 'tarjeta') {
      estado.abonos.push({ id: sig++, forma: como, monto: total, hora: nuevo.hora, partes: [{ pedidoId: nuevo.id, monto: total }] });
      nuevo.pagado = true;
      return;
    }
    const k = claveCuenta(nuevo), d = estado.divisiones[k];
    if (d) { delete d.n; delete d.cuota; } // cambió el total: hay que volver a dividir
    if (como === 'yape') nuevo.cuentaPedida = nuevo.hora;
    const cuenta = buscarCuenta(k);
    if (candidatas(cuenta.total, nuevo.hora).length !== 1) return;
    const libres = estado.pagos.filter(p => !p.pedidoId && !p.ajeno && !p.suelto && p.monto === cuenta.total && nuevo.hora - p.hora <= PAGO_ADELANTADO);
    if (libres.length === 1) abonar(cuenta, cuenta.total, 'yape', libres[0], true);
  },
  // La mesa pide la cuenta: vuelve a esperar el Yape durante 30 min.
  cobrar({ cuenta }) {
    const c = buscarCuenta(cuenta), ahora = Date.now();
    for (const q of c.pedidos) q.cuentaPedida = ahora;
  },
  efectivo({ cuenta, monto }) { cobroDirecto(cuenta, monto, 'efectivo'); },
  tarjeta({ cuenta, monto }) { cobroDirecto(cuenta, monto, 'tarjeta'); }, // el POS aprobó el pago; aquí solo se anota
  dividir({ cuenta, partes }) {
    const c = buscarCuenta(cuenta), n = Number(partes);
    if (n === 0) { delete estado.divisiones[c.clave]; return; }
    if (!Number.isInteger(n) || n < 2 || n > 20) falla('Número de partes no válido');
    estado.divisiones[c.clave] = { n, cuota: Math.ceil(Math.round(c.total * 100) / n) / 100, esperados: [] };
    acciones.cobrar({ cuenta });
  },
  // Una persona paga lo suyo por Yape: se anota el monto que debe llegar.
  esperar({ cuenta, monto }) {
    const c = buscarCuenta(cuenta), m = redondo(Number(monto));
    if (!(m > 0) || m > c.total) falla('Monto no válido');
    const d = estado.divisiones[c.clave] ||= {};
    (d.esperados ||= []).push(m);
    acciones.cobrar({ cuenta });
  },
  cocina({ pedidoId, paso }) {
    if (!['pendiente', 'listo', 'entregado'].includes(paso)) falla('Paso no válido');
    const q = buscarPedido(pedidoId);
    q.cocina = paso;
    if (paso === 'entregado') q.horaEntrega = Date.now(); else delete q.horaEntrega; // para el historial de entregados
  },
  // Sube o baja la cantidad de un plato en la cuenta, como un carrito. Al llegar a 0 el plato sale; si no queda nada, el pedido se anula.
  cambiar({ cuenta, platoId, delta }) {
    const c = buscarCuenta(cuenta), d = Math.trunc(Number(delta));
    if (!d || Math.abs(d) > 99) falla('Cantidad no válida');
    const reiniciarDivision = () => { const v = estado.divisiones[c.clave]; if (v) { delete v.n; delete v.cuota; } };
    if (d > 0) {
      const plato = CARTA.find(p => p.id === platoId);
      if (!plato || plato.precio === null) falla('Plato no válido');
      if (c.mesa) { acciones.pedido({ items: { [platoId]: d }, mesa: c.mesa }); return; } // cocina recibe solo lo que se agrega
      const q = c.pedidos.at(-1), l = q.lineas.find(x => x.id === platoId);
      if (!enCola(q)) falla('Ese pedido ya se cocinó: haz otro pedido para llevar');
      if (l) { if (l.cant + d > 99) falla('Cantidad no válida'); l.cant += d; } else q.lineas.push({ ...plato, cant: d });
      q.total = redondo(q.lineas.reduce((s, x) => s + x.cant * x.precio, 0));
      reiniciarDivision();
      return;
    }
    let falta = -d;
    for (const q of [...c.pedidos].reverse()) {
      if (!enCola(q)) continue; // lo ya cocinado no se toca
      const l = q.lineas.find(x => x.id === platoId);
      if (!l) continue;
      const quita = Math.min(falta, l.cant), total = redondo(q.total - quita * l.precio);
      if (total < cubierto(q)) falla('Ese pedido ya tiene pagos: primero deshaz el pago');
      l.cant -= quita; falta -= quita; q.total = total;
      q.lineas = q.lineas.filter(x => x.cant > 0);
      if (!q.lineas.length) q.anulado = true;
      if (!falta) break;
    }
    if (falta) falla('Ese plato ya se cocinó o no está en la cuenta');
    reiniciarDivision();
  },
  anular({ pedidoId }) {
    const q = buscarPedido(pedidoId);
    if (q.pagado || cubierto(q) > 0) falla('Primero deshaz el pago');
    q.anulado = true;
  },
  gasto({ concepto, monto, pagado, nota }) {
    const m = redondo(Number(monto)), c = String(concepto || '').trim().slice(0, 60);
    if (!c) falla('Escribe en qué se gastó');
    if (!(m > 0 && m < 100000)) falla('Monto no válido');
    if (!['efectivo', 'yape'].includes(pagado)) falla('Indica con qué se pagó');
    estado.gastos.push({ id: sig++, hora: Date.now(), concepto: c, monto: m, pagado, nota: String(nota || '').trim().slice(0, 120) });
  },
  quitarGasto({ gastoId }) {
    if (!estado.gastos.some(g => g.id === gastoId)) falla('Gasto no encontrado');
    estado.gastos = estado.gastos.filter(g => g.id !== gastoId);
  },
  // Cierra una fecha: lo esperado en caja sale de lo cobrado en efectivo y lo gastado; cerrar de nuevo la misma fecha la reemplaza.
  cierre({ fecha, inicial, contado, responsable }) {
    const f = /^d{4}-d{2}-d{2}$/.test(fecha || '') ? fecha : diaDe(Date.now());
    const ini = redondo(Number(inicial) || 0), cont = redondo(Number(contado));
    if (!(ini >= 0 && ini < 100000) || !(cont >= 0 && cont < 100000)) falla('Montos no válidos');
    const r = resumenDia(f), esperado = redondo(ini + r.efectivo - r.gastosEfectivo);
    const cierre = { id: 'cierre-' + f, fecha: f, hora: Date.now(), inicial: ini, ...r, esperado, contado: cont, diferencia: redondo(cont - esperado), porCobrar: redondo(cuentas().reduce((s, c) => s + c.total, 0)), responsable: String(responsable || '').trim().slice(0, 40) };
    estado.cierres = [...estado.cierres.filter(x => x.fecha !== f), cierre].sort((a, b) => a.fecha < b.fecha ? 1 : -1);
  },
  // Devuelve false si el aviso ya estaba registrado.
  aviso({ nombre, monto, codigo, medio, ref }) {
    // «ref» identifica la notificación del celular: un reenvío no se duplica, llegue cuando llegue.
    if (ref && estado.pagos.some(p => p.ref === ref)) return false;
    // Mismo nombre, monto y código: repetido si llega en menos de 10 min (sin código, en menos de 30 s).
    const plazo = codigo ? 10 * 60000 : 30000;
    if (estado.pagos.some(p => p.nombre === String(nombre).slice(0, 60) && p.monto === monto && p.codigo === codigo && Date.now() - p.hora < plazo)) return false;
    acciones.pago({ nombre, monto, codigo, medio, ref });
  },
  ajeno({ pagoId }) {
    const pago = estado.pagos.find(p => p.id === pagoId);
    if (!pago || pago.pedidoId) falla('No se puede cambiar');
    pago.ajeno = !pago.ajeno;
  },
  ignorarRemitente({ pagoId }) {
    const pago = estado.pagos.find(p => p.id === pagoId);
    if (!pago || pago.pedidoId) falla('No se puede ignorar');
    const nombre = pago.nombre.toLowerCase();
    if (!estado.ignorados.includes(nombre)) estado.ignorados.push(nombre);
    for (const p of estado.pagos) if (!p.pedidoId && p.nombre.toLowerCase() === nombre) { p.ajeno = true; p.ignorado = true; }
  },
  dejarDeIgnorar({ pagoId }) {
    const pago = estado.pagos.find(p => p.id === pagoId);
    if (!pago) falla('Pago no encontrado');
    const nombre = pago.nombre.toLowerCase();
    estado.ignorados = estado.ignorados.filter(n => n !== nombre);
    for (const p of estado.pagos) if (!p.pedidoId && p.nombre.toLowerCase() === nombre) { p.ajeno = false; delete p.ignorado; }
  },
  asociar({ pagoId, cuenta }) {
    const pago = estado.pagos.find(p => p.id === pagoId);
    if (!pago || pago.pedidoId || pago.ajeno) falla('No se puede asociar');
    abonar(buscarCuenta(cuenta), pago.monto, 'yape', pago, false);
  },
  deshacer({ pagoId, abonoId }) {
    const abono = estado.abonos.find(a => abonoId ? a.id === abonoId : a.pagoId === pagoId);
    const pago = estado.pagos.find(p => p.id === (abono ? abono.pagoId : pagoId));
    if (abono) {
      estado.abonos = estado.abonos.filter(a => a !== abono);
      for (const { pedidoId } of abono.partes) { const q = estado.pedidos.find(x => x.id === pedidoId); if (q) { q.pagado = false; delete q.pagoId; } }
    } else { // pagos asociados antes de que existieran los abonos
      if (!pago?.pedidoId) falla('No se puede deshacer');
      for (const q of estado.pedidos) if (q.pagoId === pago.id || q.id === pago.pedidoId) { q.pagado = false; delete q.pagoId; }
    }
    if (pago) { pago.pedidoId = null; delete pago.auto; pago.suelto = true; } // lo soltó una persona: no volver a asociarlo solo
  },
};
return { acciones, guardar: () => ({ estado, sig }), foto: () => ({ ...estado, cuentas: cuentas(), carta: CARTA, ahora: Date.now(), hoy: resumenDia(diaDe(Date.now())) }) };
}
if (typeof module !== 'undefined') module.exports = crearMotor;
