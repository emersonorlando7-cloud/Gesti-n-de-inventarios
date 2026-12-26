/* Todo lo que pasa dentro de una tienda. El servidor decide precios, existencias, saldos y permisos. */
const N = require('../publico/js/nucleo.js');
const { Fallo, TABLAS } = require('./base.js');
const { texto, nuevoId } = require('./cuentas.js');
const datosDemo = require('./demo.js');

const { q: Q } = N;
const MOTIVOS = { gasto: 'Gasto', proveedor: 'Pago a proveedor', retiro: 'Retiro del dueño', otro: 'Otra salida' };
const METODOS = ['efectivo', 'tarjeta', 'transferencia', 'fiado'];
const TOPE = 1e10; // cien millones de quetzales

function monto(v, nombre, min = 0) {
  if (v === undefined || v === null || v === '') v = 0;
  if (!Number.isSafeInteger(v) || v < 0 || v > TOPE) throw new Fallo(`Revise «${nombre}».`);
  if (v < min) throw new Fallo(`Escriba «${nombre}».`);
  return v;
}
function cantidad(v, nombre, { vacio = false, negativo = false } = {}) {
  if (v === undefined || v === null || v === '') v = 0;
  if (typeof v !== 'number' || !Number.isFinite(v) || Math.abs(v) > 1e7 || (v < 0 && !negativo)) throw new Fallo(`Revise «${nombre}».`);
  v = N.redCant(v);
  if (!vacio && !v) throw new Fallo(`Escriba «${nombre}».`);
  return v;
}
const diaValido = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '');
const lista = (v, max, nombre) => { if (!Array.isArray(v) || !v.length || v.length > max) throw new Fallo(`Revise «${nombre}».`); return v; };

const fechaHora = (ms) => new Date(ms).toLocaleString('es-GT', { timeZone: 'America/Guatemala', dateStyle: 'medium', timeStyle: 'short' });
const pagado = (p) => METODOS.filter((m) => p[m]).map((m) => `${m} ${Q(p[m])}`).join(', ') || 'sin cobro';
const enLista = (items) => items.map((i) => `${i.cant} ${i.nombre}`).join(', ');
const comoQuedo = (dif) => (!dif ? 'cuadró' : `${dif < 0 ? 'faltaron' : 'sobraron'} ${Q(Math.abs(dif))}`);
/* Lista en palabras lo que cambió: «precio de Q3.00 a Q3.50». */
function diferencias(viejo, nuevo, campos) {
  return campos.filter(([k]) => (viejo[k] || 0) !== (nuevo[k] || 0)).map(([k, nombre, f = (v) => v || 'vacío']) => `${nombre} de ${f(viejo[k] || 0)} a ${f(nuevo[k] || 0)}`).join('; ');
}
const CAMPOS_PRODUCTO = [['nombre', 'nombre'], ['precio', 'precio', Q], ['costo', 'costo', Q], ['codigo', 'código'], ['categoria', 'categoría'], ['proveedor', 'proveedor'], ['minimo', 'mínimo', String], ['paquete', 'unidades por paquete', String], ['promoCant', 'promoción por cantidad', String], ['promoPrecio', 'precio de promoción', Q], ['vence', 'vencimiento']];
const CAMPOS_CLIENTE = [['nombre', 'nombre'], ['telefono', 'WhatsApp'], ['limite', 'límite de fiado', Q]];
const CAMPOS_TIENDA = [['nombre', 'nombre'], ['telefono', 'teléfono'], ['direccion', 'dirección'], ['correo', 'correo de avisos']];

function tiendas(B, C, M, ahora = Date.now) {
  /* Lo que una operación necesita: leer y guardar sólo dentro de su tienda. */
  function contexto(u, t, rev, opId) {
    const c = {
      u, t, opId, ahora: ahora(),
      doc: (tabla, id) => B.doc(t.id, tabla, id),
      poner: (tabla, x) => { B.poner(t.id, rev, tabla, x); return x; },
      exigir(tabla, id, mensaje) { const x = c.doc(tabla, id); if (!x || x.activo === false) throw new Fallo(mensaje, 404); return x; },
      deQuien: (turno) => B.q('SELECT nombre FROM usuarios WHERE id = ?').get(turno.usuarioId)?.nombre || 'usuario anterior',
      miCaja: () => B.docs(t.id, 'turnos').find((x) => !x.cerrado && x.usuarioId === u.id),
      exigirCaja() { const x = c.miCaja(); if (!x) throw new Fallo('Primero abra su caja.', 409, 'sinCaja'); return x; },
      mover(p, cant, tipo, nota = '', id = nuevoId()) {
        p.stock = N.redCant(p.stock + cant);
        c.poner('productos', p);
        c.poner('kardex', { id, pid: p.id, fecha: c.ahora, cant, tipo, nota, queda: p.stock, usuarioId: u.id });
      },
      anotar: (tipo, detalle, m) => B.anotar(t.id, c.ahora, u, tipo, detalle, m),
      mov(x, detalle) {
        c.poner('movs', { id: opId, fecha: c.ahora, usuarioId: u.id, motivo: '', nota: '', ...x });
        c.anotar(x.tipo === 'salida' ? 'egreso' : 'ingreso', detalle, x.tipo === 'salida' ? -x.monto : x.monto);
      },
      deuda(cli, cambio) { cli.saldo = (cli.saldo || 0) + cambio; c.poner('clientes', cli); },
    };
    return c;
  }

  function leerProducto(d, base) {
    const p = { ...base, activo: true, nombre: texto(d.nombre, 'Nombre', 80, true), codigo: texto(d.codigo, 'Código', 40), categoria: texto(d.categoria, 'Categoría', 40), proveedor: texto(d.proveedor, 'Proveedor', 60),
      precio: monto(d.precio, 'Precio de venta', 1), costo: monto(d.costo, 'Costo'), minimo: cantidad(d.minimo, 'Avisar cuando queden', { vacio: true }), paquete: cantidad(d.paquete, 'Unidades por paquete', { vacio: true }),
      promoCant: cantidad(d.promoCant, 'Al llevar', { vacio: true }), promoPrecio: monto(d.promoPrecio, 'Paga en total'), vence: diaValido(d.vence) };
    if (!!p.promoCant !== !!p.promoPrecio) throw new Fallo('Complete los dos datos de la promoción o deje ambos vacíos.');
    if (p.promoCant && (p.promoCant < 2 || !Number.isInteger(p.promoCant))) throw new Fallo('La promoción debe ser de 2 unidades o más.');
    if (p.promoCant && p.promoPrecio >= p.promoCant * p.precio) throw new Fallo(`La promoción de «${p.nombre}» no da descuento: ${p.promoCant} a precio normal cuestan ${Q(p.promoCant * p.precio)}.`);
    return p;
  }
  function anotarProducto(c, viejo, p, dif) {
    if (!viejo) return c.anotar('producto', `Agregó «${p.nombre}»: precio ${Q(p.precio)}, costo ${Q(p.costo)}, existencias ${p.stock}`);
    const que = diferencias(viejo, p, CAMPOS_PRODUCTO);
    if (que) c.anotar('producto', `Cambió «${viejo.nombre}»: ${que}`);
    if (dif) c.anotar('inventario', `Ajustó existencias de «${p.nombre}»: de ${N.redCant(p.stock - dif)} a ${p.stock}`);
  }
  /* Quién recibe los avisos: el correo de Ajustes o, si no hay, los dueños cuyo usuario es un correo. */
  function destinos(tid) {
    const propio = (B.doc(tid, 'ajustes', 'tienda')?.correo || '').split(',').map((x) => x.trim()).filter(Boolean);
    return propio.length ? propio : B.q(`SELECT usuario FROM usuarios WHERE tienda = ? AND rol = 'dueno' AND activo = 1`).all(tid).map((x) => x.usuario).filter(M.esCorreo);
  }
  function turnoPara(c, id) {
    const t = id ? c.doc('turnos', id) : c.miCaja();
    if (!t || (!N.puede(c.u.rol, 'cajas') && t.usuarioId !== c.u.id)) throw new Fallo('Esa caja no existe.', 404);
    if (t.cerrado) throw new Fallo('Esa caja ya se cerró.', 409);
    return t;
  }
  function contar(c, d) {
    const t = turnoPara(c, d.turnoId), conteo = {};
    let contado = 0;
    for (const den of N.DENOMINACIONES) {
      const n = cantidad(d.conteo?.[den], 'Billetes y monedas', { vacio: true });
      if (!Number.isInteger(n)) throw new Fallo('Los billetes y monedas se cuentan enteros.');
      if (n) conteo[den] = n;
      contado += n * den;
    }
    const ventas = B.docsDe(c.t.id, 'ventas', t.id), movs = B.docsDe(c.t.id, 'movs', t.id);
    const resumen = N.resumenCaja(t, ventas, movs), diferencia = contado - resumen.esperado;
    return { t, conteo, contado, resumen, diferencia, pistas: N.pistasCuadre(diferencia, t, ventas, movs).slice(0, 6) };
  }

  /* [permiso necesario, qué hace] */
  const OPS = {
    vender: ['vender', (c, d) => {
      const sinConexion = d.sinConexion === true;
      let turno;
      if (sinConexion) {
        // Venta hecha sin señal: el dinero ya entró en la caja que estaba abierta entonces.
        turno = c.doc('turnos', d.turnoId);
        if (!turno || (!N.puede(c.u.rol, 'cajas') && turno.usuarioId !== c.u.id)) throw new Fallo('Esta venta es de la caja de otro usuario. Debe ingresar quien la hizo, o el dueño.', 409);
      } else turno = c.exigirCaja();
      const items = [], cambiados = new Map();
      for (const i of lista(d.items, 300, 'Productos')) {
        const cant = cantidad(i.cant, 'Cantidad');
        if (!i.pid) {
          const precio = monto(i.precio, 'Precio', 1);
          items.push({ pid: null, nombre: texto(i.nombre, 'Producto', 80) || 'Varios', cant, precio, costo: 0, importe: Math.round(precio * cant) });
          continue;
        }
        const p = cambiados.get(i.pid) || c.doc('productos', i.pid);
        if (!p || (p.activo === false && !sinConexion)) throw new Fallo('Un producto de la venta ya no existe. Quítelo e intente otra vez.', 409, 'cambio');
        cambiados.set(p.id, p);
        items.push({ pid: p.id, nombre: p.nombre, cant, precio: sinConexion ? monto(i.precio, 'Precio') : p.precio, costo: p.costo, importe: sinConexion ? monto(i.importe, 'Importe') : N.precioLinea(p, cant) });
      }
      const subtotal = N.sumar(items, (i) => i.importe), descuento = monto(d.descuento, 'Descuento');
      if (descuento > subtotal) throw new Fallo('El descuento no puede ser mayor que la venta.');
      const total = subtotal - descuento;
      if (total !== d.total) throw new Fallo('El precio de un producto cambió. Revise el total y cobre de nuevo.', 409, 'cambio');
      const pagos = Object.fromEntries(METODOS.map((m) => [m, monto(d.pagos?.[m], 'Pago')]));
      const r = N.resolverPago(total, pagos);
      if (!r.ok) throw new Fallo(r.error);

      let cli = null;
      if (r.pagos.fiado) {
        if (d.clienteNuevo) cli = { id: 'c-' + c.opId, nombre: texto(d.clienteNuevo.nombre, 'Nombre del cliente', 60, true), telefono: texto(d.clienteNuevo.telefono, 'WhatsApp', 20), limite: 0, saldo: 0, activo: true };
        else cli = c.exigir('clientes', d.clienteId, 'Elija a quién le fía.');
        const queda = (cli.saldo || 0) + r.pagos.fiado;
        if (cli.limite && queda > cli.limite && !sinConexion) throw new Fallo(`${cli.nombre} llegaría a ${Q(queda)} y su límite es ${Q(cli.limite)}.`);
        c.deuda(cli, r.pagos.fiado);
        if (d.clienteNuevo) c.anotar('cliente', 'Agregó a ' + cli.nombre);
      }
      const folio = B.q('UPDATE tiendas SET folio = folio + 1 WHERE id = ? RETURNING folio').get(c.t.id).folio;
      const fecha = sinConexion ? Math.min(c.ahora, d.fecha) : c.ahora;
      items.forEach((i) => { if (i.pid) c.mover(cambiados.get(i.pid), -i.cant, 'Venta', '#' + folio); });
      c.poner('ventas', { id: c.opId, folio, fecha, turnoId: turno.id, usuarioId: turno.usuarioId, items, subtotal, descuento, total, pagos: r.pagos, recibido: pagos.efectivo, vuelto: r.vuelto, clienteId: cli?.id || null, anulada: false, ...(sinConexion && { sinConexion: true }) });
      c.anotar('venta', `Venta #${folio}: ${enLista(items)}. Pago: ${pagado(r.pagos)}${cli ? ` a ${cli.nombre}` : ''}${descuento ? `. Descuento de ${Q(descuento)}` : ''}${sinConexion ? `. Hecha sin conexión el ${fechaHora(fecha)}${turno.cerrado ? ', llegó después del cuadre de esa caja' : ''}` : ''}`, total);
      return { id: c.opId };
    }],

    anular: ['anular', (c, d) => {
      const v = c.exigir('ventas', d.id, 'Esa venta no existe.');
      if (v.anulada) return;
      const turno = c.doc('turnos', v.turnoId);
      // Un cuadre cerrado no se toca: el reembolso sale de la caja abierta del dueño.
      if (v.pagos.efectivo && (!turno || turno.cerrado)) c.mov({ turnoId: c.exigirCaja().id, tipo: 'salida', motivo: 'otro', monto: v.pagos.efectivo, nota: 'Devolución de venta #' + v.folio }, 'Devolvió el efectivo de la venta #' + v.folio);
      for (const i of v.items) { const p = i.pid && c.doc('productos', i.pid); if (p) c.mover(p, i.cant, 'Anulación', '#' + v.folio); }
      const cli = v.clienteId && c.doc('clientes', v.clienteId);
      if (cli && v.pagos.fiado) c.deuda(cli, -v.pagos.fiado);
      c.poner('ventas', { ...v, anulada: true, anuladaEn: c.ahora, anuladaPor: c.u.id });
      c.anotar('anulacion', `Anuló la venta #${v.folio} del ${fechaHora(v.fecha)}: ${enLista(v.items)}. Pago: ${pagado(v.pagos)}`, -v.total);
    }],

    producto: ['precios', (c, d) => {
      const viejo = d.id ? c.exigir('productos', d.id, 'Ese producto ya no existe.') : null;
      const p = leerProducto(d, viejo || { id: 'p-' + c.opId, stock: 0 });
      if (p.codigo && B.docs(c.t.id, 'productos').some((x) => x.activo !== false && x.codigo === p.codigo && x.id !== p.id)) throw new Fallo('Otro producto ya usa ese código.');
      // Sólo viaja si se contó: así no pisa las ventas hechas mientras se editaba.
      const dif = d.stock === undefined ? 0 : N.redCant(cantidad(d.stock, 'Existencias', { vacio: true, negativo: true }) - p.stock);
      if (dif) c.mover(p, dif, viejo ? 'Conteo' : 'Inicial'); else c.poner('productos', p);
      anotarProducto(c, viejo, p, dif);
      return { id: p.id };
    }],
    /* Conteo físico de un producto, sin tocar su precio. */
    conteo: ['inventario', (c, d) => {
      const p = c.exigir('productos', d.id, 'Ese producto ya no existe.');
      if (typeof d.stock !== 'number') throw new Fallo('Escriba cuántos contó.');
      const dif = N.redCant(cantidad(d.stock, 'Cuántos contó', { vacio: true }) - p.stock);
      const nota = texto(d.nota, 'Motivo', 80);
      if (dif) c.mover(p, dif, 'Conteo', nota);
      c.anotar('inventario', `Contó «${p.nombre}»: ${dif ? `de ${N.redCant(p.stock - dif)} a ${p.stock}` : `${p.stock}, sin diferencia`}${nota ? `. Motivo: ${nota}` : ''}`);
    }],
    quitarProducto: ['precios', (c, d) => {
      const p = c.exigir('productos', d.id, 'Ese producto ya no existe.');
      c.poner('productos', { ...p, activo: false });
      c.anotar('producto', `Eliminó «${p.nombre}», con ${p.stock} en existencia`);
    }],
    recibir: ['inventario', (c, d) => {
      const p = c.exigir('productos', d.id, 'Ese producto ya no existe.'), cant = cantidad(d.cant, 'Cuánto llegó');
      const pagado = monto(d.pagado, 'Cuánto pagó') || Math.round(cant * p.costo);
      if (d.deCaja && !pagado) throw new Fallo('Escriba cuánto pagó.');
      p.costo = N.costoPromedio(p.stock, p.costo, cant, pagado / cant); p.vence = diaValido(d.vence);
      if (d.deCaja) c.mov({ turnoId: c.exigirCaja().id, tipo: 'salida', motivo: 'proveedor', monto: pagado, nota: p.nombre }, 'Pagó mercadería: ' + p.nombre);
      c.mover(p, cant, 'Compra', Q(pagado));
      c.anotar('inventario', `Recibió ${cant} de «${p.nombre}» por ${Q(pagado)}: de ${N.redCant(p.stock - cant)} a ${p.stock}`);
      return { id: p.id };
    }],
    importar: ['precios', (c, d) => {
      const todos = B.docs(c.t.id, 'productos').filter((p) => p.activo !== false);
      const porCodigo = new Map(todos.filter((p) => p.codigo).map((p) => [p.codigo, p])), porNombre = new Map(todos.map((p) => [N.normalizar(p.nombre), p]));
      const tocados = new Set();
      for (const f of lista(d.filas, 5000, 'Productos (máximo 5000 filas)')) {
        const viejo = (f.codigo && porCodigo.get(f.codigo)) || (!f.codigo && porNombre.get(N.normalizar(f.nombre))) || null;
        const p = leerProducto({ ...viejo, ...f }, viejo || { id: nuevoId(), stock: 0 });
        const dif = f.stock === undefined ? 0 : N.redCant(cantidad(f.stock, 'Existencias', { vacio: true }) - p.stock);
        if (dif) c.mover(p, dif, 'Importado'); else c.poner('productos', p);
        anotarProducto(c, viejo, p, dif);
        if (p.codigo) porCodigo.set(p.codigo, p);
        porNombre.set(N.normalizar(p.nombre), p); tocados.add(p.id);
      }
      return { n: tocados.size };
    }],

    cliente: ['vender', (c, d) => {
      const manda = N.puede(c.u.rol, 'clientes');
      if (d.id && !manda) throw new Fallo('Su usuario no puede cambiar clientes.', 403);
      const viejo = d.id ? c.exigir('clientes', d.id, 'Ese cliente ya no existe.') : { id: 'c-' + c.opId, saldo: 0, activo: true };
      const x = c.poner('clientes', { ...viejo, nombre: texto(d.nombre, 'Nombre', 60, true), telefono: texto(d.telefono, 'WhatsApp', 20), limite: manda ? monto(d.limite, 'Límite de fiado') : 0 }), que = d.id && diferencias(viejo, x, CAMPOS_CLIENTE);
      if (!d.id) c.anotar('cliente', `Agregó a ${x.nombre}${x.limite ? `, límite de fiado ${Q(x.limite)}` : ''}`); else if (que) c.anotar('cliente', `Cambió a ${viejo.nombre}: ${que}`);
    }],
    quitarCliente: ['clientes', (c, d) => {
      const x = c.exigir('clientes', d.id, 'Ese cliente ya no existe.');
      if (x.saldo) throw new Fallo('Este cliente todavía tiene saldo.');
      c.poner('clientes', { ...x, activo: false }); c.anotar('cliente', 'Eliminó a ' + x.nombre);
    }],
    abonar: ['vender', (c, d) => {
      const caja = c.exigirCaja(), x = c.exigir('clientes', d.id, 'Ese cliente ya no existe.'), m = monto(d.monto, 'Cuánto abona', 1);
      if (m > (x.saldo || 0)) throw new Fallo(`El abono es mayor que la deuda de ${Q(x.saldo || 0)}.`);
      c.deuda(x, -m);
      c.mov({ turnoId: caja.id, tipo: 'abono', metodo: d.metodo === 'transferencia' ? 'transferencia' : 'efectivo', clienteId: x.id, monto: m }, `Abono de ${x.nombre} en ${d.metodo === 'transferencia' ? 'transferencia' : 'efectivo'}. Queda debiendo ${Q(x.saldo)}`);
    }],

    abrirCaja: ['vender', (c, d) => {
      if (c.miCaja()) return;
      const inicial = monto(d.inicial, 'Dinero para dar cambio');
      c.poner('turnos', { id: c.opId, usuarioId: c.u.id, abierto: c.ahora, cerrado: 0, inicial });
      c.anotar('caja', `Abrió su caja con ${Q(inicial)}`);
    }],
    movimiento: ['vender', (c, d) => {
      const tipo = d.tipo === 'entrada' ? 'entrada' : 'salida', motivo = tipo === 'salida' ? (Object.hasOwn(MOTIVOS, String(d.motivo)) ? d.motivo : 'otro') : '', nota = texto(d.nota, 'Detalle', 80);
      c.mov({ turnoId: c.exigirCaja().id, tipo, motivo, monto: monto(d.monto, 'Cuánto', 1), nota }, [MOTIVOS[motivo] || 'Entrada a la caja', nota].filter(Boolean).join(': '));
    }],
    /* Revisa el conteo sin cerrar. Cada intento queda anotado para el dueño. */
    contar: ['vender', (c, d) => {
      const r = contar(c, d);
      c.poner('turnos', { ...r.t, conteos: (r.t.conteos || 0) + 1, primero: r.t.primero ?? r.diferencia });
      c.anotar('caja', `Contó ${Q(r.contado)} en la caja de ${c.deQuien(r.t)}: ${comoQuedo(r.diferencia)}`);
      return { resumen: r.resumen, contado: r.contado, diferencia: r.diferencia, pistas: r.pistas };
    }],
    cerrarCaja: ['vender', (c, d) => {
      const r = contar(c, d), fondo = monto(d.fondo, 'Deja para mañana');
      if (d.diferencia !== r.diferencia) throw new Fallo('Hubo movimientos nuevos desde el conteo. Vuelva a contar.', 409);
      if (fondo > r.contado) throw new Fallo('No puede dejar más de lo contado.');
      const nota = texto(d.nota, r.diferencia ? 'Explicación' : 'Nota', 300);
      // Si no cuadra, no se cierra sin una explicación.
      if (r.diferencia && nota.length < N.MOTIVO_MIN) throw new Fallo('La caja no cuadra. Explique qué pasó para poder cerrarla.', 400, 'motivo');
      const x = c.poner('turnos', { ...r.t, cerrado: c.ahora, cerradoPor: c.u.id, esperado: r.resumen.esperado, contado: r.contado, diferencia: r.diferencia, conteo: r.conteo, fondo, nota });
      const quien = c.deQuien(x), quedo = comoQuedo(x.diferencia);
      c.anotar('cuadre', `Cerró la caja de ${quien}: debía haber ${Q(x.esperado)}, contó ${Q(x.contado)}, ${quedo}${nota ? `. ${x.diferencia ? 'Motivo' : 'Nota'}: ${nota}` : ''}`, x.diferencia);
      if (!x.diferencia) return;
      const a = r.resumen, nombre = B.doc(c.t.id, 'ajustes', 'tienda')?.nombre || c.t.nombre;
      const correo = M.encolar(c.t.id, destinos(c.t.id), `${nombre}: ${quedo} en la caja de ${quien}`, [
        `La caja de ${quien} no cuadró: ${quedo}.`, '', 'Motivo:', nota, '',
        `Tienda: ${nombre}`, `Abrió: ${fechaHora(x.abierto)}`, `Cerró: ${fechaHora(x.cerrado)}, por ${c.u.nombre}`, '',
        `Dinero al abrir: ${Q(a.inicial)}`, `Ventas en efectivo: ${Q(a.ventasEfectivo)}`, `Abonos de fiado: ${Q(a.abonos)}`, `Otras entradas: ${Q(a.entradas)}`, `Salidas: ${Q(a.salidas)}`,
        `Debía haber: ${Q(x.esperado)}`, `Contó: ${Q(x.contado)}`, `Diferencia: ${x.diferencia < 0 ? '-' : '+'}${Q(Math.abs(x.diferencia))}`,
        ...(x.conteos > 1 ? ['', `Contó ${x.conteos} veces. La primera: ${comoQuedo(x.primero)}.`] : []),
        '', 'El detalle de cada operación está en Cuadre, en Reportes, Trazabilidad.'].join('\n'));
      if (!['enviando', 'sinServidor'].includes(correo)) c.anotar('cuadre', correo === 'limite' ? 'No se envió el correo del descuadre: llegó al máximo de avisos por día' : 'No se envió el correo del descuadre: falta el correo de avisos en Ajustes');
      return { correo };
    }],

    ajustes: ['ajustes', (c, d) => {
      const nombre = texto(d.nombre, 'Nombre', 60, true), telefono = texto(d.telefono, 'Teléfono', 20);
      const correo = texto(d.correo, 'Correo para avisos', 250).split(',').map((x) => x.trim()).filter(Boolean), viejo = c.doc('ajustes', 'tienda') || {};
      if (correo.length > 3 || !correo.every(M.esCorreo)) throw new Fallo('Revise el correo para avisos. Puede poner hasta 3, separados por coma.');
      const x = c.poner('ajustes', { id: 'tienda', nombre, telefono, correo: correo.join(', '), direccion: texto(d.direccion, 'Dirección', 100), papel: d.papel === 58 ? 58 : 80, tema: ['claro', 'oscuro'].includes(d.tema) ? d.tema : 'auto' });
      B.q('UPDATE tiendas SET nombre = ?, telefono = ? WHERE id = ?').run(nombre, telefono || c.t.telefono, c.t.id);
      c.anotar('ajuste', 'Cambió los ajustes: ' + (diferencias(viejo, x, CAMPOS_TIENDA) || 'apariencia o papel del ticket'));
    }],
    demo: ['ajustes', (c) => {
      if (B.q(`SELECT 1 FROM docs WHERE tienda = ? AND tabla IN ('productos', 'ventas') LIMIT 1`).get(c.t.id)) throw new Fallo('Los ejemplos sólo se cargan en una tienda vacía.');
      const datos = datosDemo(c.u.id);
      for (const tabla in datos) datos[tabla].forEach((x) => c.poner(tabla, x));
      B.q('UPDATE tiendas SET folio = ? WHERE id = ?').run(datos.ventas.length, c.t.id);
      c.anotar('ajuste', 'Cargó los datos de ejemplo');
    }],
    borrar: ['ajustes', (c, d) => {
      if (d.confirmar !== 'BORRAR') throw new Fallo('Escriba BORRAR para confirmar.');
      vaciar(c); c.anotar('ajuste', 'Borró todos los productos, ventas, clientes y cuadres');
    }],
    /* Acepta copias de la plataforma y también las de la primera versión sin servidor. */
    restaurar: ['ajustes', (c, d) => {
      const copia = d.copia;
      const sana = copia?.app === 'cuadre' && [1, 2].includes(copia.version) && TABLAS.every((t) => Array.isArray(copia.datos?.[t]) &&
        copia.datos[t].every((x) => x && typeof x === 'object' && !Array.isArray(x) && typeof x.id === 'string' && x.id && x.id.length <= 80));
      if (!sana) throw new Fallo('Ese archivo no es una copia de Cuadre.');
      vaciar(c);
      const mios = new Set(C.equipo(c.u).map((x) => x.id)), { datos } = copia;
      const numeros = (x, ks) => ks.forEach((k) => { if (x[k] !== undefined && !Number.isFinite(x[k])) throw new Fallo('La copia está dañada.'); });
      let folio = 0;
      for (const tabla of TABLAS) for (const x of datos[tabla]) {
        numeros(x, ['fecha', 'precio', 'costo', 'stock', 'minimo', 'paquete', 'promoCant', 'promoPrecio', 'limite', 'monto', 'total', 'folio', 'inicial', 'abierto', 'cerrado']);
        if (tabla === 'ventas') {
          if (!Array.isArray(x.items) || !x.pagos) throw new Fallo('La copia está dañada.');
          numeros(x.pagos, METODOS); x.items.forEach((i) => numeros(i, ['cant', 'precio', 'costo', 'importe'])); folio = Math.max(folio, x.folio || 0);
        }
        if (['ventas', 'movs', 'turnos', 'kardex'].includes(tabla) && !mios.has(x.usuarioId)) x.usuarioId = c.u.id;
        if (tabla === 'clientes') x.saldo = 0;
      }
      const cli = new Map(datos.clientes.map((x) => [x.id, x]));
      datos.ventas.forEach((v) => { const x = !v.anulada && cli.get(v.clienteId); if (x) x.saldo += v.pagos.fiado || 0; });
      datos.movs.forEach((m) => { const x = m.tipo === 'abono' && cli.get(m.clienteId); if (x) x.saldo -= m.monto; });
      for (const tabla of TABLAS) if (tabla !== 'ajustes') datos[tabla].forEach((x) => c.poner(tabla, x));
      B.q('UPDATE tiendas SET folio = ? WHERE id = ?').run(Math.trunc(folio), c.t.id);
      c.anotar('ajuste', `Restauró una copia con ${datos.productos.length} productos y ${datos.ventas.length} ventas`);
    }],
  };
  function vaciar(c) {
    B.q(`DELETE FROM docs WHERE tienda = ? AND tabla <> 'ajustes'`).run(c.t.id);
    B.q('UPDATE tiendas SET epoca = epoca + 1, folio = 0 WHERE id = ?').run(c.t.id);
  }

  /* ---------- Lo que cada rol puede ver ---------- */
  function cambios(u, t, desde) {
    const ve = (p) => N.puede(u.rol, p), limite = ahora() - (ve('cajas') || ve('inventario') ? 35 : 3) * N.DIA;
    const filas = B.q(`SELECT tabla, usuario, datos FROM docs WHERE tienda = ? AND rev > ? AND tabla <> 'kardex' AND (tabla IN ('productos', 'clientes', 'ajustes') OR fecha > ?)`).all(t.id, desde, limite);
    const r = {};
    for (const f of filas) {
      let x = JSON.parse(f.datos);
      if (!ve('vender')) {
        // Bodega sólo necesita saber cuánto se vende, no a quién ni por cuánto.
        if (['clientes', 'movs', 'turnos'].includes(f.tabla)) continue;
        if (f.tabla === 'ventas') x = { id: x.id, fecha: x.fecha, anulada: x.anulada, items: x.items.map((i) => ({ pid: i.pid, cant: i.cant })) };
      } else if (!ve('cajas') && ['ventas', 'movs', 'turnos'].includes(f.tabla) && f.usuario !== u.id) continue;
      if (f.tabla === 'ajustes' && !ve('ajustes')) delete x.correo;
      if (f.tabla === 'productos') { if (!ve('costos')) delete x.costo; if (!ve('inventario')) delete x.proveedor; }
      if (f.tabla === 'ventas' && !ve('costos')) x.items.forEach((i) => delete i.costo);
      (r[f.tabla] ||= []).push(x);
    }
    return r;
  }
  const marca = (u, t, desde) => ({ rev: t.rev, epoca: t.epoca, licencia: C.licencia(t), cambios: cambios(u, t, desde) });

  return {
    OPS,
    estado(u) {
      const t = C.buscarTienda(u.tienda), pop = {};
      for (const f of B.q(`SELECT datos FROM docs WHERE tienda = ? AND tabla = 'ventas' ORDER BY fecha DESC LIMIT 300`).all(t.id))
        for (const i of JSON.parse(f.datos).items) if (i.pid) pop[i.pid] = (pop[i.pid] || 0) + 1;
      const ve = (p) => N.puede(u.rol, p);
      const equipo = C.equipo(u).filter((x) => ve('cajas') || ve('inventario') || x.id === u.id).map((x) => (ve('usuarios') ? x : { id: x.id, nombre: x.nombre, rol: x.rol, activo: x.activo }));
      return { ...C.datosSesion(u), ...marca(u, t, 0), pop, equipo };
    },
    novedades(u, rev, epoca) {
      const t = C.buscarTienda(u.tienda);
      return epoca !== t.epoca ? { recargar: true } : marca(u, t, rev);
    },
    ejecutar(u, nombre, d) {
      const op = Object.hasOwn(OPS, nombre) ? OPS[nombre] : null;
      if (!op) throw new Fallo('Esa operación no existe.', 404);
      if (!N.puede(u.rol, op[0])) throw new Fallo('Su usuario no tiene permiso para hacer esto.', 403);
      if (typeof d.opId !== 'string' || !/^[\w-]{8,60}$/.test(d.opId)) throw new Fallo('Operación sin identificar.');
      const datos = d.datos && typeof d.datos === 'object' ? d.datos : {};
      let resultado;
      B.tx(() => {
        const t = C.buscarTienda(u.tienda), lic = C.licencia(t);
        if (!lic.activa) {
          // Lo vendido sin señal antes del vencimiento sí se recibe.
          const tardia = nombre === 'vender' && datos.sinConexion === true && !lic.suspendida && Number.isFinite(datos.fecha) && datos.fecha <= t.vence;
          if (!tardia) throw new Fallo(lic.suspendida ? 'Esta tienda está suspendida.' : 'La licencia de esta tienda venció.', 402, 'licencia');
        }
        if (datos.sinConexion === true && !Number.isFinite(datos.fecha)) throw new Fallo('Falta la fecha de la venta.');
        // El mismo envío repetido (doble toque, señal mala) no se aplica dos veces.
        if (!B.q('INSERT OR IGNORE INTO ops VALUES (?, ?, ?)').run(t.id, d.opId, ahora()).changes) { resultado = { repetida: true, id: d.opId }; return; }
        B.q('UPDATE tiendas SET rev = rev + 1, actividad = ? WHERE id = ?').run(ahora(), t.id);
        resultado = op[1](contexto(u, t, t.rev + 1, d.opId), datos) || {};
      });
      if (nombre === 'cerrarCaja') M.despachar();
      const t = C.buscarTienda(u.tienda);
      return { resultado, ...(d.epoca !== t.epoca ? { recargar: true } : marca(u, t, Number.isSafeInteger(d.rev) ? d.rev : 0)) };
    },
    cuentaCliente(u, id) {
      const filas = [...B.docsCliente(u.tienda, 'ventas', id).filter((v) => !v.anulada && v.pagos.fiado).map((v) => ({ fecha: v.fecha, texto: v.items.map((i) => `${i.cant} ${i.nombre}`).join(', '), monto: v.pagos.fiado })),
        ...B.docsCliente(u.tienda, 'movs', id).filter((m) => m.tipo === 'abono').map((m) => ({ fecha: m.fecha, texto: 'Abono', monto: -m.monto }))];
      return filas.sort((a, b) => b.fecha - a.fecha).slice(0, 200);
    },
    /* Inventario de un período. Las existencias se reconstruyen hacia atrás desde las actuales. */
    inventario(u, desde, hasta) {
      if (!Number.isSafeInteger(desde) || !Number.isSafeInteger(hasta) || desde > hasta) throw new Fallo('Revise las fechas.');
      const costos = N.puede(u.rol, 'costos'), porProducto = new Map();
      for (const f of B.q(`SELECT ref, datos ->> '$.tipo' tipo, fecha > ? despues, sum(datos ->> '$.cant') cant, count(*) n FROM docs
        WHERE tienda = ? AND tabla = 'kardex' AND fecha >= ? GROUP BY 1, 2, 3`).all(hasta, u.tienda, desde)) {
        const a = porProducto.get(f.ref) || { despues: 0, n: 0, entradas: 0, salidas: 0, ajustes: 0 };
        if (f.despues) a.despues += f.cant;
        else {
          a.n += f.n;
          if (['Compra', 'Inicial'].includes(f.tipo)) a.entradas += f.cant;
          else if (['Venta', 'Anulación'].includes(f.tipo)) a.salidas -= f.cant;
          else a.ajustes += f.cant;
        }
        porProducto.set(f.ref, a);
      }
      return B.docs(u.tienda, 'productos').flatMap((p) => {
        const a = porProducto.get(p.id) || { despues: 0, n: 0, entradas: 0, salidas: 0, ajustes: 0 };
        if (p.activo === false && !a.n) return [];
        const final = N.redCant(p.stock - a.despues), [entradas, salidas, ajustes] = [a.entradas, a.salidas, a.ajustes].map(N.redCant);
        return [{ id: p.id, codigo: p.codigo, nombre: p.nombre, categoria: p.categoria, movimientos: a.n, inicial: N.redCant(final - entradas + salidas - ajustes), entradas, salidas, ajustes, final, ...(costos && { costo: p.costo, valor: Math.round(Math.max(0, final) * p.costo) }) }];
      }).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
    },
    /* Quién hizo qué y cuándo. De la más reciente a la más antigua, por partes. */
    trazabilidad(u, f) {
      const desde = Number(f.desde), hasta = Number(f.hasta), max = Math.max(1, Math.min(Math.trunc(Number(f.max)) || 100, 5000));
      if (!Number.isSafeInteger(desde) || !Number.isSafeInteger(hasta) || desde > hasta) throw new Fallo('Revise las fechas.');
      const donde = ['tienda = ?', 'fecha BETWEEN ? AND ?'], datos = [u.tienda, desde, hasta];
      if (f.usuario) { donde.push('usuario = ?'); datos.push(f.usuario); }
      if (f.tipo) { donde.push('tipo = ?'); datos.push(f.tipo); }
      if (f.texto) { donde.push('instr(buscar, ?) > 0'); datos.push(N.normalizar(f.texto)); }
      const total = Object.fromEntries(B.q(`SELECT tipo, count(*) n, sum(monto) monto FROM bitacora WHERE ${donde.join(' AND ')} GROUP BY tipo`).all(...datos).map((x) => [x.tipo, { n: x.n, monto: x.monto || 0 }]));
      const antes = Number.isSafeInteger(Number(f.antes)) && Number(f.antes) > 0 ? Number(f.antes) : Number.MAX_SAFE_INTEGER;
      const filas = B.q(`SELECT id, fecha, nombre, tipo, detalle, monto FROM bitacora WHERE ${donde.join(' AND ')} AND id < ? ORDER BY id DESC LIMIT ?`).all(...datos, antes, max + 1);
      return { total, hay: filas.length > max, filas: filas.slice(0, max) };
    },
    historial: (u, pid) => B.q(`SELECT datos FROM docs WHERE tienda = ? AND tabla = 'kardex' AND ref = ? ORDER BY fecha DESC LIMIT 20`).all(u.tienda, pid).map((f) => {
      const x = JSON.parse(f.datos);
      if (x.tipo === 'Compra' && !N.puede(u.rol, 'costos')) x.nota = ''; // ahí va lo pagado
      return x;
    }),
    copia: (u) => ({ app: 'cuadre', version: 2, fecha: ahora(), datos: Object.fromEntries(TABLAS.map((t) => [t, B.docs(u.tienda, t)])) }),
  };
}

module.exports = { tiendas };
