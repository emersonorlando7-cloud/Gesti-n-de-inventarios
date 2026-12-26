/* Tienda de ejemplo para conocer la app. La carga el servidor sólo si el dueño lo pide. */
const N = require('../publico/js/nucleo.js');

module.exports = function datosDemo(usuarioId) {
  const ahora = Date.now();
  // nombre, categoría, precio, costo, stock, mínimo, paquete, proveedor, extras
  const base = [
    ['Agua pura 600 ml', 'Bebidas', 400, 260, 31, 12, 24, 'Distribuidora Central'],
    ['Gaseosa cola 355 ml', 'Bebidas', 500, 370, 9, 12, 24, 'Distribuidora Central'],
    ['Jugo de naranja 250 ml', 'Bebidas', 350, 230, 18, 6, 12, 'Distribuidora Central'],
    ['Café molido 100 g', 'Abarrotes', 1600, 1180, 7, 3, 12, 'Mayoreo La Terminal'],
    ['Azúcar blanca 1 lb', 'Abarrotes', 500, 410, 14, 10, 25, 'Mayoreo La Terminal', { granel: true }],
    ['Frijol negro 1 lb', 'Abarrotes', 800, 620, 22, 8, 25, 'Mayoreo La Terminal', { granel: true }],
    ['Arroz 1 lb', 'Abarrotes', 550, 420, 5, 8, 25, 'Mayoreo La Terminal', { granel: true }],
    ['Aceite 800 ml', 'Abarrotes', 2400, 1950, 6, 4, 12, 'Mayoreo La Terminal'],
    ['Huevo', 'Abarrotes', 150, 110, 74, 30, 30, 'Granja', { promoCant: 4, promoPrecio: 500 }],
    ['Pan dulce', 'Panadería', 125, 80, 26, 10, 1, 'Panadería', { promoCant: 5, promoPrecio: 500 }],
    ['Pan francés', 'Panadería', 50, 32, 48, 20, 1, 'Panadería', { promoCant: 11, promoPrecio: 500 }],
    ['Papalinas', 'Golosinas', 200, 135, 17, 12, 20, 'Ruta de golosinas', { promoCant: 3, promoPrecio: 500 }],
    ['Galleta de chocolate', 'Golosinas', 200, 130, 33, 12, 12, 'Ruta de golosinas', { promoCant: 3, promoPrecio: 500 }],
    ['Chicle', 'Golosinas', 50, 25, 90, 20, 100, 'Ruta de golosinas'],
    ['Jabón de bola', 'Limpieza', 600, 450, 8, 4, 12, 'Mayoreo La Terminal'],
    ['Detergente 400 g', 'Limpieza', 900, 690, 10, 4, 12, 'Mayoreo La Terminal'],
    ['Papel higiénico', 'Limpieza', 350, 240, 3, 12, 24, 'Mayoreo La Terminal'],
    ['Cuaderno 100 hojas', 'Papelería', 1200, 820, 15, 3, 10, 'Librería mayorista'],
    ['Lapicero azul', 'Papelería', 200, 95, 42, 10, 50, 'Librería mayorista', { promoCant: 3, promoPrecio: 500 }],
    ['Yogur de fresa', 'Refrigerados', 600, 440, 6, 3, 12, 'Lácteos', { vence: N.claveDia(ahora + 4 * N.DIA) }],
    ['Vela blanca', 'Hogar', 300, 180, 25, 3, 12, 'Mayoreo La Terminal'],
  ];
  const productos = base.map(([nombre, categoria, precio, costo, stock, minimo, paquete, proveedor, extra], i) => ({
    id: 'demo-p' + i, codigo: '20000000' + String(i + 1).padStart(4, '0'), nombre, categoria, precio, costo, stock, minimo, paquete, proveedor,
    promoCant: 0, promoPrecio: 0, vence: '', granel: false, activo: true, ...extra,
  }));
  const clientes = [
    { id: 'demo-c0', nombre: 'Clienta de ejemplo', telefono: '', limite: 80000, activo: true },
    { id: 'demo-c1', nombre: 'Vecino de ejemplo', telefono: '', limite: 50000, activo: true },
  ];
  let semilla = 7;
  const azar = (n) => { semilla = (semilla * 16807) % 2147483647; return semilla % n; };
  const ventas = [], turnos = [];
  let folio = 0;
  for (let d = 20; d >= 1; d--) {
    const dia = new Date(ahora - d * N.DIA); dia.setHours(7, 0, 0, 0);
    const turno = { id: 'demo-t' + d, usuarioId, inicial: 20000, abierto: dia.getTime(), cerrado: dia.getTime() + 12 * 3600000, nota: '' };
    const n = 8 + azar(8);
    for (let k = 0; k < n; k++) {
      const items = [], usados = new Set();
      for (let j = 0, t = 1 + azar(4); j < t; j++) {
        const p = productos[azar(productos.length - 1)]; // la última (vela) queda sin ventas a propósito
        if (usados.has(p.id)) continue;
        usados.add(p.id);
        const cant = 1 + azar(3);
        items.push({ pid: p.id, nombre: p.nombre, cant, precio: p.precio, costo: p.costo, importe: N.precioLinea(p, cant) });
      }
      const total = N.sumar(items, (i) => i.importe), tipo = azar(10);
      const pagos = { efectivo: 0, tarjeta: 0, transferencia: 0, fiado: 0 };
      pagos[tipo < 7 ? 'efectivo' : tipo === 7 ? 'tarjeta' : tipo === 8 ? 'transferencia' : 'fiado'] = total;
      ventas.push({ id: 'demo-v' + ++folio, folio, usuarioId, fecha: dia.getTime() + Math.floor((k + 0.5) * 12 * 3600000 / n), turnoId: turno.id, items, subtotal: total, descuento: 0, total, pagos, recibido: pagos.efectivo, vuelto: 0, clienteId: pagos.fiado ? clientes[azar(2)].id : null, anulada: false });
    }
    turno.esperado = N.resumenCaja(turno, ventas, []).esperado;
    turno.contado = turno.esperado + (d === 6 ? -500 : 0);
    turno.diferencia = turno.contado - turno.esperado;
    turnos.push(turno);
  }
  // Historial de existencias coherente: lo inicial menos lo vendido da lo que hay.
  const kardex = [], hay = new Map(productos.map((p) => [p.id, p.stock]));
  for (const v of ventas) for (const i of v.items) hay.set(i.pid, hay.get(i.pid) + i.cant);
  const mover = (id, pid, fecha, cant, tipo, nota) => kardex.push({ id, pid, fecha, cant, tipo, nota, usuarioId, queda: hay.get(pid) });
  for (const p of productos) mover('demo-k-' + p.id, p.id, ahora - 21 * N.DIA, hay.get(p.id), 'Inicial', '');
  for (const v of ventas) for (const i of v.items) { hay.set(i.pid, hay.get(i.pid) - i.cant); mover(`demo-k-${v.id}-${i.pid}`, i.pid, v.fecha, -i.cant, 'Venta', '#' + v.folio); }
  for (const c of clientes) c.saldo = N.saldoCliente(c.id, ventas, []);
  return { productos, clientes, ventas, turnos, kardex };
};
