/* Servidor web de Cuadre. Escucha sólo en el equipo local; nginx lo publica con HTTPS. */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { abrirBase, Fallo } = require('./base.js');
const { cuentas } = require('./cuentas.js');
const { puede } = require('../publico/js/nucleo.js');
const { correos } = require('./correo.js');
const { tiendas } = require('./tienda.js');

const PUBLICO = path.join(__dirname, '..', 'publico');
const TIPOS = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const SEGURIDAD = {
  'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'X-Frame-Options': 'DENY', 'Permissions-Policy': 'camera=(self), microphone=(), geolocation=()',
};
const MB = 1024 * 1024;

function crearServidor({ archivo, ahora = Date.now }) {
  const B = abrirBase(archivo), C = cuentas(B, ahora), M = correos(B, C.bitacora, ahora), T = tiendas(B, C, M, ahora);
  C.limpiar();
  const reloj = setInterval(() => C.limpiar(), 3600000); reloj.unref();
  const cartero = setInterval(() => M.despachar(), 60000); cartero.unref();

  /* [método y ruta]: [quién, acción, tamaño máximo].
     Quién: null (público), 'todos', 'super', 'tienda' (cualquiera de una tienda) o un permiso como 'inventario'. */
  const autorizado = (u, quien) => quien === 'todos' || (quien === 'super' ? u.rol === 'super' : u.rol !== 'super' && (quien === 'tienda' || puede(u.rol, quien)));
  const RUTAS = {
    'GET /api/salud': [null, () => { B.q('SELECT 1').get(); return { bien: true }; }],
    'GET /api/publico': [null, () => ({ registro: B.config('registro') !== 'no', contacto: B.config('contacto') })],
    'POST /api/entrar': [null, async (x) => x.iniciar(await C.entrar(x.d, x.ip))],
    'POST /api/registro': [null, async (x) => {
      if (B.config('registro') === 'no') throw new Fallo('El registro está cerrado. Pida su cuenta al administrador.', 403);
      return x.iniciar(await C.registrar(x.d, x.ip));
    }],
    'GET /api/sesion': ['todos', (x) => C.datosSesion(x.u), 0, true],
    'POST /api/salir': ['todos', (x) => { C.salir(x.u); x.cookie('', 0); return {}; }, 0, true],
    'POST /api/clave': ['todos', (x) => C.cambiarClave(x.u, x.d), 0, true],

    'GET /api/estado': ['tienda', (x) => T.estado(x.u)],
    'GET /api/novedades': ['tienda', (x) => T.novedades(x.u, Number(x.url.searchParams.get('rev')) || 0, Number(x.url.searchParams.get('epoca')))],
    'GET /api/cliente': ['vender', (x) => T.cuentaCliente(x.u, x.url.searchParams.get('id') || '')],
    'GET /api/inventario': ['inventario', (x) => T.inventario(x.u, Number(x.url.searchParams.get('desde')), Number(x.url.searchParams.get('hasta')))],
    'GET /api/historial': ['inventario', (x) => T.historial(x.u, x.url.searchParams.get('id') || '')],
    'GET /api/trazabilidad': ['trazabilidad', (x) => T.trazabilidad(x.u, Object.fromEntries(x.url.searchParams))],
    'GET /api/copia': ['ajustes', (x) => { C.bitacora(x.u.tienda, x.u, 'ajuste', 'Descargó una copia de los datos'); return T.copia(x.u); }],
    'POST /api/equipo': ['usuarios', async (x) => { await (x.d.id ? C.cambiarEquipo(x.u, x.d) : C.agregarAlEquipo(x.u, x.d)); return C.equipo(x.u); }],

    'GET /api/super': ['super', () => ({ ...C.panel(), correo: M.resumen() })],
    'GET /api/super/historial': ['super', (x) => C.historial(x.url.searchParams.get('id') || '')],
    'POST /api/super/tienda': ['super', (x) => C.crearTiendaAdmin(x.u, x.d)],
    'POST /api/super/extender': ['super', (x) => C.extender(x.u, x.d)],
    'POST /api/super/suspender': ['super', (x) => C.suspender(x.u, x.d)],
    'POST /api/super/clave': ['super', (x) => C.claveNueva(x.u, x.d)],
    'POST /api/super/usuario': ['super', (x) => (x.d.id ? C.activarUsuario(x.u, x.d) : C.crearUsuario(x.u, x.d))],
    'POST /api/super/correo': ['super', (x) => M.configurar(x.d)],
    'POST /api/super/config': ['super', (x) => C.configurar(x.d)],
  };
  for (const op in T.OPS) RUTAS['POST /api/op/' + op] = ['tienda', (x) => T.ejecutar(x.u, op, x.d), op === 'restaurar' ? 100 * MB : op === 'importar' ? 5 * MB : 0];

  function leerCuerpo(req, max) {
    return new Promise((ok, mal) => {
      const partes = []; let n = 0;
      if (Number(req.headers['content-length']) > max) return mal(new Fallo('El archivo es demasiado grande.', 413));
      req.on('data', (p) => { n += p.length; if (n > max) { req.pause(); mal(new Fallo('El archivo es demasiado grande.', 413)); } else partes.push(p); });
      req.on('end', () => {
        try { const d = JSON.parse(Buffer.concat(partes).toString('utf8') || '{}'); ok(d && typeof d === 'object' ? d : {}); }
        catch { mal(new Fallo('No se entendió lo enviado.')); }
      });
      req.on('error', mal);
    });
  }

  async function api(req, res, url) {
    const ruta = RUTAS[req.method + ' ' + url.pathname];
    if (!ruta) throw new Fallo('No existe.', 404);
    const [quien, accion, max, conTemporal] = ruta;
    // nginx siempre reescribe estas cabeceras; la app sólo escucha en 127.0.0.1.
    const local = /^(::ffff:)?127\.|^::1$/.test(req.socket.remoteAddress || '');
    const ip = (local && req.headers['x-real-ip']) || req.socket.remoteAddress || '';
    const segura = local && req.headers['x-forwarded-proto'] === 'https';
    const x = { url, ip, cookie: (v, seg) => res.setHeader('Set-Cookie', `cuadre=${v}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${seg}${segura ? '; Secure' : ''}`) };
    x.iniciar = (s) => { x.cookie(s.token, s.segundos); return C.datosSesion(s.u); };

    if (req.method === 'POST') {
      // Una página ajena no puede enviar órdenes a nombre de quien tiene la sesión abierta.
      const origen = req.headers.origin;
      if (origen && URL.parse(origen)?.host !== req.headers.host) throw new Fallo('Origen no permitido.', 403);
      if (!/^application\/json/.test(req.headers['content-type'] || '')) throw new Fallo('Formato no permitido.', 415);
    }
    if (quien) {
      const token = /(?:^|;\s*)cuadre=([\w-]+)/.exec(req.headers.cookie || '')?.[1];
      x.u = C.sesion(token);
      if (!x.u) throw new Fallo('Su sesión terminó. Ingrese otra vez.', 401, 'sesion');
      if (!autorizado(x.u, quien)) throw new Fallo('Su usuario no tiene permiso para hacer esto.', 403);
      if (x.u.temporal && !conTemporal) throw new Fallo('Primero cambie su contraseña temporal.', 403, 'temporal');
    }
    if (req.method === 'POST') x.d = await leerCuerpo(req, max || MB);
    return accion(x);
  }

  function archivoPublico(req, res, url) {
    if (!['GET', 'HEAD'].includes(req.method)) throw new Fallo('No existe.', 404);
    let nombre; try { nombre = decodeURIComponent(url.pathname); } catch { throw new Fallo('No existe.', 404); }
    const ruta = path.join(PUBLICO, nombre === '/' ? 'index.html' : nombre), tipo = TIPOS[path.extname(ruta)];
    if (!ruta.startsWith(PUBLICO + path.sep) || !tipo || nombre.includes('\0')) throw new Fallo('No existe.', 404);
    const s = fs.statSync(ruta, { throwIfNoEntry: false });
    if (!s?.isFile()) throw new Fallo('No existe.', 404);
    const etag = `"${s.size.toString(36)}-${Math.trunc(s.mtimeMs).toString(36)}"`;
    res.setHeader('Cache-Control', 'no-cache'); res.setHeader('ETag', etag);
    if (req.headers['if-none-match'] === etag) { res.writeHead(304); return res.end(); }
    res.writeHead(200, { 'Content-Type': tipo, 'Content-Length': s.size });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(ruta).on('error', () => res.destroy()).pipe(res);
  }

  const servidor = http.createServer(async (req, res) => {
    for (const k in SEGURIDAD) res.setHeader(k, SEGURIDAD[k]);
    try {
      const url = new URL(req.url, 'http://local');
      if (!url.pathname.startsWith('/api/')) return archivoPublico(req, res, url);
      const r = JSON.stringify(await api(req, res, url) ?? {});
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(r);
    } catch (e) {
      if (!(e instanceof Fallo)) console.error(new Date().toISOString(), req.method, req.url?.split('?')[0], e);
      if (res.headersSent) return res.destroy();
      const estado = e instanceof Fallo ? e.estado : 500;
      res.writeHead(estado, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...(estado === 413 && { Connection: 'close' }) });
      res.end(JSON.stringify({ error: e instanceof Fallo ? e.message : 'Algo falló en el servidor. Intente de nuevo.', codigo: e.codigo || '' }));
    }
  });
  servidor.on('close', () => { clearInterval(reloj); clearInterval(cartero); B.cerrar(); });
  return { servidor, B, C, T, M };
}

const archivoDatos = () => process.env.CUADRE_DB || path.join(__dirname, '..', 'datos', 'cuadre.db');

if (require.main === module) {
  const { servidor, C } = crearServidor({ archivo: archivoDatos() });
  const puerto = Number(process.env.PUERTO) || 3000;
  servidor.listen(puerto, '127.0.0.1', () => {
    console.log(`Cuadre listo en http://127.0.0.1:${puerto}`);
    if (!C.haySuper()) console.log('Falta el super administrador. Créelo con: npm run admin -- crear-inicial');
  });
  for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { servidor.close(() => process.exit(0)); servidor.closeIdleConnections(); setTimeout(() => process.exit(0), 5000).unref(); });
}
module.exports = { crearServidor, archivoDatos };
