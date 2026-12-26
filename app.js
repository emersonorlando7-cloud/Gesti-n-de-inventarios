'use strict';
/* Interfaz de Cuadre. Los botones llevan data-a="accion"; las acciones están en el objeto A. */

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const { q } = N;
const id = () => Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
const campo = (c) => (c ? (c / 100).toFixed(2) : '');
const hora = (ms) => new Date(ms).toLocaleTimeString('es-GT', { hour: '2-digit', minute: '2-digit' });
const fecha = (ms) => new Date(ms).toLocaleDateString('es-GT', { day: 'numeric', month: 'short' });
const fechaHora = (ms) => fecha(ms) + ', ' + hora(ms);
/* Precio como en la góndola: los centavos van arriba y pequeños. */
const precioHTML = (c) => { const [a, b] = q(c).split('.'); return `${a.replace('Q', '<i>Q</i>')}<sup><span class="oculto">.</span>${b}</sup>`; };
const num = (n) => String(N.redCant(n));
const plural = (n, uno, varios) => num(n) + ' ' + (Number(n) === 1 ? uno : varios);

const ICONOS = {
  vender: '<path d="M4 5h2l2 10h10l2-7H7"/><circle cx="9.5" cy="19" r="1.3"/><circle cx="16.5" cy="19" r="1.3"/>',
  inventario: '<path d="M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8"/>',
  comprar: '<path d="M3 7h11v9H3zM14 10h4l3 3v3h-7z"/><circle cx="7" cy="18" r="1.6"/><circle cx="17.5" cy="18" r="1.6"/>',
  fiado: '<path d="M6 3h12v18H6zM9 3v18M12 8h4M12 12h4"/>',
  caja: '<path d="M4 11h16v8H4zM7 11V5h10v6M10 15h4"/>',
  reportes: '<path d="M5 20V11M12 20V4M19 20v-6"/>',
  tiendas: '<path d="M4 10l1.5-6h13L20 10M5 10v10h14V10M4 10h16M10 20v-5h4v5"/>',
  admins: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20c0-4 3-6 7-6s7 2 7 6"/>',
  ajustes: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.2 2.2M16.2 16.2l2.2 2.2M18.4 5.6l-2.2 2.2M7.8 16.2l-2.2 2.2"/>',
};
const icono = (n) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONOS[n]}</svg>`;
/* [pantalla, título, permiso que la abre] */
const PANTALLAS = [['vender', 'Vender', 'vender'], ['inventario', 'Inventario', 'inventario'], ['comprar', 'Comprar', 'inventario'], ['fiado', 'Fiado', 'vender'], ['caja', 'Caja', 'vender'], ['reportes', 'Reportes', 'reportes'], ['ajustes', 'Ajustes', '']];
const secciones = () => (S.usuario.rol === 'super' ? [['tiendas', 'Tiendas'], ['admins', 'Usuarios'], ['ajustes', 'Ajustes']]
  : PANTALLAS.filter(([, , p]) => !p || puede(p)).map(([v, t]) => [v, v === 'ajustes' && !esDueno() ? 'Mi cuenta' : t]));
const ROLES = { dueno: 'Dueño', encargado: 'Encargado', cajero: 'Cajero', bodega: 'Bodega', super: 'Super administrador' };
const METODOS = [['efectivo', 'Efectivo'], ['tarjeta', 'Tarjeta'], ['transferencia', 'Transferencia'], ['fiado', 'Fiado']];
const MOTIVOS = { gasto: 'Gasto', proveedor: 'Pago a proveedor', retiro: 'Retiro del dueño', otro: 'Otro' };

/* ---------- Estado ---------- */
const VACIO = () => ({ productos: [], ventas: [], clientes: [], turnos: [], movs: [], ajustes: [] });
let D = VACIO();
let S = null; // sesión: { usuario, tienda, licencia, contacto }
let META = { rev: 0, epoca: 0, pop: {}, equipo: [] };
let cola = [], enLinea = true, opModal = '';
let vista = 'vender';
let carrito = leerLocal('carrito', []), descuento = leerLocal('descuento', 0), pausadas = leerLocal('pausadas', []);
let filtro = { texto: '', cat: '' }, filtroInv = { texto: '', solo: '' }, cubrir = 7, rango = 'hoy';
let recibido = '', ventaActual = id();
let informe = { tipo: 'completo', desde: '', hasta: '', cat: '', conteo: false, filas: null }, pestana = 'productos';
let pestanaRep = 'ventas', trazas = { desde: '', hasta: '', usuario: '', tipo: '', texto: '', datos: null };
let ocupado = false, camara = null;

function leerLocal(k, def) { try { return JSON.parse(localStorage.getItem('cuadre.' + k)) ?? def; } catch { return def; } }
function ponerLocal(k, v) { try { localStorage.setItem('cuadre.' + k, JSON.stringify(v)); } catch { /* sin espacio: la venta igual se guarda en la base */ } }
const guardarCarrito = () => { ponerLocal('carrito', carrito); ponerLocal('descuento', descuento); ponerLocal('pausadas', pausadas); };

const ajustes = () => D.ajustes.find((x) => x.id === 'tienda') || { id: 'tienda', nombre: S?.tienda?.nombre || 'Mi tienda', telefono: '', direccion: '', papel: 80, tema: 'auto' };
const esDueno = () => S?.usuario.rol === 'dueno';
const puede = (permiso) => N.puede(S?.usuario.rol, permiso);
const lic = () => S?.licencia && N.estadoLicencia(S.licencia, Date.now());
const nombreDe = (uid) => META.equipo.find((x) => x.id === uid)?.nombre || 'Usuario anterior';
const producto = (pid) => D.productos.find((p) => p.id === pid);
const activos = () => D.productos.filter((p) => p.activo !== false);
const cliente = (cid) => D.clientes.find((c) => c.id === cid);
const turnoAbierto = () => D.turnos.find((t) => !t.cerrado && t.usuarioId === S.usuario.id);
const saldo = (cid) => cliente(cid)?.saldo || 0;
const categorias = () => [...new Set(activos().map((p) => p.categoria).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));

/* ---------- Sincronización ---------- */
const guardarCopia = () => RED.guardarEstado({ D, S, META }).catch(console.error);
async function recibirCambios(r) {
  if (r.recargar) return cargarEstado();
  for (const t in r.cambios) for (const x of r.cambios[t]) {
    const i = D[t].findIndex((y) => y.id === x.id);
    if (i < 0) D[t].push(x); else D[t][i] = x;
  }
  META.rev = r.rev; META.epoca = r.epoca; S.licencia = r.licencia;
  await guardarCopia();
}
async function cargarEstado() {
  const e = await RED.get('estado');
  D = { ...VACIO(), ...e.cambios };
  S = { usuario: e.usuario, tienda: e.tienda, licencia: e.licencia, contacto: e.contacto };
  META = { rev: e.rev, epoca: e.epoca, pop: e.pop, equipo: e.equipo };
  await guardarCopia();
}
/* Envía las ventas hechas sin señal. Las que el servidor rechaza quedan a la vista con su motivo. */
let enviando = null;
const vaciarCola = () => (enviando ||= (async () => {
  let enviadas = 0;
  for (const x of cola.filter((y) => !y.error)) {
    try { await RED.post('op/vender', { opId: x.id, rev: 0, epoca: -1, datos: x.datos }); await RED.desencolar(x.id); enviadas++; }
    catch (e) { if (e.red || e.estado === 401 || e.estado >= 500) throw e; x.error = e.message; await RED.encolar(x); }
  }
  if (enviadas) await cargarEstado();
})().finally(async () => { cola = await RED.cola(); enviando = null; }));

async function op(nombre, datos = {}, { opId = opModal || id(), segundos } = {}) {
  if (cola.some((x) => !x.error)) await vaciarCola();
  const r = await RED.post('op/' + nombre, { opId, rev: META.rev, epoca: META.epoca, datos }, segundos);
  enLinea = true;
  await recibirCambios(r);
  return r.resultado;
}
const huella = () => [enLinea, cola.length, META.rev, META.epoca, JSON.stringify(lic())].join('|');
async function sincronizar() {
  if (!S || S.usuario.rol === 'super' || ocupado) return;
  const antes = huella();
  try {
    if (cola.some((x) => !x.error)) await vaciarCola();
    const r = await RED.get(`novedades?rev=${META.rev}&epoca=${META.epoca}`);
    if (ocupado || !S) return;
    await recibirCambios(r); enLinea = true;
  } catch (e) {
    if (e.estado === 401) return sesionTerminada();
    if (!e.red) return console.error(e);
    enLinea = false;
  }
  if (antes !== huella()) refrescar();
}
/* Actualiza la pantalla sin interrumpir a quien está escribiendo. */
function refrescar() {
  if (!lic()?.activa) { cerrarModal(); return pintar(); }
  if (document.body.classList.contains('cerrada')) return pintar();
  pintarNav(); pintarBanda();
  if ($('#modal').open) return;
  if (vista === 'vender' && $('#tarjetas') && activos().length) { pintarProductos(); if (!document.activeElement?.matches('[data-cant], #recibe')) pintarCarrito(); }
  else if (vista === 'inventario') { if (pestana === 'productos') pintarInventario(); }
  else if (!$('#vista').contains(document.activeElement) || !document.activeElement.matches('input,select,textarea')) pintar();
}
function sesionTerminada() { S = null; cerrarModal(); portada('entrar', 'Su sesión terminó. Ingrese otra vez.'); }

let relojAviso;
function aviso(texto, malo = false) {
  const el = $('#aviso');
  el.textContent = texto; el.className = malo ? 'ver malo' : 'ver';
  // Un <dialog> abierto tapa todo lo demás: el aviso se muda adentro para que se vea.
  ($('#modal').open ? $('#modal') : document.body).append(el);
  clearTimeout(relojAviso);
  relojAviso = setTimeout(() => { el.className = ''; }, malo ? 5000 : 2600);
}

/* ---------- Ventana emergente ---------- */
let alEnviar = null;
function modal(titulo, cuerpo, boton, enviar, ancho = '') {
  const m = $('#modal');
  document.body.append($('#aviso'));
  m.className = ancho;
  m.innerHTML = `<form novalidate><header><h2>${esc(titulo)}</h2><button type="button" class="cerrar" data-a="cerrarModal" aria-label="Cerrar">✕</button></header>
    <div class="cuerpo">${cuerpo}</div><p class="error" role="alert"></p>
    ${boton ? `<footer><button type="button" data-a="cerrarModal">Cancelar</button><button class="pri">${esc(boton)}</button></footer>` : ''}</form>`;
  alEnviar = enviar; opModal = id();
  if (!m.open) m.showModal();
  const primero = $('[autofocus]', m) || $('input:not([type=checkbox]),select', m);
  primero?.focus(); primero?.select?.();
}
const cerrarModal = () => { apagarCamara(); if ($('#modal').open) $('#modal').close(); };
const errorModal = (t) => { $('#modal .error').textContent = t; return false; };
function confirmar(titulo, texto, boton, f) { modal(titulo, `<p>${esc(texto)}</p>`, boton, f); }

const entrada = (nombre, etiqueta, valor = '', extra = '', ayuda = '') =>
  `<label>${etiqueta}<input name="${nombre}" value="${esc(valor)}" autocomplete="off" ${extra}>${ayuda ? `<small>${ayuda}</small>` : ''}</label>`;
const dinero = (nombre, etiqueta, centavos, extra = '', ayuda = '') => entrada(nombre, etiqueta, campo(centavos), 'inputmode="decimal" placeholder="0.00" ' + extra, ayuda);
const opciones = (pares, actual) => pares.map(([v, t]) => `<option value="${esc(v)}"${String(v) === String(actual) ? ' selected' : ''}>${esc(t)}</option>`).join('');

/* Lee un campo de dinero o cantidad; vacío cuenta como cero y lo mal escrito lanza un error claro. */
function leer(f, nombre, tipo, etiqueta) {
  const t = f[nombre].value.trim();
  if (!t) return 0;
  const v = tipo === 'q' ? N.aCentavos(t) : N.aCantidad(t);
  if (v === null) { f[nombre].focus(); throw new Error(`Revise «${etiqueta}»: escriba sólo números.`); }
  return v;
}

/* ---------- Navegación ---------- */
function pintarNav() {
  const bajos = puede('inventario') ? activos().filter((p) => p.stock <= p.minimo && p.minimo > 0).length : 0, l = lic();
  $('#nav').innerHTML = `<div class="marca"><img src="icons/icono.svg" alt="" width="34" height="34"><b>${esc(S.tienda ? ajustes().nombre : 'Cuadre')}</b></div>
    <div class="secciones">${secciones().map(([v, t]) => `<button data-a="ir" data-v="${v}"${v === vista ? ' aria-current="page"' : ''}>${icono(v)}<span>${t}</span>${v === 'comprar' && bajos ? `<i title="Productos por acabarse">${bajos}</i>` : ''}</button>`).join('')}</div>
    <p class="quien"><b>${esc(S.usuario.nombre)}</b><span>${l?.plan === 'demo' && esDueno() ? `Demo, ${l.dias === 1 ? 'queda 1 día' : `quedan ${l.dias} días`}` : ROLES[S.usuario.rol]}</span></p>`;
}
const fechaLarga = (ms) => new Date(ms).toLocaleDateString('es-GT', { day: 'numeric', month: 'long', year: 'numeric' });
/* Aviso de vencimiento y de conexión, arriba de todo. */
function pintarBanda() {
  const l = S && lic(), malas = cola.filter((x) => x.error).length, partes = [];
  if (l?.avisar) partes.push(`<div class="vence"><span>${l.plan === 'demo' ? 'La demo' : 'La licencia'} vence en <b>${plural(l.dias, 'día', 'días')}</b>, el ${fechaLarga(l.vence)}.${esDueno() ? '' : ' Avise al dueño.'}</span>${esDueno() && S.contacto ? '<button data-a="renovar">Renovar</button>' : ''}</div>`);
  if (S && !enLinea) partes.push(`<div class="sinred"><span>Sin conexión. Puede seguir vendiendo${cola.length ? `; ${plural(cola.length, 'venta', 'ventas')} por enviar` : ''}.</span></div>`);
  else if (S && malas) partes.push(`<div class="vence"><span>${plural(malas, 'venta no se pudo', 'ventas no se pudieron')} enviar.</span><button data-a="verCola">Revisar</button></div>`);
  $('#banda').innerHTML = partes.join('');
  document.documentElement.style.setProperty('--banda', $('#banda').offsetHeight + 'px');
}
function pintar() {
  document.documentElement.dataset.tema = ajustes().tema;
  document.body.classList.remove('fuera');
  const permitidas = secciones().map((x) => x[0]), l = lic(), cerrada = !!l && !l.activa;
  if (!permitidas.includes(vista)) vista = permitidas[0];
  document.body.classList.toggle('cerrada', cerrada);
  pintarNav(); pintarBanda();
  $('#vista').className = cerrada ? 'v-vencida' : 'v-' + vista;
  $('#vista').innerHTML = cerrada ? vistaVencida(l) : VISTAS[vista]();
  if (cerrada) return;
  if (vista === 'vender') { pintarProductos(); pintarCarrito(); }
  if (vista === 'inventario' && pestana === 'productos') pintarInventario();
  if (vista === 'tiendas') pintarTiendas();
  if (vista === 'admins') pintarUsuarios();
}
const enfocarBusqueda = () => { if (vista === 'vender' && matchMedia('(pointer:fine)').matches) $('#buscar')?.focus(); };
const cabeza = (titulo, acciones = '') => `<header class="cabeza"><h1>${titulo}</h1><div class="acciones">${acciones}</div></header>`;
const vacio = (titulo, texto, acciones = '') => `<div class="vacio"><h2>${titulo}</h2><p>${texto}</p>${acciones}</div>`;

/* ---------- Vistas ---------- */
const VISTAS = {
  vender() {
    if (!activos().length) return cabeza('Vender') + vacio('Empiece con su primer producto', puede('precios') ? 'Agregue lo que vende o cargue una tienda de ejemplo para probar sin riesgo.' : 'El dueño todavía no ha agregado productos.',
      puede('precios') ? `<div class="acciones centro"><button class="pri" data-a="editarProducto">Agregar producto</button>${esDueno() ? '<button data-a="demo">Probar con datos de ejemplo</button>' : ''}</div>` : '');
    return `<section class="mostrador">
      <div class="busqueda"><input id="buscar" type="search" placeholder="Escanee o escriba el producto" aria-label="Escanee o escriba el producto" autocomplete="off" enterkeyhint="done">
        ${'BarcodeDetector' in self ? '<button data-a="camara">Cámara</button>' : ''}<button data-a="ventaLibre">Sin código</button></div>
      <div class="cats" id="cats"></div><div class="tarjetas" id="tarjetas"></div>
      <p class="teclas"><kbd>F2</kbd> buscar <kbd>F4</kbd> recibir el dinero <kbd>F8</kbd> pausar · Escriba <kbd>3*pan</kbd> y <kbd>Enter</kbd> para vender 3</p>
    </section><aside id="carrito" aria-label="Venta actual"></aside>`;
  },

  inventario() {
    const editar = puede('precios');
    return cabeza('Inventario', pestana === 'productos' && editar ? `<button data-a="importarCSV">Importar</button><button data-a="exportarCSV">Exportar a Excel</button><button class="pri" data-a="editarProducto">Agregar producto</button>` : '') +
      `<div class="pestanas" role="tablist">${[['productos', 'Productos'], ['generar', 'Generar inventario']].map(([v, t]) => `<button role="tab" data-a="pestana" data-v="${v}" aria-selected="${v === pestana}">${t}</button>`).join('')}</div>` +
      (pestana === 'productos' ? `<div class="filtros"><input id="buscarInv" type="search" placeholder="Buscar producto" aria-label="Buscar producto" value="${esc(filtroInv.texto)}">
      <select id="soloInv" aria-label="Filtrar">${opciones([['', 'Todos'], ['bajo', 'Por acabarse'], ['vence', 'Por vencer'], ...(puede('costos') ? [['perdida', 'Sin ganancia']] : [])], filtroInv.solo)}</select></div><div id="listaInv"></div>` : vistaInforme());
  },

  comprar() {
    const s = N.sugerirCompras(D.productos, D.ventas, Date.now(), cubrir);
    const grupos = new Map();
    s.forEach((x) => { const k = x.p.proveedor || 'Sin proveedor'; grupos.set(k, [...(grupos.get(k) || []), x]); });
    return cabeza('Qué comprar', `<label class="enlinea">Para <select id="cubrir">${opciones([[3, '3 días'], [7, '1 semana'], [15, '15 días'], [30, '1 mes']], cubrir)}</select></label>`) +
      `<p class="intro">Calculado con lo que vendió en los últimos 30 días, lo que hay y el mínimo de cada producto.</p>` +
      (s.length ? (puede('costos') ? `<p class="suma">Pedido completo <b>${q(N.sumar(s, (x) => x.costo))}</b></p>` : '') + [...grupos].map(([prov, xs]) => `<section class="bloque"><header><h2>${esc(prov)}</h2><span>${puede('costos') ? q(N.sumar(xs, (x) => x.costo)) : ''}</span><button data-a="pedir" data-v="${esc(prov)}">Enviar pedido</button></header>
        <ul class="lista">${xs.map((x) => `<li><div><b>${esc(x.p.nombre)}</b><small>${x.p.stock <= 0 ? '<em class="mal">Agotado</em>' : x.diasRestantes === null ? `Hay ${num(x.p.stock)}, bajo el mínimo` : `Hay ${num(x.p.stock)}, ${x.diasRestantes < 1 ? '<em class="mal">se acaba hoy</em>' : 'alcanza ' + plural(Math.floor(x.diasRestantes), 'día', 'días')}`}</small></div>
          <div class="der"><b>${x.p.paquete > 1 ? plural(x.paquetes, 'paquete', 'paquetes') : num(x.cant)}</b><small>${[x.p.paquete > 1 ? num(x.cant) + ' unidades' : '', puede('costos') ? q(x.costo) : ''].filter(Boolean).join(' · ')}</small></div><button data-a="recibir" data-id="${esc(x.p.id)}">Recibir</button></li>`).join('')}</ul></section>`).join('')
        : vacio('No hace falta comprar', 'Lo que tiene alcanza para el tiempo elegido. Para registrar mercadería, abra el producto en Inventario.'));
  },

  fiado() {
    const cs = D.clientes.filter((c) => c.activo !== false).map((c) => ({ c, s: saldo(c.id) })).sort((a, b) => b.s - a.s || a.c.nombre.localeCompare(b.c.nombre, 'es'));
    return cabeza('Fiado', `<button class="pri" data-a="editarCliente">Agregar cliente</button>`) + (cs.length ?
      `<p class="suma">Le deben en total <b>${q(N.sumar(cs, (x) => Math.max(0, x.s)))}</b></p><ul class="lista">${cs.map(({ c, s }) => `<li><button class="plano" data-a="verCliente" data-id="${esc(c.id)}"><b>${esc(c.nombre)}</b><small>${c.limite ? 'Límite ' + q(c.limite) : 'Sin límite'}</small></button>
        <div class="der"><b class="${s > 0 ? 'mal' : ''}">${q(Math.abs(s))}</b><small>${s > 0 ? 'debe' : s < 0 ? 'a su favor' : 'al día'}</small></div><button data-a="abonar" data-id="${esc(c.id)}"${s > 0 ? '' : ' disabled'}>Abonar</button></li>`).join('')}</ul>`
      : vacio('El cuaderno de fiado, sin cuaderno', 'Agregue un cliente y sus deudas se sumarán solas al cobrar con Fiado.'));
  },

  caja() {
    const t = turnoAbierto(), dueno = puede('cajas'), otras = D.turnos.filter((x) => !x.cerrado && x !== t), cerrados = D.turnos.filter((x) => x.cerrado).sort((a, b) => b.cerrado - a.cerrado).slice(0, 40);
    const ms = t ? D.movs.filter((m) => m.turnoId === t.id).sort((a, b) => b.fecha - a.fecha) : [];
    const inicioHoy = new Date().setHours(0, 0, 0, 0);
    const recientes = D.ventas.filter((v) => (dueno ? v.fecha >= inicioHoy : t && v.turnoId === t.id)).sort((a, b) => b.fecha - a.fecha);
    const caja = (x, titulo) => `<section class="turno"><div><h2>${titulo}</h2><p>Desde ${fechaHora(x.abierto)}, con ${q(x.inicial)}. ${plural(D.ventas.filter((v) => v.turnoId === x.id && !v.anulada).length, 'venta', 'ventas')}.</p></div><button class="${x === t ? 'cobrar' : ''}" data-a="cuadrar" data-id="${esc(x.id)}">Hacer el cuadre</button></section>`;
    return cabeza(dueno ? 'Caja' : 'Mi caja', t ? `<button data-a="movimiento" data-v="entrada">Entrada de dinero</button><button data-a="movimiento" data-v="salida">Salida de dinero</button>` : '') +
      (t ? caja(t, dueno ? 'Su caja está abierta' : 'Caja abierta') : vacio('Su caja está cerrada', 'Ábrala con el dinero que tiene para dar cambio.', '<button class="pri" data-a="abrirCaja">Abrir caja</button>')) +
      otras.map((x) => caja(x, 'Caja de ' + esc(nombreDe(x.usuarioId)))).join('') +
      (ms.length ? `<section class="bloque"><header><h2>Movimientos</h2></header><ul class="lista">${ms.map((m) => `<li><div><b>${m.tipo === 'abono' ? 'Abono de ' + esc(cliente(m.clienteId)?.nombre || 'cliente') : m.tipo === 'entrada' ? 'Entrada' : esc(MOTIVOS[m.motivo] || 'Salida')}</b><small>${hora(m.fecha)}${m.nota ? ' · ' + esc(m.nota) : ''}${m.tipo === 'abono' && m.metodo !== 'efectivo' ? ' · transferencia' : ''}</small></div><b class="der">${m.tipo === 'salida' ? '−' : '+'}${q(m.monto)}</b></li>`).join('')}</ul></section>` : '') +
      (recientes.length ? `<section class="bloque"><header><h2>${dueno ? 'Ventas de hoy' : 'Mis ventas'}</h2></header><ul class="lista">${recientes.slice(0, 100).map(filaVenta).join('')}</ul></section>` : '') +
      (cerrados.length ? `<section class="bloque"><header><h2>Cuadres anteriores</h2></header><ul class="lista">${cerrados.map((x) => `<li><div><b>${fechaHora(x.cerrado)}${dueno ? ' · ' + esc(nombreDe(x.usuarioId)) : ''}</b><small>Contado ${q(x.contado)}${dueno && x.conteos > 1 ? ` · ${num(x.conteos)} conteos, el primero con ${q(x.primero)}` : ''}</small>${x.nota ? `<small>${x.diferencia ? 'Motivo: ' : ''}${esc(x.nota)}</small>` : ''}</div><div class="der">${sello(x.diferencia)}</div></li>`).join('')}</ul></section>` : '');
  },

  reportes() {
    const tabs = `<div class="pestanas" role="tablist">${[['ventas', 'Ventas y ganancias'], ['trazas', 'Trazabilidad']].map(([v, t]) => `<button role="tab" data-a="pestanaRep" data-v="${v}" aria-selected="${v === pestanaRep}">${t}</button>`).join('')}</div>`;
    if (pestanaRep === 'trazas') return cabeza('Reportes') + tabs + vistaTrazas();
    const [desde, hasta] = limites(), r = N.reporte(D.ventas, D.movs, desde, hasta);
    const barras = (pares, f) => { const max = Math.max(1, ...pares.map((p) => p[1])); return `<ul class="barras">${pares.map(([n, v]) => `<li><span>${esc(n)}</span><div><i style="width:${Math.max(0, v / max * 100).toFixed(1)}%"></i></div><b>${f(v)}</b></li>`).join('')}</ul>`; };
    const tops = [...r.productos.values()].sort((a, b) => b.ganancia - a.ganancia).slice(0, 8);
    const horas = r.horas.map((v, h) => [String(h).padStart(2, '0') + ':00', v]).filter((x) => x[1]);
    const vendidos = new Set(D.ventas.filter((v) => !v.anulada && v.fecha > Date.now() - 30 * N.DIA).flatMap((v) => v.items.map((i) => i.pid)));
    const quietos = activos().filter((p) => p.stock > 0 && !vendidos.has(p.id)).map((p) => [p, Math.round(p.stock * p.costo)]).sort((a, b) => b[1] - a[1]);
    const porCajero = new Map();
    D.ventas.forEach((v) => { if (!v.anulada && v.fecha >= desde && v.fecha <= hasta) { const k = nombreDe(v.usuarioId); porCajero.set(k, (porCajero.get(k) || 0) + v.total); } });
    const lista = D.ventas.filter((v) => v.fecha >= desde && v.fecha <= hasta).sort((a, b) => b.fecha - a.fecha);
    return cabeza('Reportes', `<label class="enlinea">Ver <select id="rango">${opciones([['hoy', 'Hoy'], ['7', 'Últimos 7 días'], ['30', 'Últimos 30 días'], ['mes', 'Este mes']], rango)}</select></label>`) + tabs +
      `<dl class="cifras"><div><dt>Vendido</dt><dd>${q(r.total)}</dd><small>${plural(r.tickets, 'venta', 'ventas')}${r.tickets ? ', ' + q(r.total / r.tickets) + ' cada una' : ''}</small></div>
        <div><dt>Ganancia</dt><dd>${q(r.ganancia - r.gastos)}</dd><small>${r.gastos ? 'Ya sin ' + q(r.gastos) + ' de gastos' : 'Venta menos costo'}</small></div>
        <div><dt>Fiado nuevo</dt><dd>${q(r.pagos.fiado)}</dd><small>Todavía sin cobrar</small></div></dl>` +
      (r.tickets ? `<div class="dos">${r.dias.size > 1 ? `<section class="bloque"><header><h2>Ventas por día</h2></header>${barras([...r.dias].sort().map(([d, v]) => [fecha(new Date(d + 'T12:00').getTime()), v]), q)}</section>` : ''}
        <section class="bloque"><header><h2>Ventas por hora</h2></header>${barras(horas, q)}</section>
        <section class="bloque"><header><h2>Lo que más ganancia deja</h2></header>${barras(tops.map((t) => [t.nombre, t.ganancia]), q)}</section>
        <section class="bloque"><header><h2>Cómo le pagaron</h2></header>${barras(METODOS.map(([k, n]) => [n, r.pagos[k]]), q)}</section>
        <section class="bloque"><header><h2>Quién vendió</h2></header>${barras([...porCajero].sort((a, b) => b[1] - a[1]), q)}</section></div>` : '') +
      (quietos.length ? `<section class="bloque"><header><h2>Dinero dormido</h2><span>${q(N.sumar(quietos, (x) => x[1]))}</span></header><p class="intro">Productos sin ventas en 30 días. Una oferta puede sacarlos.</p><ul class="lista">${quietos.slice(0, 10).map(([p, c]) => `<li><div><b>${esc(p.nombre)}</b><small>Hay ${num(p.stock)}</small></div><b class="der">${q(c)}</b></li>`).join('')}</ul></section>` : '') +
      `<section class="bloque"><header><h2>Ventas</h2>${lista.length ? '<button data-a="exportarVentas">Exportar a Excel</button>' : ''}</header>${lista.length ? `<ul class="lista">${lista.slice(0, 200).map(filaVenta).join('')}</ul>${lista.length > 200 ? '<p class="intro">Se muestran las 200 más recientes. Exporte para verlas todas.</p>' : ''}` : '<p class="intro">No hay ventas en estas fechas.</p>'}</section>`;
  },

  ajustes() {
    if (S.usuario.rol === 'super') return cabeza('Ajustes') + seccionPlataforma() + seccionCuenta();
    if (!esDueno()) return cabeza('Mi cuenta') + seccionCuenta();
    const a = ajustes(), l = lic();
    return cabeza('Ajustes') + `<form id="fAjustes" class="bloque formulario"><header><h2>Su tienda</h2></header>
      ${entrada('nombre', 'Nombre', a.nombre, 'maxlength="60"')}<div class="par">${entrada('telefono', 'Teléfono', a.telefono, 'inputmode="tel" maxlength="20"')}
      ${entrada('direccion', 'Dirección', a.direccion, 'maxlength="100"')}</div>
      ${entrada('correo', 'Correo para avisos de descuadre', a.correo, 'inputmode="email" autocapitalize="none" spellcheck="false" maxlength="250" placeholder="' + esc(S.usuario.usuario.includes('@') ? S.usuario.usuario : 'nombre@correo.com') + '"', 'Cuando una caja no cuadre, aquí llegan la diferencia y el motivo. Puede poner hasta 3, separados por coma')}
      <div class="par"><label>Papel del ticket<select name="papel">${opciones([[80, '80 mm'], [58, '58 mm']], a.papel)}</select></label>
      <label>Apariencia<select name="tema">${opciones([['auto', 'Como el dispositivo'], ['claro', 'Clara'], ['oscuro', 'Oscura']], a.tema)}</select></label></div>
      <button class="pri">Guardar ajustes</button></form>
      <section class="bloque"><header><h2>Usuarios</h2><button data-a="agregarUsuario">Agregar usuario</button></header><p class="intro">Cada persona entra con su propio usuario y ve sólo lo que necesita para su trabajo.</p>
        <ul class="lista">${META.equipo.map((x) => `<li class="${x.activo ? '' : 'anulada'}"><div><b>${esc(x.nombre)}</b><small>${esc(x.usuario)} · ${ROLES[x.rol]}${x.activo ? '' : ' · desactivado'}</small></div>${x.id === S.usuario.id ? '<small>Usted</small>' : `<button data-a="claveUsuario" data-id="${esc(x.id)}">Contraseña</button><button data-a="activarUsuario" data-id="${esc(x.id)}">${x.activo ? 'Desactivar' : 'Activar'}</button>`}</li>`).join('')}</ul></section>
      <section class="bloque"><header><h2>Licencia</h2></header><p>${l.plan === 'demo' ? 'Demo gratis' : 'Plan pagado'}. Quedan <b>${plural(l.dias, 'día', 'días')}</b>, hasta el ${fechaLarga(l.vence)}.</p>${S.contacto ? '<div class="acciones arriba"><button data-a="renovar">Renovar por WhatsApp</button></div>' : ''}</section>
      ${seccionCuenta()}
      <section class="bloque"><header><h2>Copia de sus datos</h2></header><p class="intro">Sus datos se guardan en el servidor. Puede descargar una copia cuando quiera; contiene datos de sus clientes, así que guárdela con cuidado.</p>
      <div class="acciones"><button data-a="respaldar">Descargar copia</button><button data-a="restaurar">Restaurar una copia</button></div></section>
      <section class="bloque"><header><h2>Empezar de cero</h2></header><p class="intro">Borra productos, ventas, clientes y cuadres. Los usuarios se conservan.</p><div class="acciones"><button class="peligro" data-a="borrarTodo">Borrar todos los datos</button></div></section>`;
  },
};

const folioDe = (v) => (v.folio ? '#' + num(v.folio) : 'Por enviar');
const filaVenta = (v) => `<li class="${v.anulada ? 'anulada' : ''}"><button class="plano" data-a="verVenta" data-id="${esc(v.id)}"><b>${folioDe(v)} · ${esc(v.items.map((i) => i.nombre).slice(0, 3).join(', '))}${v.items.length > 3 ? '…' : ''}</b><small>${fechaHora(v.fecha)} · ${puede('cajas') ? esc(nombreDe(v.usuarioId)) + ' · ' : ''}${v.anulada ? 'Anulada' : formas(v)}</small></button><b class="der">${q(v.total)}</b></li>`;
const sello = (d) => `<span class="sello ${d === 0 ? 'bien' : d < 0 ? 'mal' : 'sobra'}">${d === 0 ? 'Cuadró' : (d < 0 ? 'Faltó ' : 'Sobró ') + q(Math.abs(d))}</span>`;
const formas = (v) => METODOS.filter(([k]) => v.pagos[k]).map(([, n]) => n).join(' y ') || 'Sin cobro';
function limites() {
  const a = new Date(), hasta = Date.now(); a.setHours(0, 0, 0, 0);
  if (rango === 'mes') a.setDate(1); else if (rango !== 'hoy') a.setDate(a.getDate() - Number(rango) + 1);
  return [a.getTime(), hasta];
}

/* ---------- Vender ---------- */
function pintarProductos() {
  if (!$('#tarjetas')) return;
  const { texto } = N.separarCantidad(filtro.texto);
  let ps = activos().filter((p) => !filtro.cat || p.categoria === filtro.cat);
  if (texto) ps = N.buscar(ps, texto);
  else {
    ps.sort((a, b) => (META.pop[b.id] || 0) - (META.pop[a.id] || 0) || a.nombre.localeCompare(b.nombre, 'es'));
  }
  $('#cats').innerHTML = ['', ...categorias()].map((c) => `<button data-a="cat" data-v="${esc(c)}" aria-pressed="${c === filtro.cat}">${esc(c || 'Lo más vendido')}</button>`).join('');
  $('#tarjetas').innerHTML = ps.slice(0, 60).map((p) => `<button class="tarjeta${p.promoCant > 1 ? ' oferta' : ''}" data-a="agregar" data-id="${esc(p.id)}"><b>${esc(p.nombre)}</b><span class="precio">${precioHTML(p.precio)}</span>
    <small>${p.promoCant > 1 ? `<strong>${num(p.promoCant)} por ${q(p.promoPrecio).replace('.00', '')}</strong>` : ''}<span data-hay="${esc(p.id)}"></span></small></button>`).join('') || `<p class="vacio">No encontré «${esc(texto)}». Puede cobrarlo con el botón Sin código.</p>`;
  pintarExistencias();
}
/* Lo que queda en el estante, ya sin lo que está en esta venta. Al cobrar se descuenta del inventario. */
function pintarExistencias() {
  const enVenta = new Map(carrito.filter((l) => l.pid).map((l) => [l.pid, l.cant]));
  $$('[data-hay]').forEach((el) => {
    const p = producto(el.dataset.hay), hay = p ? N.redCant(p.stock - (enVenta.get(p.id) || 0)) : 0;
    el.textContent = hay <= 0 ? 'Agotado' : 'Hay ' + num(hay); el.className = hay <= 0 ? 'mal' : '';
  });
}
const importe = (l) => (l.pid ? N.precioLinea(producto(l.pid), l.cant) : Math.round(l.precio * l.cant));
const subtotal = () => N.sumar(carrito, importe);
const total = () => Math.max(0, subtotal() - descuento);

function pintarCarrito() {
  const el = $('#carrito');
  if (!el) return;
  carrito = carrito.filter((l) => !l.pid || producto(l.pid));
  descuento = Math.min(descuento, subtotal());
  if (!carrito.length) recibido = '';
  const enfocado = document.activeElement?.id === 'recibe', t = total();
  guardarCarrito();
  const filas = carrito.map((l, i) => {
    const p = l.pid && producto(l.pid), ahorro = p ? Math.round(p.precio * l.cant) - importe(l) : 0;
    return `<li><div class="nombre"><b>${esc(p ? p.nombre : l.nombre)}</b><small>${q(p ? p.precio : l.precio)}${ahorro ? ` <em class="bien">ahorra ${q(ahorro)}</em>` : ''}${p && l.cant > p.stock ? ` <em class="mal">sólo hay ${num(p.stock)}</em>` : ''}</small></div>
      <div class="cant"><button data-a="menos" data-i="${i}" aria-label="Quitar uno">−</button><input data-cant="${i}" value="${num(l.cant)}" inputmode="decimal" aria-label="Cantidad de ${esc(p ? p.nombre : l.nombre)}"><button data-a="mas" data-i="${i}" aria-label="Agregar uno">+</button></div>
      <b class="importe">${q(importe(l))}</b><button class="quitar" data-a="quitar" data-i="${i}" aria-label="Quitar ${esc(p ? p.nombre : l.nombre)}">✕</button></li>`;
  }).join('');
  el.innerHTML = `<div class="recibo"><header><h2>Venta</h2>${carrito.length ? `<span>${plural(carrito.length, 'producto', 'productos')}</span>` : ''}${pausadas.length ? `<button data-a="verPausadas">En pausa (${pausadas.length})</button>` : ''}</header>
    ${filas ? `<ul class="lineas">${filas}</ul><div class="extras"><button data-a="descuento">${descuento ? 'Descuento −' + q(descuento) : 'Descuento'}</button><button data-a="pausar">Pausar</button><button data-a="vaciar">Vaciar</button></div>` : '<p class="vacio">Escanee o toque un producto para empezar.</p>'}
    <div class="pie"><div class="total"><span>Total</span><output>${precioHTML(t)}</output></div>
      <div class="recibe"><label for="recibe">Recibe</label><input id="recibe" inputmode="decimal" autocomplete="off" placeholder="${campo(t) || '0.00'}" value="${esc(recibido)}"${carrito.length ? '' : ' disabled'}></div>
      ${carrito.length ? `<div class="billetes">${billetesPara(t).map((b) => `<button data-a="billete" data-v="${b}">${b === t ? 'Exacto' : q(b).replace('.00', '')}</button>`).join('')}</div>` : ''}
      <div id="cambio" aria-live="polite"></div>
      <button class="cobrar" data-a="cobrarEfectivo">Cobrar</button><button class="otra" data-a="cobrar"${carrito.length ? '' : ' disabled'}>Tarjeta, transferencia o fiado</button></div></div>`;
  pintarCambio(); pintarExistencias();
  if (enfocado) $('#recibe').focus();
}
const billetesPara = (t) => [...new Set([t, ...[500, 1000, 2000, 5000, 10000, 20000].map((b) => Math.ceil(t / b) * b)])].sort((a, b) => a - b).slice(0, 5);
const comoEntregar = (c) => N.desglose(c).map(([d, n]) => `${n} de ${d >= 100 ? 'Q' + d / 100 : d + ' ctvs'}`).join(', ');
/* Dice el cambio mientras se escribe lo recibido. Vacío significa pago exacto. */
function pintarCambio() {
  const t = total(), dado = recibido.trim() ? N.aCentavos(recibido) : t, dif = dado === null ? null : dado - t;
  const el = $('#cambio');
  el.className = dif === null || dif < 0 ? 'falta' : dif > 0 ? 'hay' : '';
  el.innerHTML = dif === null ? '<span>Escriba sólo números</span>' : `<span>${dif < 0 ? 'Faltan' : 'Cambio'}</span><output>${precioHTML(Math.abs(dif))}</output>${dif > 0 ? `<small>Entregue ${comoEntregar(dif)}</small>` : ''}`;
  $('.cobrar', $('#carrito')).disabled = !carrito.length || dif === null || dif < 0;
}
function agregar(pid, cant = 1) {
  const l = carrito.find((x) => x.pid === pid);
  if (l) l.cant = N.redCant(l.cant + cant); else carrito.push({ pid, cant });
  pintarCarrito();
  const li = $$('.lineas li')[carrito.findIndex((x) => x.pid === pid)];
  li?.classList.add('nueva'); li?.scrollIntoView({ block: 'nearest' });
}
/* Tono corto: agudo si encontró el producto, grave si no. */
let audio = null;
function tono(bien) {
  try {
    audio ||= new AudioContext(); audio.resume();
    const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime, dura = bien ? 0.09 : 0.35;
    o.type = bien ? 'sine' : 'square'; o.frequency.value = bien ? 1760 : 190;
    g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.001, t + dura);
    o.connect(g).connect(audio.destination); o.start(t); o.stop(t + dura);
  } catch { /* sin sonido no pasa nada */ }
}
/* El mismo código puede venir con un cero delante (UPC como EAN-13). */
const porCodigo = (c) => activos().find((p) => p.codigo && (p.codigo === c || p.codigo === '0' + c || '0' + p.codigo === c));
/* Llega un código del lector, sin importar la pantalla ni el campo donde estaba el cursor. */
function escaneado(codigo) {
  if (!S?.tienda || !lic()?.activa) return;
  if (ocupado) return void setTimeout(() => escaneado(codigo), 120); // está cobrando: espera su turno
  if ($('#modal').open) {
    if (!$('#modal .hecho')) { tono(false); return aviso('Termine o cierre esta ventana antes de escanear.', true); }
    cerrarModal(); // la venta anterior ya se cobró: empieza la siguiente
  }
  if (vista === 'inventario' && puede('inventario')) {
    pestana = 'productos'; filtroInv = { texto: codigo, solo: '' }; pintar(); tono(!!porCodigo(codigo));
    return;
  }
  if (!puede('vender')) return;
  if (vista !== 'vender') { vista = 'vender'; pintar(); scrollTo(0, 0); }
  leerCodigo(codigo, true);
}
function leerCodigo(valor, lector = false) {
  const { cant, texto } = lector ? { cant: 1, texto: valor } : N.separarCantidad(valor);
  if (!texto) return;
  const exacto = porCodigo(texto);
  // Un código desconocido nunca se "adivina": se ofrece registrarlo.
  if (!exacto && (lector || /^\d{6,}$/.test(texto))) { tono(false); limpiarBusqueda(); return puede('precios') ? A.editarProducto({}, { codigo: texto }) : aviso(`El código ${texto} no está registrado. Avise al encargado o use «Sin código».`, true); }
  const p = exacto || N.buscar(activos().filter((x) => !filtro.cat || x.categoria === filtro.cat), texto)[0];
  if (!p) return aviso('No encontré ese producto.', true);
  limpiarBusqueda(); agregar(p.id, cant); if (exacto) tono(true);
}
function limpiarBusqueda() { filtro.texto = ''; if ($('#buscar')) $('#buscar').value = ''; pintarProductos(); }

async function encenderCamara() {
  modal('Escanear con la cámara', '<video id="video" playsinline muted></video><p class="intro">Apunte al código de barras.</p>', null, null);
  try {
    const flujo = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    if (!$('#video')) return flujo.getTracks().forEach((t) => t.stop());
    camara = flujo;
    const v = $('#video'); v.srcObject = flujo; await v.play();
    const lector = new BarcodeDetector();
    while (camara === flujo) {
      const [c] = await lector.detect(v).catch(() => []);
      if (c && camara === flujo) { cerrarModal(); navigator.vibrate?.(60); return leerCodigo(c.rawValue); }
      await new Promise((r) => setTimeout(r, 150));
    }
  } catch { if ($('#video')) errorModal('No se pudo usar la cámara. Revise el permiso del navegador.'); }
}
function apagarCamara() { camara?.getTracks().forEach((t) => t.stop()); camara = null; }

/* ---------- Cobro ---------- */
const listoParaCobrar = (luego) => {
  if (!carrito.length) return false;
  if (!lic().activa) { pintar(); return false; }
  if (!turnoAbierto()) { A.abrirCaja(null, luego); return false; }
  return true;
};
async function cobrarEfectivo() {
  if (!listoParaCobrar(cobrarEfectivo)) return;
  const t = total(), dado = recibido.trim() ? N.aCentavos(recibido) : t;
  if (dado === null || dado < t) return $('#recibe')?.focus();
  await cobrar({ efectivo: dado });
}
/* Las demás formas de pago piden más datos, por eso van en una ventana. */
function abrirCobro() {
  if (!listoParaCobrar(abrirCobro)) return;
  const t = total(), cs = D.clientes.filter((c) => c.activo !== false).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  modal('Forma de pago', `<div class="total grande"><span>Total</span><output>${precioHTML(t)}</output></div>
    <div class="metodos" role="radiogroup" aria-label="Forma de pago">${[...METODOS.slice(1), ['mixto', 'Combinado']].map(([k, n], i) => `<label><input type="radio" name="metodo" value="${k}"${i ? '' : ' checked'}><span>${n}</span></label>`).join('')}</div>
    <div data-para="mixto" class="par">${METODOS.map(([k, n]) => dinero('m_' + k, n, 0)).join('')}</div>
    <div data-para="fiado"><label>Cliente<select name="cliente">${opciones([['', 'Elija un cliente'], ['nuevo', '+ Cliente nuevo'], ...cs.map((c) => [c.id, `${c.nombre} (${saldo(c.id) > 0 ? 'debe ' + q(saldo(c.id)) : 'al día'})`])], '')}</select></label>
      <div class="par" id="nuevoCliente" hidden>${entrada('cNombre', 'Nombre')}${entrada('cTel', 'WhatsApp', '', 'inputmode="tel"')}</div></div>
    <div id="pagoMixto" aria-live="polite"></div>`, 'Cobrar ' + q(t), (f) => terminarCobro(f, t));
  $('#modal form').addEventListener('input', actualizarCobro);
  actualizarCobro();
}
function leerPagos(f, t) {
  const m = f.metodo.value;
  return m === 'mixto' ? Object.fromEntries(METODOS.map(([k, n]) => [k, leer(f, 'm_' + k, 'q', n)])) : { [m]: t };
}
function actualizarCobro() {
  const f = $('#modal form'), t = total(), m = f.metodo.value;
  $('[data-para=mixto]', f).hidden = m !== 'mixto';
  $('[data-para=fiado]', f).hidden = !(m === 'fiado' || (m === 'mixto' && f.m_fiado.value.trim()));
  $('#nuevoCliente').hidden = f.cliente.value !== 'nuevo';
  errorModal('');
  let r; try { r = N.resolverPago(t, leerPagos(f, t)); } catch { r = null; }
  $('#pagoMixto').innerHTML = !r || m !== 'mixto' ? '' : r.falta ? `<p class="mal">Faltan ${q(r.falta)}</p>` : r.vuelto ? `<p>Cambio <b>${q(r.vuelto)}</b></p><small>Entregue ${comoEntregar(r.vuelto)}</small>` : '';
}
async function terminarCobro(f, t) {
  const pagado = leerPagos(f, t), quien = {};
  if (pagado.fiado) {
    if (f.cliente.value === 'nuevo') {
      if (!f.cNombre.value.trim()) return errorModal('Escriba el nombre del cliente.');
      quien.clienteNuevo = { nombre: f.cNombre.value.trim(), telefono: f.cTel.value.trim() };
    } else if (!cliente(f.cliente.value)) return errorModal('Elija a quién le fía.');
    else quien.clienteId = f.cliente.value;
  }
  return cobrar(pagado, quien);
}
async function cobrar(pagado, quien = {}) {
  const t = total(), r = N.resolverPago(t, pagado), ventaId = ventaActual;
  if (!r.ok) throw new Error(r.error);
  const d = { items: carrito.map((l) => (l.pid ? { pid: l.pid, cant: l.cant } : l)), descuento, total: t, pagos: pagado, ...quien };
  try { await op('vender', d, { opId: ventaId, segundos: 8 }); }
  catch (e) {
    if (e.codigo === 'cambio') { cerrarModal(); await cargarEstado(); pintar(); aviso(e.message, true); return false; }
    if (!e.red) throw e;
    await venderSinConexion(ventaId, d, r);
  }
  const v = D.ventas.find((x) => x.id === ventaId);
  carrito = []; descuento = 0; recibido = ''; ventaActual = id(); guardarCarrito(); limpiarBusqueda(); pintar();
  modal('Venta cobrada', `<div class="hecho"><p>${v.vuelto ? 'Entregue de cambio' : v.folio ? 'Venta #' + num(v.folio) : 'Total'}</p><strong>${precioHTML(v.vuelto || v.total)}</strong>${v.vuelto ? `<small>${comoEntregar(v.vuelto)}</small>` : ''}</div>${v.folio ? '' : '<p class="intro">Guardada en este dispositivo. Se enviará sola cuando vuelva la conexión.</p>'}<div class="acciones centro"><button type="button" data-a="imprimir" data-id="${esc(v.id)}">Imprimir ticket</button><button type="button" data-a="whatsapp" data-id="${esc(v.id)}">Enviar por WhatsApp</button></div>`, null, () => true);
  $('#modal form').insertAdjacentHTML('beforeend', '<footer><button class="pri" autofocus>Siguiente venta</button></footer>');
  $('#modal footer .pri').focus();
  return false;
}
/* Sin señal: se guarda con los precios que se cobraron y se refleja ya en pantalla. */
async function venderSinConexion(ventaId, d, r) {
  enLinea = false;
  const turnoId = turnoAbierto().id, ahora = Date.now();
  const items = carrito.map((l) => { const p = l.pid && producto(l.pid); return { pid: l.pid || null, nombre: p ? p.nombre : l.nombre, cant: l.cant, precio: p ? p.precio : l.precio, costo: p?.costo || 0, importe: importe(l) }; });
  await RED.encolar({ id: ventaId, datos: { ...d, items, sinConexion: true, fecha: ahora, turnoId } });
  cola = await RED.cola();
  for (const i of items) if (i.pid) { const p = producto(i.pid); p.stock = N.redCant(p.stock - i.cant); }
  let c = cliente(d.clienteId);
  if (d.clienteNuevo) D.clientes.push(c = { id: 'c-' + ventaId, ...d.clienteNuevo, limite: 0, saldo: 0, activo: true });
  if (c) c.saldo = (c.saldo || 0) + r.pagos.fiado;
  D.ventas.push({ id: ventaId, folio: 0, fecha: ahora, turnoId, usuarioId: S.usuario.id, items, subtotal: subtotal(), descuento, total: d.total, pagos: r.pagos, recibido: d.pagos.efectivo || 0, vuelto: r.vuelto, clienteId: c?.id || null, anulada: false });
  await guardarCopia();
}

/* ---------- Ticket y mensajes ---------- */
function textoTicket(v) {
  const a = ajustes();
  return [a.nombre, ...(v.anulada ? ['*VENTA ANULADA*'] : []), `Venta ${v.folio ? '#' + v.folio : ''} · ${fechaHora(v.fecha)}`, '', ...v.items.map((i) => `${num(i.cant)} × ${i.nombre}: ${q(i.importe)}`), '', ...(v.descuento ? ['Descuento: ' + q(v.descuento)] : []), 'Total: ' + q(v.total), 'Pago: ' + formas(v), '', '¡Gracias por su compra!'].join('\n');
}
function imprimir(v) {
  const a = ajustes(), fila = (x, y, c = '') => `<tr class="${c}"><td>${x}</td><td>${y}</td></tr>`;
  $('#ticket').className = '';
  $('#ticket').style.width = (a.papel === 58 ? 48 : 72) + 'mm';
  $('#ticket').innerHTML = `<h3>${esc(a.nombre)}</h3><p>${esc([a.direccion, a.telefono].filter(Boolean).join(' · '))}</p>${v.anulada ? '<h3>VENTA ANULADA</h3>' : ''}<p>Venta ${v.folio ? '#' + num(v.folio) : ''}<br>${fechaHora(v.fecha)}</p><table>${v.items.map((i) => fila(`${num(i.cant)} × ${esc(i.nombre)}`, q(i.importe))).join('')}
    ${v.descuento ? fila('Descuento', '−' + q(v.descuento), 'raya') : ''}${fila('TOTAL', q(v.total), 'raya fuerte')}${v.vuelto ? fila('Recibido', q(v.recibido)) + fila('Cambio', q(v.vuelto)) : ''}${fila('Pago', formas(v))}</table><p>¡Gracias por su compra!<br>Comprobante interno, no es factura.</p>`;
  window.print();
}
function whatsapp(telefono, texto) {
  let t = String(telefono || '').replace(/\D/g, '');
  if (t.length === 8) t = '502' + t;
  window.open(`https://wa.me/${t}?text=${encodeURIComponent(texto)}`, '_blank', 'noopener');
}
function descargar(nombre, contenido, tipo) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([contenido], { type: tipo })); a.download = nombre;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function elegirArchivo(tipos) {
  return new Promise((ok) => { const i = document.createElement('input'); i.type = 'file'; i.accept = tipos; i.onchange = () => ok(i.files[0]); i.click(); });
}

/* ---------- Inventario ---------- */
function pintarInventario() {
  const pronto = N.claveDia(Date.now() + 15 * N.DIA);
  let ps = filtroInv.texto ? N.buscar(activos(), filtroInv.texto) : activos().sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  if (filtroInv.solo === 'bajo') ps = ps.filter((p) => p.stock <= p.minimo);
  if (filtroInv.solo === 'vence') ps = ps.filter((p) => p.vence && p.vence <= pronto);
  if (filtroInv.solo === 'perdida') ps = ps.filter((p) => p.precio <= p.costo);
  const hoy = N.claveDia(Date.now());
  $('#listaInv').innerHTML = ps.length ? `<p class="suma">${plural(ps.length, 'producto', 'productos')}${puede('costos') ? `, invertido <b>${q(N.sumar(ps, (p) => Math.round(Math.max(0, p.stock) * p.costo)))}</b>` : ''}</p>
    <ul class="lista">${ps.slice(0, 300).map((p) => `<li><button class="plano" data-a="${puede('precios') ? 'editarProducto' : 'contarProducto'}" data-id="${esc(p.id)}"><b>${esc(p.nombre)}</b><small>${esc(p.categoria || 'Sin categoría')}${puede('costos') ? ' · gana ' + q(p.precio - p.costo) : ''}${p.vence && p.vence <= pronto ? ` · <em class="mal">${p.vence < hoy ? 'venció' : 'vence'} ${fecha(new Date(p.vence + 'T12:00').getTime())}</em>` : ''}</small></button>
      <div class="der"><b>${q(p.precio)}</b><small class="${p.stock <= p.minimo ? 'mal' : ''}">Hay ${num(p.stock)}</small></div><button data-a="recibir" data-id="${esc(p.id)}">Recibir</button></li>`).join('')}</ul>${ps.length > 300 ? '<p class="intro">Se muestran 300. Use el buscador para ver otros.</p>' : ''}`
    : vacio('Nada por aquí', activos().length ? 'Ningún producto coincide con la búsqueda.' : 'Agregue su primer producto o importe su lista desde Excel.');
}

/* ---------- Generar inventario ---------- */
const TIPOS_INV = { completo: ['Completo', 'Todos los productos'], con: ['Con movimiento', 'Lo que entró, salió o se ajustó'], sin: ['Sin movimiento', 'Lo que no se movió en esas fechas'] };
const filasInforme = () => informe.filas.filter((x) => (informe.tipo === 'completo' || (informe.tipo === 'con') === x.movimientos > 0) && (!informe.cat || x.categoria === informe.cat));
const fechaDia = (d) => new Date(d + 'T12:00').toLocaleDateString('es-GT', { day: 'numeric', month: 'short', year: 'numeric' });
function tablaInforme(xs, conteo) {
  const $$$ = puede('costos'), signo = (n) => (n > 0 ? '+' + num(n) : n ? num(n) : '0');
  return `<table class="informe"><thead><tr><th>Producto</th><th>Código</th><th class="n">Inicial</th><th class="n">Entradas</th><th class="n">Salidas</th><th class="n">Ajustes</th><th class="n">Final</th>${$$$ ? '<th class="n">Costo</th><th class="n">Valor</th>' : ''}${conteo ? '<th class="n">Conteo</th>' : ''}</tr></thead>
    <tbody>${xs.map((x) => `<tr><td>${esc(x.nombre)}</td><td>${esc(x.codigo)}</td><td class="n">${num(x.inicial)}</td><td class="n">${num(x.entradas)}</td><td class="n">${num(x.salidas)}</td><td class="n">${signo(x.ajustes)}</td><td class="n"><b>${num(x.final)}</b></td>${$$$ ? `<td class="n">${q(x.costo)}</td><td class="n">${q(x.valor)}</td>` : ''}${conteo ? '<td class="casilla"></td>' : ''}</tr>`).join('')}</tbody>
    <tfoot><tr><td colspan="3">${plural(xs.length, 'producto', 'productos')}</td><td class="n">${num(N.sumar(xs, (x) => x.entradas))}</td><td class="n">${num(N.sumar(xs, (x) => x.salidas))}</td><td class="n">${signo(N.redCant(N.sumar(xs, (x) => x.ajustes)))}</td><td class="n">${num(N.sumar(xs, (x) => x.final))}</td>${$$$ ? `<td></td><td class="n">${q(N.sumar(xs, (x) => x.valor))}</td>` : ''}${conteo ? '<td></td>' : ''}</tr></tfoot></table>`;
}
function vistaInforme() {
  if (!informe.desde) { const h = new Date(); informe.hasta = N.claveDia(h); informe.desde = N.claveDia(new Date(h.getFullYear(), h.getMonth(), 1)); }
  const xs = informe.filas && filasInforme();
  return `<form id="fInforme" class="generar"><div class="tipos" role="radiogroup" aria-label="Tipo de inventario">${Object.entries(TIPOS_INV).map(([k, [t, d]]) => `<label><input type="radio" name="tipo" value="${k}"${k === informe.tipo ? ' checked' : ''}><span><b>${t}</b><small>${d}</small></span></label>`).join('')}</div>
    <div class="fechas"><label>Desde<input type="date" name="desde" value="${informe.desde}" required></label><label>Hasta<input type="date" name="hasta" value="${informe.hasta}" required></label>
      <label>Categoría<select name="cat">${opciones([['', 'Todas'], ...categorias().map((c) => [c, c])], informe.cat)}</select></label><button class="pri">Generar inventario</button></div></form>
    ${!xs ? '' : `<section class="hoja"><header><div><h2>Inventario ${TIPOS_INV[informe.tipo][0].toLowerCase()}</h2><p>Del ${fechaDia(informe.desde)} al ${fechaDia(informe.hasta)}${informe.cat ? ' · ' + esc(informe.cat) : ''}</p></div>
      ${xs.length ? `<div class="acciones"><label class="check"><input type="checkbox" id="conConteo"${informe.conteo ? ' checked' : ''}> Columna para contar a mano</label><button data-a="inventarioCSV">Descargar para Excel</button><button data-a="imprimirInventario">Imprimir o guardar PDF</button></div>` : ''}</header>
      ${xs.length ? `<div class="desliza">${tablaInforme(xs, false)}</div>` : vacio('Ningún producto', informe.tipo === 'con' ? 'No hubo movimientos en esas fechas.' : informe.tipo === 'sin' ? 'Todos los productos se movieron en esas fechas.' : 'No hay productos en esta categoría.')}</section>`}`;
}
async function generarInforme(f) {
  Object.assign(informe, { tipo: f.tipo.value, desde: f.desde.value, hasta: f.hasta.value, cat: f.cat.value });
  if (!informe.desde || !informe.hasta || informe.desde > informe.hasta) return aviso('Revise las fechas: «Desde» va antes que «Hasta».', true);
  const a = new Date(informe.desde + 'T00:00').getTime(), b = new Date(informe.hasta + 'T23:59:59.999').getTime();
  informe.filas = await RED.get(`inventario?desde=${a}&hasta=${b}`);
  pintar();
}

/* ---------- Trazabilidad ---------- */
const consultaTrazas = (extra = {}) => RED.get('trazabilidad?' + new URLSearchParams({ desde: new Date(trazas.desde + 'T00:00').getTime(), hasta: new Date(trazas.hasta + 'T23:59:59.999').getTime(), usuario: trazas.usuario, tipo: trazas.tipo, texto: trazas.texto, ...extra }));
async function cargarTrazas(f) {
  if (f) Object.assign(trazas, { desde: f.desde.value, hasta: f.hasta.value, usuario: f.usuario.value, tipo: f.tipo.value, texto: f.texto.value.trim() });
  if (!trazas.desde) trazas.desde = trazas.hasta = N.claveDia(Date.now());
  if (!trazas.hasta || trazas.desde > trazas.hasta) return aviso('Revise las fechas: «Desde» va antes que «Hasta».', true);
  trazas.datos = await consultaTrazas(); pintar();
}
const filaTraza = (x) => `<tr><td class="cuando">${fechaHora(x.fecha)}</td><td>${esc(x.nombre)}</td><td><span class="tipo t-${esc(x.tipo)}">${esc(N.EVENTOS[x.tipo] || x.tipo)}</span></td><td class="detalle">${esc(x.detalle)}</td><td class="n ${x.monto < 0 ? 'mal' : ''}">${x.monto === null ? '' : x.tipo === 'cuadre' && !x.monto ? 'Cuadró' : (x.monto < 0 ? '−' : '') + q(Math.abs(x.monto))}</td></tr>`;
const tablaTrazas = (xs) => `<table class="informe trazas"><thead><tr><th>Cuándo</th><th>Quién</th><th>Qué</th><th>Detalle</th><th class="n">Monto</th></tr></thead><tbody>${xs.map(filaTraza).join('')}</tbody></table>`;
const periodoTrazas = () => `Del ${fechaDia(trazas.desde)} al ${fechaDia(trazas.hasta)}`;
function vistaTrazas() {
  const d = trazas.datos, suma = (...ts) => N.sumar(ts, (t) => d.total[t]?.monto || 0), cuantos = d ? N.sumar(Object.values(d.total), (x) => x.n) : 0;
  return `<form id="fTrazas" class="generar"><div class="fechas cinco"><label>Desde<input type="date" name="desde" value="${trazas.desde}" required></label><label>Hasta<input type="date" name="hasta" value="${trazas.hasta}" required></label>
      <label>Quién<select name="usuario">${opciones([['', 'Todos'], ...META.equipo.map((x) => [x.id, x.nombre])], trazas.usuario)}</select></label>
      <label>Qué<select name="tipo">${opciones([['', 'Todo'], ...Object.entries(N.EVENTOS)], trazas.tipo)}</select></label>
      <label>Buscar<input name="texto" type="search" placeholder="Producto, venta, motivo" value="${esc(trazas.texto)}"></label><button class="pri">Ver</button></div></form>
    ${!d ? '' : `<dl class="cifras"><div><dt>Ventas</dt><dd>${q(suma('venta', 'anulacion'))}</dd><small>Ya sin las anuladas</small></div><div><dt>Entradas de dinero</dt><dd>${q(suma('ingreso'))}</dd><small>Abonos y entradas a caja</small></div><div><dt>Salidas de dinero</dt><dd>${q(Math.abs(suma('egreso')))}</dd><small>Gastos, proveedores, retiros y devoluciones</small></div></dl>
    <section class="hoja"><header><div><h2>${plural(cuantos, 'registro', 'registros')}</h2><p>${periodoTrazas()}. Nadie puede cambiar ni borrar estos registros desde la app.</p></div>${cuantos ? '<div class="acciones"><button data-a="trazasCSV">Descargar para Excel</button><button data-a="imprimirTrazas">Imprimir o guardar PDF</button></div>' : ''}</header>
      ${d.filas.length ? `<div class="desliza">${tablaTrazas(d.filas)}</div>${d.hay ? '<div class="acciones centro arriba"><button data-a="masTrazas">Ver más</button></div>' : ''}` : vacio('Sin registros', 'No hay nada con esos filtros en estas fechas.')}</section>`}`;
}
/* Para descargar o imprimir se piden todas las páginas, no sólo lo que está a la vista. */
async function todasLasTrazas() {
  const xs = []; let d;
  do { d = await consultaTrazas({ max: 5000, ...(xs.length && { antes: xs.at(-1).id }) }); xs.push(...d.filas); } while (d.hay && xs.length < 50000);
  return xs;
}

/* ---------- Acciones ---------- */
const A = {
  pestanaRep(el) { pestanaRep = el.dataset.v; if (pestanaRep === 'trazas') return cargarTrazas(); pintar(); },
  async masTrazas() { const d = await consultaTrazas({ antes: trazas.datos.filas.at(-1).id }); trazas.datos.filas.push(...d.filas); trazas.datos.hay = d.hay; pintar(); },
  async trazasCSV() {
    const xs = await todasLasTrazas();
    descargar(`trazabilidad-${trazas.desde}-a-${trazas.hasta}.csv`, N.escribirCSV([['fecha', 'hora', 'quien', 'que', 'detalle', 'monto'], ...xs.map((x) => [N.claveDia(x.fecha), hora(x.fecha), x.nombre, N.EVENTOS[x.tipo] || x.tipo, x.detalle, x.monto === null ? '' : (x.monto / 100).toFixed(2)])]), 'text/csv');
  },
  async imprimirTrazas() {
    const xs = await todasLasTrazas(), t = $('#ticket');
    t.className = 'carta'; t.style.width = '';
    t.innerHTML = `<header><h1>${esc(ajustes().nombre)}</h1><h2>Trazabilidad</h2><p>${periodoTrazas()}. ${plural(xs.length, 'registro', 'registros')}. Generado el ${fechaHora(Date.now())} por ${esc(S.usuario.nombre)}.</p></header>${tablaTrazas(xs)}`;
    window.print();
  },
  pestana(el) { pestana = el.dataset.v; informe.filas = null; pintar(); },
  inventarioCSV() {
    const c = puede('costos');
    descargar(`inventario-${informe.tipo}-${informe.desde}-a-${informe.hasta}.csv`, N.escribirCSV([['codigo', 'producto', 'categoria', 'inicial', 'entradas', 'salidas', 'ajustes', 'final', ...(c ? ['costo', 'valor'] : [])],
      ...filasInforme().map((x) => [x.codigo, x.nombre, x.categoria, x.inicial, x.entradas, x.salidas, x.ajustes, x.final, ...(c ? [campo(x.costo), campo(x.valor)] : [])])]), 'text/csv');
  },
  imprimirInventario() {
    const t = $('#ticket');
    t.className = 'carta'; t.style.width = '';
    t.innerHTML = `<header><h1>${esc(ajustes().nombre)}</h1><h2>Inventario ${TIPOS_INV[informe.tipo][0].toLowerCase()}</h2><p>Del ${fechaDia(informe.desde)} al ${fechaDia(informe.hasta)}${informe.cat ? ' · ' + esc(informe.cat) : ''}. Generado el ${fechaHora(Date.now())} por ${esc(S.usuario.nombre)}.</p></header>${tablaInforme(filasInforme(), informe.conteo)}`;
    window.print();
  },
  contarProducto(el) {
    const p = producto(el.dataset.id);
    modal('Contar ' + p.nombre, `<p>El sistema tiene ${num(p.stock)}.</p><div class="par">${entrada('stock', 'Cuántos contó', '', 'inputmode="decimal"')}${entrada('nota', 'Motivo', '', 'maxlength="80" placeholder="Conteo, dañado…"')}</div><button type="button" data-a="historial" data-id="${esc(p.id)}">Historial de existencias</button>`, 'Guardar conteo', async (f) => {
      if (!f.stock.value.trim()) return errorModal('Escriba cuántos contó.');
      await op('conteo', { id: p.id, stock: leer(f, 'stock', 'n', 'Cuántos contó'), nota: f.nota.value }); pintar(); aviso('Conteo guardado.');
    });
  },
  ir(el) { vista = el.dataset.v; filtro = { texto: '', cat: '' }; pintar(); scrollTo(0, 0); enfocarBusqueda(); },
  cerrarModal,
  cat(el) { filtro.cat = el.dataset.v; pintarProductos(); },
  agregar(el) { agregar(el.dataset.id, N.separarCantidad(filtro.texto).cant); if (filtro.texto) limpiarBusqueda(); enfocarBusqueda(); },
  mas(el) { const l = carrito[el.dataset.i]; l.cant = N.redCant(l.cant + 1); pintarCarrito(); },
  menos(el) { const l = carrito[el.dataset.i]; l.cant = N.redCant(l.cant - 1); if (l.cant <= 0) carrito.splice(el.dataset.i, 1); pintarCarrito(); },
  quitar(el) { carrito.splice(el.dataset.i, 1); pintarCarrito(); },
  vaciar() { confirmar('Vaciar la venta', 'Se quitarán todos los productos de la venta actual.', 'Vaciar', () => { carrito = []; descuento = 0; pintarCarrito(); }); },
  camara: encenderCamara,
  cobrar: abrirCobro,
  cobrarEfectivo,
  billete(el) { recibido = campo(Number(el.dataset.v)); $('#recibe').value = recibido; pintarCambio(); $('.cobrar', $('#carrito')).focus(); },

  ventaLibre() {
    modal('Vender sin código', entrada('nombre', 'Qué es', '', 'placeholder="Varios"') + `<div class="par">${dinero('precio', 'Precio', 0)}${entrada('cant', 'Cantidad', '1', 'inputmode="decimal"')}</div>`, 'Agregar', (f) => {
      const precio = leer(f, 'precio', 'q', 'Precio'), cant = leer(f, 'cant', 'n', 'Cantidad');
      if (!precio || !cant) return errorModal('Escriba el precio y la cantidad.');
      carrito.push({ pid: null, nombre: f.nombre.value.trim() || 'Varios', precio, cant }); pintarCarrito();
    });
  },
  descuento() {
    modal('Descuento', dinero('d', 'Cuánto descontar', descuento, '', 'Subtotal ' + q(subtotal())), 'Aplicar', (f) => {
      const d = leer(f, 'd', 'q', 'Descuento');
      if (d > subtotal()) return errorModal('El descuento no puede ser mayor que la venta.');
      descuento = d; pintarCarrito();
    });
  },
  pausar() {
    if (!carrito.length) return;
    pausadas.push({ hora: Date.now(), carrito, descuento }); carrito = []; descuento = 0; pintarCarrito(); aviso('Venta en pausa.');
  },
  verPausadas() {
    modal('Ventas en pausa', `<ul class="lista">${pausadas.map((p, i) => `<li><div><b>${esc(p.carrito.map((l) => l.pid ? producto(l.pid)?.nombre : l.nombre).filter(Boolean).slice(0, 3).join(', '))}</b><small>${hora(p.hora)}</small></div><button type="button" data-a="retomar" data-i="${i}">Retomar</button></li>`).join('')}</ul>`, null, null);
  },
  retomar(el) {
    const [p] = pausadas.splice(el.dataset.i, 1);
    if (carrito.length) pausadas.push({ hora: Date.now(), carrito, descuento });
    carrito = p.carrito; descuento = p.descuento; recibido = ''; cerrarModal(); pintarCarrito();
  },

  /* Productos */
  editarProducto(el, nuevo = {}) {
    const p = producto(el?.dataset?.id) || { codigo: '', nombre: '', categoria: '', precio: 0, costo: 0, stock: 0, minimo: 0, paquete: 0, promoCant: 0, promoPrecio: 0, proveedor: '', vence: '', ...nuevo };
    const lista = (n, xs) => `<datalist id="${n}">${[...new Set(xs.filter(Boolean))].map((x) => `<option value="${esc(x)}">`).join('')}</datalist>`;
    modal(p.id ? 'Editar producto' : 'Agregar producto', `${nuevo.codigo ? '<p class="intro">Este código no está registrado. Complete los datos para venderlo.</p>' : ''}
      ${entrada('nombre', 'Nombre', p.nombre, 'autofocus maxlength="80"')}
      <div class="par">${dinero('precio', 'Precio de venta', p.precio)}${dinero('costo', 'Costo por unidad', p.costo)}</div>
      <div class="par">${entrada('stock', p.id ? 'Existencias (conteo real)' : 'Cuántos hay', p.id ? num(p.stock) : '', 'inputmode="text" placeholder="0"')}${entrada('minimo', 'Avisar cuando queden', p.minimo || '', 'inputmode="decimal" placeholder="0"')}</div>
      <div class="par">${entrada('codigo', 'Código de barras', p.codigo, 'inputmode="numeric" maxlength="40"', 'Opcional')}${entrada('categoria', 'Categoría', p.categoria, 'list="lc" maxlength="40"')}</div>
      <fieldset><legend>Promoción por cantidad</legend><div class="par">${entrada('promoCant', 'Al llevar', p.promoCant || '', 'inputmode="numeric" placeholder="3"')}${dinero('promoPrecio', 'Paga en total', p.promoPrecio, 'placeholder="5.00"')}</div></fieldset>
      <div class="par">${entrada('proveedor', 'Proveedor', p.proveedor, 'list="lp" maxlength="60"')}${entrada('paquete', 'Unidades por paquete', p.paquete > 1 ? p.paquete : '', 'inputmode="numeric" placeholder="24"')}</div>
      ${entrada('vence', 'Vence', p.vence, 'type="date"')}
      ${lista('lc', categorias())}${lista('lp', D.productos.map((x) => x.proveedor))}
      ${p.id ? `<button type="button" data-a="historial" data-id="${esc(p.id)}">Historial de existencias</button>` : ''}
      ${p.id ? `<button type="button" class="peligro" data-a="quitarProducto" data-id="${esc(p.id)}">Eliminar producto</button>` : ''}`, 'Guardar', async (f) => {
      const n = { id: p.id, nombre: f.nombre.value.trim(), codigo: f.codigo.value.trim(), categoria: f.categoria.value.trim(), proveedor: f.proveedor.value.trim(), vence: f.vence.value,
        precio: leer(f, 'precio', 'q', 'Precio'), costo: leer(f, 'costo', 'q', 'Costo'), minimo: leer(f, 'minimo', 'n', 'Avisar cuando queden'),
        promoCant: leer(f, 'promoCant', 'n', 'Al llevar'), promoPrecio: leer(f, 'promoPrecio', 'q', 'Paga en total'), paquete: leer(f, 'paquete', 'n', 'Unidades por paquete') };
      // Sólo se envía si se contó de nuevo, para no pisar ventas hechas mientras tanto.
      if (!p.id || f.stock.value.trim() !== num(p.stock)) n.stock = leer(f, 'stock', 'n', 'Existencias');
      if (!n.nombre) return errorModal('Escriba el nombre del producto.');
      if (!n.precio) return errorModal('Escriba el precio de venta.');
      const r = await op('producto', n);
      if (nuevo.codigo && vista === 'vender') agregar(r.id);
      pintar(); aviso(n.precio <= n.costo ? 'Guardado. Ojo: se vende sin ganancia.' : 'Producto guardado.');
    });
  },
  async historial(el) {
    const p = producto(el.dataset.id), h = await RED.get('historial?id=' + encodeURIComponent(p.id));
    modal('Historial de ' + p.nombre, h.length ? `<ul class="lista">${h.map((k) => `<li><div><b>${esc(k.tipo)} ${esc(k.nota)}</b><small>${fechaHora(k.fecha)} · ${esc(nombreDe(k.usuarioId))}</small></div><div class="der"><b>${k.cant > 0 ? '+' : ''}${num(k.cant)}</b><small>quedan ${num(k.queda)}</small></div></li>`).join('')}</ul>` : '<p>Todavía no hay movimientos.</p>', null, null);
  },
  quitarProducto(el) {
    const p = producto(el.dataset.id);
    confirmar('Eliminar producto', `«${p.nombre}» ya no aparecerá para vender. Sus ventas anteriores se conservan.`, 'Eliminar', async () => {
      await op('quitarProducto', { id: p.id }); carrito = carrito.filter((l) => l.pid !== p.id); guardarCarrito(); pintar();
    });
  },
  recibir(el) {
    const p = producto(el.dataset.id), paq = p.paquete > 1;
    modal('Recibir mercadería', `<p><b>${esc(p.nombre)}</b>. Hay ${num(p.stock)}.</p>
      <div class="par">${entrada('cant', 'Cuánto llegó', '', 'inputmode="decimal"')}<label>Contado en<select name="unidad">${opciones(paq ? [['paq', `Paquetes de ${num(p.paquete)}`], ['uni', 'Unidades']] : [['uni', 'Unidades']], '')}</select></label></div>
      ${dinero('costo', 'Cuánto pagó en total', 0, '', puede('costos') ? `Vacío usa el costo actual, ${q(p.costo)} por unidad` : 'Déjelo vacío si no lo sabe')}
      ${entrada('vence', 'Vence', p.vence, 'type="date"')}
      ${puede('vender') ? `<label class="check"><input type="checkbox" name="deCaja"${turnoAbierto() ? '' : ' disabled'}> Se pagó con dinero de la caja</label>` : ''}`, 'Recibir', async (f) => {
      const c = leer(f, 'cant', 'n', 'Cuánto llegó');
      if (!c) return errorModal('Escriba cuánto llegó.');
      const cant = N.redCant(f.unidad.value === 'paq' ? c * p.paquete : c), pagado = leer(f, 'costo', 'q', 'Cuánto pagó') || Math.round(cant * (p.costo || 0));
      if (f.deCaja?.checked && !pagado) return errorModal('Escriba cuánto pagó.');
      await op('recibir', { id: p.id, cant, pagado, vence: f.vence.value, deCaja: !!f.deCaja?.checked }); pintar();
      const n = producto(p.id);
      aviso(n.precio <= n.costo ? `Recibido. Ojo: el costo subió a ${q(n.costo)} y ya no deja ganancia.` : `Recibido. Ahora hay ${num(n.stock)}.`, n.precio <= n.costo);
    });
  },
  pedir(el) {
    const xs = N.sugerirCompras(D.productos, D.ventas, Date.now(), cubrir).filter((x) => (x.p.proveedor || 'Sin proveedor') === el.dataset.v);
    whatsapp('', `Buen día, quisiera hacer este pedido para ${ajustes().nombre}:\n\n` + xs.map((x) => `• ${x.p.nombre}: ${x.p.paquete > 1 ? `${plural(x.paquetes, 'paquete', 'paquetes')} de ${num(x.p.paquete)}` : num(x.cant)}`).join('\n'));
  },
  exportarCSV() {
    descargar('inventario.csv', N.escribirCSV([['codigo', 'nombre', 'categoria', 'precio', 'costo', 'existencias', 'minimo', 'proveedor', 'paquete', 'promo_cantidad', 'promo_precio', 'vence'],
      ...activos().map((p) => [p.codigo, p.nombre, p.categoria, campo(p.precio), campo(p.costo), num(p.stock), num(p.minimo), p.proveedor, p.paquete || '', p.promoCant || '', campo(p.promoPrecio), p.vence])]), 'text/csv');
  },
  importarCSV() {
    modal('Importar productos', '<p>Use un archivo CSV con la primera fila de títulos. Sólo <b>nombre</b> y <b>precio</b> son obligatorios; también lee codigo, categoria, costo, existencias, minimo, proveedor, paquete, promo_cantidad, promo_precio y vence.</p><p>En Excel: Guardar como, «CSV UTF-8». Si un código o nombre ya existe, se actualiza.</p>', 'Elegir archivo', async () => {
      const a = await elegirArchivo('.csv,text/csv'); if (!a) return false;
      const [tit, ...filas] = N.leerCSV(await a.text()), cols = (tit || []).map(N.normalizar);
      if (!cols.includes('nombre') || !cols.includes('precio')) return errorModal('El archivo necesita las columnas nombre y precio.');
      const listas = []; let malas = 0;
      for (const fila of filas) {
        const de = (c) => { const i = cols.indexOf(c); return i < 0 ? undefined : (fila[i] || '').trim(); };
        const x = { nombre: de('nombre'), precio: N.aCentavos(de('precio')), codigo: de('codigo') || undefined, categoria: de('categoria'), proveedor: de('proveedor') };
        if (!x.nombre || !x.precio) { malas++; continue; }
        for (const [c, k, f] of [['costo', 'costo', N.aCentavos], ['existencias', 'stock', N.aCantidad], ['minimo', 'minimo', N.aCantidad], ['paquete', 'paquete', N.aCantidad], ['promo_cantidad', 'promoCant', N.aCantidad], ['promo_precio', 'promoPrecio', N.aCentavos]]) { const v = f(de(c)); if (v !== null) x[k] = v; }
        if (de('vence')) x.vence = de('vence');
        listas.push(x);
      }
      if (!listas.length) return errorModal('Ninguna fila tiene nombre y precio.');
      const { n } = await op('importar', { filas: listas }, { segundos: 60 }); pintar();
      aviso(`${plural(n, 'producto importado', 'productos importados')}.${malas ? ` Se omitieron ${plural(malas, 'fila', 'filas')} sin nombre o precio.` : ''}`, !!malas);
    });
  },

  /* Fiado */
  editarCliente(el) {
    const c = cliente(el?.dataset?.id) || { nombre: '', telefono: '', limite: 0 };
    modal(c.id ? 'Editar cliente' : 'Agregar cliente', entrada('nombre', 'Nombre', c.nombre, 'maxlength="60"') + `<div class="par">${entrada('telefono', 'WhatsApp', c.telefono, 'inputmode="tel" maxlength="20"')}${puede('clientes') ? dinero('limite', 'Límite de fiado', c.limite, '', 'Vacío es sin límite') : ''}</div>`, 'Guardar', async (f) => {
      if (!f.nombre.value.trim()) return errorModal('Escriba el nombre.');
      await op('cliente', { id: c.id, nombre: f.nombre.value.trim(), telefono: f.telefono.value.trim(), limite: f.limite ? leer(f, 'limite', 'q', 'Límite') : 0 }); pintar();
    });
  },
  async verCliente(el) {
    const c = cliente(el.dataset.id), s = saldo(c.id);
    const h = await RED.get('cliente?id=' + encodeURIComponent(c.id));
    modal(c.nombre, `<div class="total grande"><span>${s < 0 ? 'A su favor' : 'Debe'}</span><output>${q(Math.abs(s))}</output></div><div class="acciones">${s > 0 ? `<button type="button" data-a="recordar" data-id="${esc(c.id)}">Recordar por WhatsApp</button>` : ''}${puede('clientes') ? `<button type="button" data-a="editarCliente" data-id="${esc(c.id)}">Editar</button>` : ''}${s === 0 && puede('clientes') ? `<button type="button" class="peligro" data-a="quitarCliente" data-id="${esc(c.id)}">Eliminar</button>` : ''}</div>
      ${h.length ? `<ul class="lista">${h.map((x) => `<li><div><b>${esc(x.texto)}</b><small>${fechaHora(x.fecha)}</small></div><b class="der ${x.monto < 0 ? 'bien' : ''}">${q(x.monto)}</b></li>`).join('')}</ul>` : '<p class="intro">Todavía no tiene compras fiadas.</p>'}`, null, null);
  },
  quitarCliente(el) { const c = cliente(el.dataset.id); confirmar('Eliminar cliente', `«${c.nombre}» ya no aparecerá en Fiado.`, 'Eliminar', async () => { await op('quitarCliente', { id: c.id }); pintar(); }); },
  recordar(el) { const c = cliente(el.dataset.id); whatsapp(c.telefono, `Hola ${c.nombre}, le saludamos de ${ajustes().nombre}. Su saldo pendiente es de ${q(saldo(c.id))}. ¡Gracias por su preferencia!`); },
  abonar(el) {
    if (!turnoAbierto()) return A.abrirCaja(null, () => A.abonar(el));
    const c = cliente(el.dataset.id), s = saldo(c.id);
    modal('Abono de ' + c.nombre, dinero('monto', 'Cuánto abona', 0, '', 'Debe ' + q(s)) + `<label>Forma de pago<select name="metodo">${opciones([['efectivo', 'Efectivo'], ['transferencia', 'Transferencia']], '')}</select></label>`, 'Registrar abono', async (f) => {
      const monto = leer(f, 'monto', 'q', 'Cuánto abona');
      if (!monto) return errorModal('Escriba cuánto abona.');
      if (monto > s) return errorModal('El abono es mayor que la deuda de ' + q(s) + '.');
      await op('abonar', { id: c.id, monto, metodo: f.metodo.value });
      pintar(); aviso(`Abono registrado. Queda debiendo ${q(s - monto)}.`);
    });
  },

  /* Caja */
  abrirCaja(_, luego) {
    const ultimo = D.turnos.filter((t) => t.cerrado && t.usuarioId === S.usuario.id).sort((a, b) => b.cerrado - a.cerrado)[0];
    modal('Abrir caja', dinero('inicial', 'Dinero para dar cambio', ultimo?.fondo || 0, '', 'Cuente lo que hay en la caja antes de vender'), 'Abrir caja', async (f) => {
      await op('abrirCaja', { inicial: leer(f, 'inicial', 'q', 'Dinero para dar cambio') });
      pintar();
      if (typeof luego === 'function') { luego(); return false; }
    });
  },
  movimiento(el) {
    const tipo = el.dataset.v, sale = tipo === 'salida';
    modal(sale ? 'Salida de dinero' : 'Entrada de dinero', dinero('monto', 'Cuánto', 0) + (sale ? `<label>Motivo<select name="motivo">${opciones(Object.entries(MOTIVOS), 'gasto')}</select><small>Sólo los gastos se restan de la ganancia</small></label>` : '') + entrada('nota', 'Detalle', '', 'maxlength="80"'), 'Registrar', async (f) => {
      const monto = leer(f, 'monto', 'q', 'Cuánto');
      if (!monto) return errorModal('Escriba cuánto dinero.');
      await op('movimiento', { tipo, motivo: f.motivo?.value, monto, nota: f.nota.value.trim() }); pintar();
    });
  },
  cuadrar(el, previo = {}) {
    const t = D.turnos.find((x) => x.id === el.dataset.id), malas = cola.filter((x) => x.error).length;
    modal(t.usuarioId === S.usuario.id ? 'Cuente el dinero' : 'Caja de ' + nombreDe(t.usuarioId), `<p class="intro">Escriba cuántos billetes y monedas hay. Lo que debería haber se muestra después, para que el conteo sea honesto.</p>${malas ? `<p class="nota">Hay ${plural(malas, 'venta', 'ventas')} sin enviar al servidor. No se ${malas === 1 ? 'contará' : 'contarán'} en este cuadre.</p>` : ''}
      <div class="conteo">${N.DENOMINACIONES.map((d) => `<label><span>${d >= 100 ? 'Q' + d / 100 : d + ' ctvs'}</span><input name="d${d}" inputmode="numeric" placeholder="0" value="${esc(previo[d] || '')}" autocomplete="off"><output data-d="${d}">Q0.00</output></label>`).join('')}</div>
      <div class="total"><span>Contado</span><output id="contado">Q0.00</output></div>`, 'Ver resultado', async (f) => {
      const c = {};
      for (const d of N.DENOMINACIONES) {
        const n = leer(f, 'd' + d, 'n', 'Cantidad');
        if (!Number.isInteger(n)) return errorModal('Los billetes y monedas se cuentan enteros.');
        if (n) c[d] = n;
      }
      resultadoCuadre(t, c, await op('contar', { turnoId: t.id, conteo: c }, { opId: id() })); return false;
    }, 'ancho');
    const sumar = () => { const f = $('#modal form'); let s = 0; N.DENOMINACIONES.forEach((d) => { const v = (N.aCantidad(f['d' + d].value) || 0) * d; s += v; $(`[data-d="${d}"]`, f).textContent = q(v); }); $('#contado').textContent = q(s); };
    $('#modal form').addEventListener('input', sumar); sumar();
  },

  /* Ventas */
  verVenta(el) {
    const v = D.ventas.find((x) => x.id === el.dataset.id);
    modal(v.folio ? 'Venta #' + v.folio : 'Venta por enviar', `<p class="intro">${fechaHora(v.fecha)} · ${esc(nombreDe(v.usuarioId))} · ${v.anulada ? 'Anulada' : formas(v)}${v.clienteId ? ' · ' + esc(cliente(v.clienteId)?.nombre) : ''}</p><ul class="lista">${v.items.map((i) => `<li><div><b>${esc(i.nombre)}</b><small>${num(i.cant)} × ${q(i.precio)}</small></div><b class="der">${q(i.importe)}</b></li>`).join('')}</ul>
      ${v.descuento ? `<p>Descuento <b>${q(v.descuento)}</b></p>` : ''}<div class="total"><span>Total</span><output>${q(v.total)}</output></div><div class="acciones"><button type="button" data-a="imprimir" data-id="${esc(v.id)}">Imprimir</button><button type="button" data-a="whatsapp" data-id="${esc(v.id)}">WhatsApp</button>${v.anulada || !v.folio || !puede('anular') ? '' : `<button type="button" class="peligro" data-a="anular" data-id="${esc(v.id)}">Anular venta</button>`}</div>`, null, null);
  },
  anular(el) {
    const v = D.ventas.find((x) => x.id === el.dataset.id), t = turnoAbierto(), suya = D.turnos.find((x) => x.id === v.turnoId && !x.cerrado);
    // Si la venta es de una caja ya cerrada, ese cuadre no se toca: el reembolso sale de la caja actual.
    if (v.pagos.efectivo && !t && !suya) return errorModal('Abra su caja para devolver el efectivo de esta venta.');
    confirmar('Anular venta #' + v.folio, `Los productos vuelven al inventario.${v.pagos.efectivo ? ` Devuelva ${q(v.pagos.efectivo)} de ${suya && suya !== t ? 'la caja de ' + nombreDe(suya.usuarioId) : 'su caja'}.` : ''}${v.pagos.fiado ? ` Se descuentan ${q(v.pagos.fiado)} de la deuda.` : ''}`, 'Anular venta', async () => {
      await op('anular', { id: v.id }); pintar(); aviso('Venta anulada.');
    });
  },
  imprimir(el) { imprimir(D.ventas.find((v) => v.id === el.dataset.id)); },
  whatsapp(el) { const v = D.ventas.find((x) => x.id === el.dataset.id); whatsapp(cliente(v.clienteId)?.telefono, textoTicket(v)); },
  exportarVentas() {
    const [a, b] = limites();
    descargar('ventas.csv', N.escribirCSV([['venta', 'fecha', 'hora', 'producto', 'cantidad', 'precio', 'importe', 'descuento_venta', 'total_venta', 'pago', 'estado'],
      ...D.ventas.filter((v) => v.fecha >= a && v.fecha <= b).flatMap((v) => v.items.map((i) => [v.folio, N.claveDia(v.fecha), hora(v.fecha), i.nombre, num(i.cant), campo(i.precio), campo(i.importe), campo(v.descuento), campo(v.total), formas(v), v.anulada ? 'anulada' : 'cobrada']))]), 'text/csv');
  },

  /* Datos */
  async demo() {
    await op('demo', {}, { opId: id() }); await cargarEstado(); pintar(); aviso('Listo. Puede borrar los ejemplos en Ajustes.');
  },
  async respaldar() {
    descargar(`cuadre-${N.claveDia(Date.now())}.json`, JSON.stringify(await RED.pedir('GET', 'copia', undefined, 120)), 'application/json');
    aviso('Copia descargada.');
  },
  async restaurar() {
    const a = await elegirArchivo('.json,application/json'); if (!a) return;
    let c; try { c = JSON.parse(await a.text()); } catch { c = null; }
    if (c?.app !== 'cuadre' || !c.datos?.productos || !c.datos?.ventas) return aviso('Ese archivo no es una copia de Cuadre.', true);
    confirmar('Restaurar copia', `La copia es del ${fechaHora(c.fecha)} y tiene ${plural(c.datos.productos.length, 'producto', 'productos')} y ${plural(c.datos.ventas.length, 'venta', 'ventas')}. Reemplazará todo lo que hay ahora.`, 'Reemplazar todo', async () => {
      await op('restaurar', { copia: c }, { segundos: 180 }); limpiarVenta(); pintar(); aviso('Copia restaurada.');
    });
  },
  borrarTodo() {
    modal('Borrar todos los datos', `<p>Esto no se puede deshacer. Descargue una copia antes si tiene dudas.</p>${entrada('ok', 'Escriba BORRAR para confirmar')}`, 'Borrar todo', async (f) => {
      await op('borrar', { confirmar: f.ok.value.trim().toUpperCase() }); limpiarVenta(); vista = 'vender'; pintar();
    });
  },
};

const limpiarVenta = () => { carrito = []; pausadas = []; descuento = 0; guardarCarrito(); };

function resultadoCuadre(t, conteo, { resumen: r, contado, diferencia: dif, pistas }) {
  const fila = (n, v) => `<li><span>${n}</span><b>${q(v)}</b></li>`;
  modal('Resultado del cuadre', `<div class="resultado ${dif === 0 ? 'bien' : dif < 0 ? 'mal' : 'sobra'}"><p>${dif === 0 ? 'La caja' : dif < 0 ? 'Faltan' : 'Sobran'}</p><strong>${dif === 0 ? 'cuadra' : q(Math.abs(dif))}</strong></div>
    <ul class="cuenta">${fila('Al abrir', r.inicial)}${fila('Ventas en efectivo', r.ventasEfectivo)}${r.abonos ? fila('Abonos de fiado', r.abonos) : ''}${r.entradas ? fila('Entradas', r.entradas) : ''}${r.salidas ? fila('Salidas', -r.salidas) : ''}<li class="fuerte"><span>Debería haber</span><b>${q(r.esperado)}</b></li><li class="fuerte"><span>Contado</span><b>${q(contado)}</b></li></ul>
    ${pistas.length ? `<section class="pistas"><h3>Dónde buscar</h3><ol>${pistas.slice(0, 6).map((p) => `<li>${esc(p.texto)}${p.fecha ? ` <small>${hora(p.fecha)}</small>` : ''}</li>`).join('')}</ol></section>` : ''}
    ${r.tarjeta || r.transferencia ? `<p class="intro">Fuera de la caja: tarjeta ${q(r.tarjeta)}, transferencia ${q(r.transferencia)}.</p>` : ''}
    ${dif ? `<label class="explique">Explique por qué ${dif < 0 ? 'falta' : 'sobra'} dinero<textarea name="nota" rows="3" maxlength="300" required></textarea><small>Se guarda con el cuadre y se envía por correo al dueño.</small></label>` : ''}
    <button type="button" data-a="recontar">Volver a contar</button>
    <div class="par">${dinero('fondo', 'Deja para mañana', Math.min(t.inicial, contado))}${dif ? '' : entrada('nota', 'Nota', '', 'maxlength="300"')}</div>`, 'Cerrar caja', async (f) => {
    const fondo = leer(f, 'fondo', 'q', 'Deja para mañana');
    if (fondo > contado) return errorModal('No puede dejar más de lo contado.');
    if (dif && f.nota.value.trim().length < N.MOTIVO_MIN) { f.nota.focus(); return errorModal('Escriba una explicación para poder cerrar la caja.'); }
    const x = await op('cerrarCaja', { turnoId: t.id, conteo, diferencia: dif, fondo, nota: f.nota.value.trim() });
    pintar(); aviso(`Caja cerrada. Retire ${q(contado - fondo)}.${!dif ? '' : x.correo === 'enviando' ? ' El aviso va por correo al dueño.' : ' El motivo quedó guardado, pero no hay correo configurado para avisar.'}`);
  }, 'ancho');
  A.recontar = () => A.cuadrar({ dataset: { id: t.id } }, conteo);
}

/* ---------- Eventos ---------- */
async function correr(f) {
  if (ocupado) return; // evita cobrar dos veces con un doble toque
  ocupado = true; document.body.classList.add('ocupado');
  try { return await f(); }
  catch (e) {
    if (e.estado === 401 && S) { sesionTerminada(); return false; }
    if (e.codigo === 'licencia') { cerrarModal(); await cargarEstado().catch(console.error); pintar(); return false; }
    if (e.red && S?.tienda) { enLinea = false; pintarBanda(); }
    if ($('#modal').open) errorModal(e.message); else aviso(e.message || 'Algo salió mal.', true); return false; }
  finally { ocupado = false; document.body.classList.remove('ocupado'); }
}
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-a]');
  if (!el || el.disabled) return;
  const f = A[el.dataset.a];
  // La cámara y los selectores de archivo esperan a la persona: no deben bloquear lo demás.
  if (['camara', 'restaurar', 'cerrarModal'].includes(el.dataset.a)) Promise.resolve(f(el)).catch((x) => aviso(x.message, true));
  else correr(() => f(el));
});
$('#modal').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target, enviar = alEnviar;
  if (!enviar) return cerrarModal();
  const tarea = async () => { if (await enviar(f) !== false) { cerrarModal(); enfocarBusqueda(); } };
  if (f.querySelector('h2').textContent === 'Importar productos') tarea().catch((x) => errorModal(x.message));
  else correr(tarea);
});
$('#modal').addEventListener('close', () => { apagarCamara(); document.body.append($('#aviso')); });
document.addEventListener('submit', (e) => {
  const f = e.target;
  if (f.closest('#modal')) return;
  e.preventDefault();
  if (f.id === 'fAjustes') correr(async () => { await op('ajustes', { nombre: f.nombre.value, telefono: f.telefono.value, correo: f.correo.value, direccion: f.direccion.value, papel: Number(f.papel.value), tema: f.tema.value }, { opId: id() }); pintar(); aviso('Ajustes guardados.'); });
  if (f.id === 'fTrazas') correr(() => cargarTrazas(f));
  if (f.id === 'fInforme') correr(() => generarInforme(f));
  if (f.id === 'fPortada') correr(() => enviarPortada(f));
});
document.addEventListener('input', (e) => {
  if (e.target.id === 'recibe') { recibido = e.target.value; pintarCambio(); }
  if (e.target.id === 'buscarUsuario') { filtroUsuario = e.target.value; pintarUsuarios(); }
  if (e.target.id === 'buscar') { filtro.texto = e.target.value; pintarProductos(); }
  if (e.target.id === 'buscarTienda') { filtroTienda = e.target.value; pintarTiendas(); }
  if (e.target.id === 'buscarInv') { filtroInv.texto = e.target.value; pintarInventario(); }
});
document.addEventListener('change', (e) => {
  const el = e.target;
  if (el.id === 'soloInv') { filtroInv.solo = el.value; pintarInventario(); }
  if (el.id === 'conConteo') informe.conteo = el.checked;
  if (el.id === 'verTiendas') { soloTiendas = el.value; pintarTiendas(); }
  if (el.id === 'cubrir') { cubrir = Number(el.value); pintar(); }
  if (el.id === 'rango') { rango = el.value; pintar(); }
  if (el.dataset.cant !== undefined) {
    const n = N.aCantidad(el.value);
    if (n === null) aviso('Escriba una cantidad válida.', true); else if (n === 0) carrito.splice(el.dataset.cant, 1); else carrito[el.dataset.cant].cant = n;
    pintarCarrito();
  }
});
/* El lector escribe como un teclado, pero mucho más rápido que una persona. Se reconoce por la velocidad
   y se devuelve el campo a como estaba, para que un código no termine como dinero recibido. */
const rafaga = { texto: '', hora: 0, campo: null, valor: '' };
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const ahora = e.timeStamp, seguida = ahora - rafaga.hora < 60;
  if (e.key.length === 1) {
    if (!seguida) Object.assign(rafaga, { texto: '', campo: e.target, valor: e.target.value });
    rafaga.texto += e.key; rafaga.hora = ahora;
  } else if (['Enter', 'Tab'].includes(e.key)) {
    const codigo = rafaga.texto.trim(), { campo: c, valor } = rafaga;
    rafaga.texto = '';
    if (!S || !seguida || codigo.length < 6 || /\s/.test(codigo)) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (c?.name === 'codigo') return tono(true); // registrando un producto: el código se queda ahí
    if (c?.matches?.('input, textarea') && c.isConnected) { c.value = valor; c.dispatchEvent(new Event('input', { bubbles: true })); }
    escaneado(codigo);
  }
}, true);
document.addEventListener('keydown', (e) => {
  if (!S || vista !== 'vender' || $('#modal').open || !$('#buscar')) return;
  if (e.key === 'F2') { e.preventDefault(); $('#buscar')?.focus(); }
  else if (e.key === 'F4' && !e.altKey) { e.preventDefault(); $('#recibe')?.focus(); $('#recibe')?.select(); }
  else if (e.target.id === 'recibe' && e.key === 'Enter') { e.preventDefault(); correr(cobrarEfectivo); }
  else if (e.key === 'F8') { e.preventDefault(); A.pausar(); }
  else if (e.target.id === 'buscar' && e.key === 'Enter') { e.preventDefault(); leerCodigo(e.target.value); }
  // El lector de códigos escribe como teclado: aunque el cursor esté en otro lado, cae en la búsqueda.
  else if (e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey && !/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) $('#buscar')?.focus();
});

/* ---------- Inicio ---------- */
addEventListener('DOMContentLoaded', async () => {
  try {
    await RED.abrir(); cola = await RED.cola();
    const previo = await RED.leerEstado().catch(() => null);
    try { await iniciarSesion(await RED.get('sesion')); }
    catch (e) {
      if (e.red && previo?.S) { ({ D, S, META } = previo); enLinea = false; pintar(); }
      else if (e.estado === 401) portada('entrar');
      else throw e;
    }
  } catch (e) {
    console.error(e);
    document.body.classList.add('fuera');
    $('#vista').innerHTML = vacio('No se pudo abrir Cuadre', e.red ? 'No hay conexión con el servidor. Revise su internet y vuelva a cargar la página.' : 'Revise que el navegador no esté en modo privado y vuelva a cargar la página.');
  }
  setInterval(() => { if (!document.hidden) sincronizar(); }, 20000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) sincronizar(); });
  addEventListener('online', sincronizar);
  addEventListener('resize', pintarBanda);
  navigator.serviceWorker?.register('sw.js').catch(console.error);
});
