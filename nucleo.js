/* Cálculos de Cuadre. Sin pantalla ni base de datos, para poder probarlos con `npm test`.
   Todo el dinero se maneja en centavos enteros: así nunca se pierde un centavo por redondeo. */
(function (raiz, fabrica) {
  const api = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else raiz.N = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const DENOMINACIONES = [20000, 10000, 5000, 2000, 1000, 500, 100, 50, 25, 10, 5];
  const DIA = 86400000;

  /* ---------- Dinero y cantidades ---------- */
  function aCentavos(texto) {
    const s = String(texto ?? '').replace(/[Qq\s,]/g, '');
    if (!/^(\d+\.?\d*|\.\d+)$/.test(s)) return null;
    return Math.round(Number(s) * 100);
  }
  function q(centavos) {
    const n = Math.round(Number(centavos) || 0);
    const abs = Math.abs(n);
    const enteros = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (n < 0 ? '−' : '') + 'Q' + enteros + '.' + String(abs % 100).padStart(2, '0');
  }
  const redCant = (n) => Math.round((Number(n) || 0) * 1000) / 1000;
  function aCantidad(texto) {
    const s = String(texto ?? '').trim().replace(/,/g, '');
    if (!/^(\d+\.?\d*|\.\d+)$/.test(s)) return null;
    return redCant(s);
  }

  /* Precio de una línea. Aplica la promoción por cantidad ("3 por Q5") cuantas veces quepa. */
  function precioLinea(p, cant) {
    const normal = Math.round(p.precio * cant);
    if (!(p.promoCant > 1) || !(p.promoPrecio > 0) || cant < p.promoCant) return normal;
    const grupos = Math.floor(redCant(cant / p.promoCant));
    const resto = redCant(cant - grupos * p.promoCant);
    return Math.min(normal, grupos * p.promoPrecio + Math.round(resto * p.precio));
  }

  /* pagos: lo que entrega el cliente por cada forma de pago. El vuelto sólo sale del efectivo. */
  function resolverPago(total, pagos) {
    const efectivo = pagos.efectivo || 0, tarjeta = pagos.tarjeta || 0;
    const transferencia = pagos.transferencia || 0, fiado = pagos.fiado || 0;
    const otros = tarjeta + transferencia + fiado;
    if (otros > total) return { ok: false, falta: 0, vuelto: 0, error: 'Tarjeta, transferencia y fiado suman más que el total.' };
    const falta = total - otros - efectivo;
    if (falta > 0) return { ok: false, falta, vuelto: 0, error: 'Faltan ' + q(falta) + '.' };
    const vuelto = -falta;
    return { ok: true, falta: 0, vuelto, pagos: { efectivo: efectivo - vuelto, tarjeta, transferencia, fiado } };
  }

  function desglose(centavos) {
    const salida = [];
    let resto = centavos;
    for (const d of DENOMINACIONES) {
      const n = Math.floor(resto / d);
      if (n) { salida.push([d, n]); resto -= n * d; }
    }
    return salida;
  }

  const sumar = (lista, f) => lista.reduce((t, x) => t + f(x), 0);

  function costoPromedio(stock, costo, entra, costoNuevo) {
    const base = Math.max(0, stock);
    if (entra <= 0) return costo;
    return Math.round((base * costo + entra * costoNuevo) / (base + entra));
  }

  /* ---------- Búsqueda ---------- */
  const normalizar = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();

  function distancia(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let fila = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const nueva = [i];
      for (let j = 1; j <= b.length; j++) {
        nueva[j] = Math.min(fila[j] + 1, nueva[j - 1] + 1, fila[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
      fila = nueva;
    }
    return fila[b.length];
  }

  /* Encuentra sin importar tildes, orden de palabras ni errores pequeños de escritura. */
  function buscar(productos, texto) {
    const partes = normalizar(texto).split(/\s+/).filter(Boolean);
    if (!partes.length) return productos.slice();
    const hallados = [];
    for (const p of productos) {
      const nombre = normalizar(p.nombre);
      const palabras = nombre.split(/\s+/);
      const todo = nombre + ' ' + normalizar(p.codigo) + ' ' + normalizar(p.categoria);
      let puntos = 0;
      for (const t of partes) {
        if (nombre.startsWith(t)) puntos += 4;
        else if (palabras.some((w) => w.startsWith(t))) puntos += 3;
        else if (todo.includes(t)) puntos += 2;
        else {
          const max = t.length >= 7 ? 2 : t.length >= 4 ? 1 : 0;
          const cerca = max && !/^\d+$/.test(t) && palabras.some((w) =>
            distancia(t, w, max) <= max || distancia(t, w.slice(0, t.length), max) <= max);
          if (!cerca) { puntos = 0; break; }
          puntos += 1;
        }
      }
      if (puntos) hallados.push([puntos, p]);
    }
    return hallados.sort((a, b) => b[0] - a[0] || a[1].nombre.localeCompare(b[1].nombre, 'es')).map((x) => x[1]);
  }

  /* "3*coca" vende 3. */
  function separarCantidad(texto) {
    const m = String(texto).match(/^\s*(\d+(?:\.\d+)?)\s*\*\s*(.*)$/);
    return m && Number(m[1]) > 0 ? { cant: redCant(m[1]), texto: m[2].trim() } : { cant: 1, texto: String(texto).trim() };
  }

  /* ---------- Caja ---------- */
  function resumenCaja(turno, ventas, movs) {
    const vs = ventas.filter((v) => v.turnoId === turno.id && !v.anulada);
    const ms = movs.filter((m) => m.turnoId === turno.id);
    const r = {
      inicial: turno.inicial,
      ventasEfectivo: sumar(vs, (v) => v.pagos.efectivo),
      abonos: sumar(ms.filter((m) => m.tipo === 'abono' && m.metodo === 'efectivo'), (m) => m.monto),
      entradas: sumar(ms.filter((m) => m.tipo === 'entrada'), (m) => m.monto),
      salidas: sumar(ms.filter((m) => m.tipo === 'salida'), (m) => m.monto),
      tarjeta: sumar(vs, (v) => v.pagos.tarjeta),
      transferencia: sumar(vs, (v) => v.pagos.transferencia),
      fiado: sumar(vs, (v) => v.pagos.fiado),
      tickets: vs.length,
    };
    r.esperado = r.inicial + r.ventasEfectivo + r.abonos + r.entradas - r.salidas;
    return r;
  }

  /* Detective del cuadre: cuando la caja no cuadra, busca qué operación pudo causarlo. */
  function pistasCuadre(diferencia, turno, ventas, movs) {
    const pistas = [];
    if (!diferencia) return pistas;
    const monto = Math.abs(diferencia), falta = diferencia < 0;
    const vs = ventas.filter((v) => v.turnoId === turno.id);
    const ms = movs.filter((m) => m.turnoId === turno.id);
    const nota = (texto, fecha) => pistas.push({ texto, fecha: fecha || null });
    const dada = (m) => (m.nota ? ' (' + m.nota + ')' : '');

    for (const v of vs) {
      if (falta && !v.anulada && v.pagos.efectivo === monto)
        nota(`La venta #${v.folio} fue de ${q(monto)} en efectivo. ¿No la pagaron con tarjeta o transferencia?`, v.fecha);
      if (falta && !v.anulada && v.vuelto === monto)
        nota(`En la venta #${v.folio} se dio ${q(monto)} de cambio. ¿Se entregó dos veces?`, v.fecha);
      if (!falta && !v.anulada && v.vuelto === monto)
        nota(`En la venta #${v.folio} tocaba ${q(monto)} de cambio. ¿Se le olvidó al cliente?`, v.fecha);
      if (!falta && v.anulada && v.pagos.efectivo === monto)
        nota(`La venta #${v.folio} se anuló por ${q(monto)}. ¿Se devolvió el dinero?`, v.fecha);
      if (!falta && !v.anulada)
        for (const [k, n] of [['tarjeta', 'tarjeta'], ['transferencia', 'transferencia'], ['fiado', 'fiado']])
          if (v.pagos[k] === monto) nota(`La venta #${v.folio} se marcó como ${n} por ${q(monto)}. ¿La pagaron en efectivo?`, v.fecha);
    }
    for (const m of ms) {
      if (m.monto === monto) {
        if (!falta && m.tipo === 'salida') nota(`Hay una salida de ${q(monto)}${dada(m)}. ¿De verdad salió ese dinero?`, m.fecha);
        if (falta && m.tipo === 'entrada') nota(`Hay una entrada de ${q(monto)}${dada(m)}. ¿De verdad entró?`, m.fecha);
        if (falta && m.tipo === 'abono' && m.metodo === 'efectivo') nota(`Hay un abono de ${q(monto)} en efectivo. ¿No fue transferencia?`, m.fecha);
      }
      if (m.monto * 2 === monto) {
        if (falta && m.tipo === 'entrada') nota(`La entrada de ${q(m.monto)}${dada(m)} es justo la mitad. ¿Era una salida?`, m.fecha);
        if (!falta && m.tipo === 'salida') nota(`La salida de ${q(m.monto)}${dada(m)} es justo la mitad. ¿Era una entrada?`, m.fecha);
      }
    }
    const billetes = DENOMINACIONES.filter((d) => d >= 500);
    const par = [];
    for (let i = 0; i < billetes.length; i++)
      for (let j = i + 1; j < billetes.length; j++)
        if (billetes[i] - billetes[j] === monto) par.push(`Q${billetes[i] / 100} por uno de Q${billetes[j] / 100}`);
    if (par.length) nota(`La diferencia coincide con confundir un billete de ${par.join(', o de ')}. Cuente otra vez esos billetes.`);
    if (falta) nota(`Pregunte si se pagó algo de ${q(monto)} (proveedor, pasaje, almuerzo) sin anotarlo.`);
    else nota(`Pregunte si se vendió algo de ${q(monto)} sin marcarlo.`);
    return pistas;
  }

  const saldoCliente = (id, ventas, movs) =>
    sumar(ventas.filter((v) => v.clienteId === id && !v.anulada), (v) => v.pagos.fiado) -
    sumar(movs.filter((m) => m.clienteId === id && m.tipo === 'abono'), (m) => m.monto);

  /* ---------- Qué comprar ---------- */
  function sugerirCompras(productos, ventas, ahora, cubrirDias, ventana = 30) {
    const desde = ahora - ventana * DIA;
    const vendidos = new Map(), primera = new Map();
    for (const v of ventas) {
      if (v.anulada || v.fecha < desde || v.fecha > ahora) continue;
      for (const i of v.items) {
        if (!i.pid) continue;
        vendidos.set(i.pid, (vendidos.get(i.pid) || 0) + i.cant);
        primera.set(i.pid, Math.min(primera.get(i.pid) ?? Infinity, v.fecha));
      }
    }
    const lista = [];
    for (const p of productos) {
      if (p.activo === false) continue;
      const total = vendidos.get(p.id) || 0;
      // Un producto nuevo se mide sobre sus días de venta, con un mínimo de 7 para no exagerar.
      const dias = total ? Math.min(ventana, Math.max(7, Math.ceil((ahora - primera.get(p.id)) / DIA))) : ventana;
      const porDia = total / dias;
      const stock = Math.max(0, p.stock);
      const necesita = porDia * cubrirDias + (p.minimo || 0) - stock;
      if (necesita <= 0.0001) continue;
      const paquete = p.paquete > 1 ? p.paquete : 1;
      const paquetes = Math.ceil(redCant(necesita / paquete));
      const cant = paquetes * paquete;
      lista.push({ p, porDia, diasRestantes: porDia ? stock / porDia : null, paquetes, cant, costo: Math.round(cant * p.costo) });
    }
    return lista.sort((a, b) => (a.diasRestantes ?? 999) - (b.diasRestantes ?? 999) || a.p.nombre.localeCompare(b.p.nombre, 'es'));
  }

  function reporte(ventas, movs, desde, hasta) {
    const vs = ventas.filter((v) => !v.anulada && v.fecha >= desde && v.fecha <= hasta);
    const r = { tickets: vs.length, total: 0, costo: 0, pagos: { efectivo: 0, tarjeta: 0, transferencia: 0, fiado: 0 }, dias: new Map(), horas: Array(24).fill(0), productos: new Map() };
    for (const v of vs) {
      r.total += v.total;
      for (const k in r.pagos) r.pagos[k] += v.pagos[k] || 0;
      const d = new Date(v.fecha), dia = claveDia(v.fecha);
      r.dias.set(dia, (r.dias.get(dia) || 0) + v.total);
      r.horas[d.getHours()] += v.total;
      for (const i of v.items) {
        const costo = Math.round((i.costo || 0) * i.cant);
        r.costo += costo;
        const k = i.pid || 'libre:' + i.nombre;
        const a = r.productos.get(k) || { nombre: i.nombre, cant: 0, total: 0, ganancia: 0 };
        a.cant = redCant(a.cant + i.cant); a.total += i.importe; a.ganancia += i.importe - costo;
        r.productos.set(k, a);
      }
    }
    r.ganancia = r.total - r.costo;
    r.gastos = sumar(movs.filter((m) => m.tipo === 'salida' && m.motivo === 'gasto' && m.fecha >= desde && m.fecha <= hasta), (m) => m.monto);
    return r;
  }
  function claveDia(ms) {
    const d = new Date(ms);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  /* ---------- Trazabilidad ---------- */
  const EVENTOS = { venta: 'Venta', anulacion: 'Anulación', ingreso: 'Entrada de dinero', egreso: 'Salida de dinero', caja: 'Caja', cuadre: 'Cuadre', inventario: 'Inventario', producto: 'Producto', cliente: 'Cliente', usuario: 'Usuario', ajuste: 'Ajustes', acceso: 'Acceso' };
  const MOTIVO_MIN = 10; // letras mínimas para explicar un descuadre

  /* ---------- Roles ---------- */
  const PERMISOS = {
    dueno: ['vender', 'clientes', 'anular', 'cajas', 'inventario', 'precios', 'costos', 'reportes', 'trazabilidad', 'usuarios', 'ajustes'],
    encargado: ['vender', 'clientes', 'anular', 'cajas', 'inventario', 'precios', 'costos'],
    cajero: ['vender'],
    bodega: ['inventario'],
  };
  const puede = (rol, permiso) => !!PERMISOS[rol]?.includes(permiso);

  /* ---------- Licencias ---------- */
  /* Un mes después del 31 de enero es el 28 o 29 de febrero, no el 3 de marzo. */
  function sumarMeses(ms, meses) {
    const d = new Date(ms), dia = d.getDate();
    d.setDate(1); d.setMonth(d.getMonth() + meses);
    d.setDate(Math.min(dia, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
    return d.getTime();
  }
  const DIAS_AVISO = 7;
  function estadoLicencia(t, ahora) {
    const dias = Math.max(0, Math.ceil((t.vence - ahora) / DIA));
    const vencida = ahora >= t.vence, suspendida = !!t.suspendida;
    return { plan: t.plan, vence: t.vence, dias, vencida, suspendida, activa: !vencida && !suspendida, avisar: !vencida && !suspendida && dias <= DIAS_AVISO };
  }

  /* ---------- CSV (Excel) ---------- */
  function leerCSV(texto) {
    const t = String(texto).replace(/^\uFEFF/, '');
    const primera = t.split(/\r?\n/, 1)[0];
    const sep = (primera.match(/;/g) || []).length > (primera.match(/,/g) || []).length ? ';' : ',';
    const filas = [];
    let fila = [], campo = '', comillas = false;
    for (let i = 0; i < t.length; i++) {
      const c = t[i];
      if (comillas) {
        if (c === '"' && t[i + 1] === '"') { campo += '"'; i++; }
        else if (c === '"') comillas = false;
        else campo += c;
      } else if (c === '"') comillas = true;
      else if (c === sep) { fila.push(campo); campo = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && t[i + 1] === '\n') i++;
        fila.push(campo); filas.push(fila); fila = []; campo = '';
      } else campo += c;
    }
    if (campo || fila.length) { fila.push(campo); filas.push(fila); }
    return filas.filter((f) => f.some((x) => x.trim()));
  }
  function escribirCSV(filas) {
    const celda = (v) => {
      let s = String(v ?? '');
      if (/^[=+\-@\t]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s; // evita que Excel lo ejecute como fórmula
      return /[",;\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    return '\uFEFF' + filas.map((f) => f.map(celda).join(',')).join('\r\n');
  }

  return { DENOMINACIONES, DIA, aCentavos, aCantidad, q, redCant, precioLinea, resolverPago, desglose, costoPromedio, normalizar, buscar, separarCantidad, resumenCaja, pistasCuadre, saldoCliente, sugerirCompras, reporte, claveDia, leerCSV, escribirCSV, sumar, sumarMeses, estadoLicencia, DIAS_AVISO, PERMISOS, puede, EVENTOS, MOTIVO_MIN };
});
