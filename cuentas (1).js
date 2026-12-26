/* Usuarios, sesiones, licencias y lo que puede hacer el super administrador. */
const crypto = require('node:crypto');
const { promisify } = require('node:util');
const N = require('../publico/js/nucleo.js');
const { Fallo } = require('./base.js');

const NOMBRES = { dueno: 'dueño', encargado: 'encargado', cajero: 'cajero', bodega: 'bodega' };
const ROLES = Object.keys(N.PERMISOS); // los de una tienda; 'super' va aparte
const scrypt = promisify(crypto.scrypt);
const PARAMS = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const nuevoId = () => crypto.randomUUID();
const huella = (token) => crypto.createHash('sha256').update(token).digest('hex');

async function cifrar(clave) {
  const sal = crypto.randomBytes(16);
  return sal.toString('hex') + ':' + (await scrypt(clave.normalize('NFC'), sal, 32, PARAMS)).toString('hex');
}
async function coincide(clave, guardada) {
  const [sal, hash] = guardada.split(':');
  return crypto.timingSafeEqual(await scrypt(clave.normalize('NFC'), Buffer.from(sal, 'hex'), 32, PARAMS), Buffer.from(hash, 'hex'));
}

function texto(v, nombre, max, obligatorio = false) {
  if (v === undefined || v === null) v = '';
  if (typeof v !== 'string') throw new Fallo(`Revise «${nombre}».`);
  v = v.trim();
  if (obligatorio && !v) throw new Fallo(`Escriba «${nombre}».`);
  if (v.length > max) throw new Fallo(`«${nombre}» es demasiado largo.`);
  return v;
}
function revisarUsuario(v) {
  const u = texto(v, 'Usuario', 80, true).toLowerCase();
  if (!/^[a-z0-9._@+-]{4,80}$/.test(u)) throw new Fallo('El usuario necesita 4 letras o más, sin espacios ni tildes. También puede ser un correo.');
  return u;
}
function revisarClave(v, rol) {
  const min = rol === 'super' ? 12 : 8;
  if (typeof v !== 'string' || v.length < min) throw new Fallo(`La contraseña necesita al menos ${min} caracteres.`);
  if (v.length > 200) throw new Fallo('La contraseña es demasiado larga.');
  return v;
}
/* Sin 0/O ni 1/l para poder dictarla por teléfono. */
function claveTemporal(largo = 12) {
  const abc = 'abcdefghjkmnpqrstuvwxyz23456789';
  return Array.from({ length: largo }, () => abc[crypto.randomInt(abc.length)]).join('');
}

function cuentas(B, ahora = Date.now) {
  const { q } = B;
  const sinUsuario = cifrar(crypto.randomBytes(12).toString('hex')); // para que un usuario inexistente tarde lo mismo

  /* Freno a quien prueba contraseñas. */
  const golpes = new Map();
  function frenar(clave, max, minutos) {
    const t = ahora(), g = golpes.get(clave);
    if (!g || g.hasta < t) golpes.set(clave, { n: 1, hasta: t + minutos * 60000 });
    else if (++g.n > max) throw new Fallo('Demasiados intentos. Espere unos minutos.', 429);
  }
  function limpiar() {
    const t = ahora();
    for (const [k, g] of golpes) if (g.hasta < t) golpes.delete(k);
    q('DELETE FROM sesiones WHERE expira < ?').run(t);
    q('DELETE FROM ops WHERE fecha < ?').run(t - 60 * N.DIA);
  }

  const buscarTienda = (id) => {
    const t = q('SELECT * FROM tiendas WHERE id = ?').get(String(id ?? ''));
    if (!t) throw new Fallo('Esa tienda no existe.', 404);
    return t;
  };
  const licencia = (t) => N.estadoLicencia(t, ahora());
  const bitacora = (tienda, u, tipo, detalle, monto) => B.anotar(tienda, ahora(), u, tipo, detalle, monto);
  /* Lo que hace la plataforma con una tienda queda en su historial y en la trazabilidad del dueño. */
  function anotar(tienda, u, detalle, tipo = 'ajuste') {
    q('INSERT INTO licencias (tienda, fecha, por, detalle) VALUES (?, ?, ?, ?)').run(tienda, ahora(), u.nombre, detalle);
    bitacora(tienda, u, tipo, detalle);
  }
  const cerrarSesiones = (uid, menos = '') => q('DELETE FROM sesiones WHERE usuario = ? AND token <> ?').run(uid, menos);
  const publico = (u) => ({ id: u.id, usuario: u.usuario, nombre: u.nombre, rol: u.rol, activo: !!u.activo, temporal: !!u.temporal });

  function insertarUsuario({ tienda, usuario, nombre, rol, hash, temporal = 0 }) {
    if (q('SELECT 1 FROM usuarios WHERE usuario = ?').get(usuario)) throw new Fallo('Ese usuario ya está ocupado. Pruebe con otro.', 409);
    const id = nuevoId();
    q('INSERT INTO usuarios (id, tienda, usuario, nombre, rol, clave, temporal, creado) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(id, tienda, usuario, nombre, rol, hash, temporal, ahora());
    return id;
  }
  function agregarATienda(tienda, d, hash, temporal) {
    if (!ROLES.includes(d.rol)) throw new Fallo('Elija qué podrá hacer este usuario.');
    if (q('SELECT count(*) n FROM usuarios WHERE tienda = ?').get(tienda).n >= 50) throw new Fallo('Llegó al máximo de 50 usuarios.');
    insertarUsuario({ tienda, usuario: revisarUsuario(d.usuario), nombre: texto(d.nombre, 'Nombre', 60, true), rol: d.rol, hash, temporal });
  }
  function abrirSesion(u) {
    const token = crypto.randomBytes(32).toString('base64url');
    const dura = u.rol === 'super' ? N.DIA / 2 : 30 * N.DIA;
    q('INSERT INTO sesiones VALUES (?, ?, ?)').run(huella(token), u.id, ahora() + dura);
    return { token, segundos: dura / 1000 };
  }
  /* Crea la tienda con un mes de demostración y a su dueño. */
  async function crearTienda(d, por, temporal) {
    const tienda = texto(d.tienda, 'Nombre de la tienda', 60, true), nombre = texto(d.nombre, 'Su nombre', 60, true);
    const telefono = texto(d.telefono, 'WhatsApp', 20, true), usuario = revisarUsuario(d.usuario);
    if (telefono.replace(/\D/g, '').length < 8) throw new Fallo('Revise el número de WhatsApp: necesita 8 dígitos o más.');
    const hash = await cifrar(revisarClave(d.clave, 'dueno'));
    return B.tx(() => {
      const id = nuevoId(), t = ahora();
      q('INSERT INTO tiendas (id, nombre, telefono, creada, vence, rev) VALUES (?, ?, ?, ?, ?, 1)').run(id, tienda, telefono, t, N.sumarMeses(t, 1));
      B.poner(id, 1, 'ajustes', { id: 'tienda', nombre: tienda, telefono, direccion: '', papel: 80, tema: 'auto' });
      const uid = insertarUsuario({ tienda: id, usuario, nombre, rol: 'dueno', hash, temporal });
      anotar(id, por, 'Tienda creada, con demo de 1 mes');
      return { id, uid };
    });
  }

  return {
    limpiar, licencia, buscarTienda, publico, bitacora,

    sesion(token) {
      if (!token) return null;
      const s = q('SELECT u.*, s.token FROM sesiones s JOIN usuarios u ON u.id = s.usuario WHERE s.token = ? AND s.expira > ? AND u.activo = 1').get(huella(token), ahora());
      return s || null;
    },
    datosSesion(u) {
      const t = u.tienda && buscarTienda(u.tienda);
      return { usuario: publico(u), tienda: t ? { id: t.id, nombre: t.nombre } : null, licencia: t ? licencia(t) : null, contacto: B.config('contacto') };
    },

    async entrar(d, ip) {
      const usuario = typeof d.usuario === 'string' ? d.usuario.trim().toLowerCase().slice(0, 80) : '';
      const clave = typeof d.clave === 'string' ? d.clave.slice(0, 200) : '';
      frenar('ip:' + ip, 60, 15); frenar('u:' + ip + ':' + usuario, 8, 15);
      const u = q('SELECT * FROM usuarios WHERE usuario = ?').get(usuario);
      const bien = await coincide(clave, u ? u.clave : await sinUsuario);
      if (!u || !bien || !u.activo) throw new Fallo('Usuario o contraseña incorrectos.', 401);
      golpes.delete('u:' + ip + ':' + usuario);
      if (u.tienda) bitacora(u.tienda, u, 'acceso', 'Ingresó al sistema');
      return { u, ...abrirSesion(u) };
    },
    salir(u) {
      q('DELETE FROM sesiones WHERE token = ?').run(u.token);
      if (u.tienda) bitacora(u.tienda, u, 'acceso', 'Cerró sesión');
    },

    async registrar(d, ip) {
      frenar('reg-intento:' + ip, 30, 60);
      const { uid } = await (async () => {
        // sólo cuentan los registros logrados: equivocarse en el formulario no bloquea
        const g = golpes.get('reg:' + ip);
        if (g && g.hasta > ahora() && g.n >= 5) throw new Fallo('Ya se crearon varias tiendas desde aquí. Intente más tarde.', 429);
        const r = await crearTienda(d, { nombre: 'Registro en línea' }, 0);
        frenar('reg:' + ip, 99, 24 * 60);
        return r;
      })();
      const u = q('SELECT * FROM usuarios WHERE id = ?').get(uid);
      return { u, ...abrirSesion(u) };
    },

    async cambiarClave(u, d) {
      frenar('clave:' + u.id, 10, 15);
      if (!await coincide(typeof d.actual === 'string' ? d.actual.slice(0, 200) : '', u.clave)) throw new Fallo('La contraseña actual no es correcta.');
      if (d.nueva === d.actual) throw new Fallo('Elija una contraseña distinta de la actual.');
      const hash = await cifrar(revisarClave(d.nueva, u.rol));
      q('UPDATE usuarios SET clave = ?, temporal = 0 WHERE id = ?').run(hash, u.id);
      cerrarSesiones(u.id, u.token);
      if (u.tienda) bitacora(u.tienda, u, 'usuario', 'Cambió su propia contraseña');
      return {};
    },

    /* ---------- El dueño maneja a su equipo ---------- */
    equipo: (u) => q('SELECT * FROM usuarios WHERE tienda = ? ORDER BY activo DESC, rol DESC, nombre').all(u.tienda).map(publico),
    async agregarAlEquipo(u, d) {
      const hash = await cifrar(revisarClave(d.clave));
      B.tx(() => { agregarATienda(u.tienda, d, hash, 0); bitacora(u.tienda, u, 'usuario', `Creó el usuario ${revisarUsuario(d.usuario)}, rol ${NOMBRES[d.rol]}`); });
      return {};
    },
    async cambiarEquipo(u, d) {
      const x = q('SELECT * FROM usuarios WHERE id = ? AND tienda = ?').get(String(d.id ?? ''), u.tienda);
      if (!x) throw new Fallo('Ese usuario no existe.', 404);
      if (x.id === u.id) throw new Fallo('Su propia cuenta se cambia en «Cambiar mi contraseña».');
      if (d.clave !== undefined) {
        q('UPDATE usuarios SET clave = ?, temporal = 0 WHERE id = ?').run(await cifrar(revisarClave(d.clave, x.rol)), x.id);
        bitacora(u.tienda, u, 'usuario', 'Cambió la contraseña de ' + x.usuario);
      } else {
        q('UPDATE usuarios SET activo = ? WHERE id = ?').run(d.activo ? 1 : 0, x.id);
        bitacora(u.tienda, u, 'usuario', (d.activo ? 'Activó a ' : 'Desactivó a ') + x.usuario);
      }
      cerrarSesiones(x.id);
      return {};
    },

    /* ---------- Super administrador ---------- */
    panel() {
      const tiendas = q(`SELECT t.*, (SELECT count(*) FROM usuarios u WHERE u.tienda = t.id AND u.activo = 1) usuarios FROM tiendas t`).all();
      const usuarios = q('SELECT * FROM usuarios ORDER BY creado').all().map((x) => ({ ...publico(x), tienda: x.tienda }));
      return {
        contacto: B.config('contacto'),
        registro: B.config('registro') !== 'no',
        usuarios,
        tiendas: tiendas.map((t) => ({ id: t.id, nombre: t.nombre, telefono: t.telefono, creada: t.creada, actividad: t.actividad, usuarios: t.usuarios, licencia: licencia(t) })),
      };
    },
    historial: (id) => q('SELECT fecha, por, detalle FROM licencias WHERE tienda = ? ORDER BY id DESC LIMIT 100').all(String(id)),
    async crearTiendaAdmin(u, d) {
      const clave = claveTemporal();
      await crearTienda({ ...d, clave }, u, 1);
      return { clave };
    },
    /* Más tiempo: se suma a lo que le queda, o desde hoy si ya venció. */
    extender(u, d) {
      return B.tx(() => {
        const t = buscarTienda(d.tienda), plan = d.plan === 'demo' ? 'demo' : 'pagada', hoy = ahora();
        let vence;
        if (d.hasta) {
          const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d.hasta);
          vence = m ? new Date(+m[1], m[2] - 1, +m[3], 23, 59, 59).getTime() : NaN;
        } else if (Number.isInteger(d.meses) && d.meses >= 1 && d.meses <= 60) vence = N.sumarMeses(Math.max(hoy, t.vence), d.meses);
        if (!Number.isFinite(vence)) throw new Fallo('Elija cuánto tiempo agregar.');
        if (vence > N.sumarMeses(hoy, 120)) throw new Fallo('La fecha no puede pasar de 10 años.');
        q('UPDATE tiendas SET vence = ?, plan = ? WHERE id = ?').run(vence, plan, t.id);
        const nota = texto(d.nota, 'Nota', 120);
        anotar(t.id, u, `${plan === 'demo' ? 'Demo' : 'Pagada'}: vencía ${N.claveDia(t.vence)}, ahora ${N.claveDia(vence)}${nota ? '. ' + nota : ''}`);
        return { vence };
      });
    },
    suspender(u, d) {
      const t = buscarTienda(d.tienda);
      q('UPDATE tiendas SET suspendida = ? WHERE id = ?').run(d.suspendida ? 1 : 0, t.id);
      anotar(t.id, u, d.suspendida ? 'Suspendida' : 'Reactivada');
      return {};
    },
    async claveNueva(u, d) {
      const x = q('SELECT * FROM usuarios WHERE id = ?').get(String(d.id ?? ''));
      if (!x) throw new Fallo('Ese usuario no existe.', 404);
      if (x.id === u.id) throw new Fallo('Cambie su propia contraseña en «Cambiar mi contraseña».');
      const clave = claveTemporal(x.rol === 'super' ? 16 : 12);
      q('UPDATE usuarios SET clave = ?, temporal = 1 WHERE id = ?').run(await cifrar(clave), x.id);
      cerrarSesiones(x.id);
      if (x.tienda) anotar(x.tienda, u, 'Contraseña nueva para ' + x.usuario, 'usuario');
      return { clave };
    },
    async crearSuper(d, temporal = 0) {
      const usuario = revisarUsuario(d.usuario), nombre = texto(d.nombre, 'Nombre', 60, true);
      insertarUsuario({ tienda: null, usuario, nombre, rol: 'super', hash: await cifrar(revisarClave(d.clave, 'super')), temporal });
      return {};
    },
    /* Crea cualquier rol. La contraseña es temporal: se cambia al ingresar por primera vez. */
    async crearUsuario(u, d) {
      const clave = claveTemporal(d.rol === 'super' ? 16 : 12);
      if (d.rol === 'super') await this.crearSuper({ ...d, clave }, 1);
      else {
        const t = buscarTienda(d.tienda), hash = await cifrar(clave);
        B.tx(() => { agregarATienda(t.id, d, hash, 1); anotar(t.id, u, `Creó el usuario ${revisarUsuario(d.usuario)}, rol ${NOMBRES[d.rol]}`, 'usuario'); });
      }
      return { clave, usuario: revisarUsuario(d.usuario) };
    },
    activarUsuario(u, d) {
      const x = q('SELECT * FROM usuarios WHERE id = ?').get(String(d.id ?? ''));
      if (!x) throw new Fallo('Ese usuario no existe.', 404);
      if (x.id === u.id) throw new Fallo('No puede desactivar su propia cuenta.');
      q('UPDATE usuarios SET activo = ? WHERE id = ?').run(d.activo ? 1 : 0, x.id);
      cerrarSesiones(x.id);
      if (x.tienda) anotar(x.tienda, u, (d.activo ? 'Activó a ' : 'Desactivó a ') + x.usuario, 'usuario');
      return {};
    },
    /* Primer acceso de una instalación nueva, con contraseña al azar. */
    async crearInicial() {
      const clave = claveTemporal(16);
      await this.crearSuper({ usuario: 'superadmin', nombre: 'Super administrador', clave }, 1);
      return { usuario: 'superadmin', clave };
    },
    configurar(d) {
      B.ponerConfig('contacto', texto(d.contacto, 'WhatsApp', 20));
      B.ponerConfig('registro', d.registro === false ? 'no' : 'si');
      return {};
    },
    /* Para la consola del servidor, si un super administrador olvida su contraseña. */
    async claveDeConsola(usuario, clave) {
      const x = q('SELECT * FROM usuarios WHERE usuario = ?').get(usuario.trim().toLowerCase());
      if (!x) throw new Fallo('Ese usuario no existe.');
      q('UPDATE usuarios SET clave = ?, temporal = 0, activo = 1 WHERE id = ?').run(await cifrar(revisarClave(clave, x.rol)), x.id);
      cerrarSesiones(x.id);
    },
    haySuper: () => !!q(`SELECT 1 FROM usuarios WHERE rol = 'super' AND activo = 1`).get(),
  };
}

module.exports = { cuentas, texto, nuevoId };
