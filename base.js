/* Base de datos SQLite. Los datos de cada tienda viven en `docs`, siempre filtrados por tienda. */
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');
const { normalizar } = require('../publico/js/nucleo.js');

class Fallo extends Error {
  constructor(mensaje, estado = 400, codigo = '') { super(mensaje); this.estado = estado; this.codigo = codigo; }
}

const TABLAS = ['productos', 'ventas', 'clientes', 'turnos', 'movs', 'kardex', 'ajustes'];
const TABLA_USUARIOS = (nombre) => `CREATE TABLE IF NOT EXISTS ${nombre} (
      id TEXT PRIMARY KEY, tienda TEXT REFERENCES tiendas(id), usuario TEXT NOT NULL UNIQUE, nombre TEXT NOT NULL,
      rol TEXT NOT NULL CHECK (rol IN ('super', 'dueno', 'encargado', 'cajero', 'bodega')), clave TEXT NOT NULL, activo INTEGER NOT NULL DEFAULT 1,
      temporal INTEGER NOT NULL DEFAULT 0, creado INTEGER NOT NULL, CHECK ((rol = 'super') = (tienda IS NULL))) STRICT;`;
const ABIERTO = 9e15; // una caja abierta cuenta siempre como reciente

function abrirBase(archivo) {
  if (archivo !== ':memory:') fs.mkdirSync(path.dirname(archivo), { recursive: true });
  const db = new DatabaseSync(archivo);
  db.exec(`
    PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS tiendas (
      id TEXT PRIMARY KEY, nombre TEXT NOT NULL, telefono TEXT NOT NULL DEFAULT '', plan TEXT NOT NULL DEFAULT 'demo',
      creada INTEGER NOT NULL, vence INTEGER NOT NULL, suspendida INTEGER NOT NULL DEFAULT 0,
      rev INTEGER NOT NULL DEFAULT 0, epoca INTEGER NOT NULL DEFAULT 1, folio INTEGER NOT NULL DEFAULT 0, actividad INTEGER NOT NULL DEFAULT 0) STRICT;
    ${TABLA_USUARIOS('usuarios')}
    CREATE TABLE IF NOT EXISTS sesiones (
      token TEXT PRIMARY KEY, usuario TEXT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE, expira INTEGER NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS licencias (
      id INTEGER PRIMARY KEY, tienda TEXT NOT NULL REFERENCES tiendas(id), fecha INTEGER NOT NULL, por TEXT NOT NULL, detalle TEXT NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS config (clave TEXT PRIMARY KEY, valor TEXT NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS ops (tienda TEXT NOT NULL, id TEXT NOT NULL, fecha INTEGER NOT NULL, PRIMARY KEY (tienda, id)) STRICT;
    CREATE TABLE IF NOT EXISTS docs (
      tienda TEXT NOT NULL REFERENCES tiendas(id), tabla TEXT NOT NULL, id TEXT NOT NULL, rev INTEGER NOT NULL, fecha INTEGER NOT NULL,
      ref TEXT NOT NULL, cli TEXT NOT NULL, usuario TEXT NOT NULL, datos TEXT NOT NULL, PRIMARY KEY (tienda, tabla, id)) STRICT;
    CREATE TABLE IF NOT EXISTS bitacora (
      id INTEGER PRIMARY KEY, tienda TEXT NOT NULL REFERENCES tiendas(id), fecha INTEGER NOT NULL, usuario TEXT NOT NULL, nombre TEXT NOT NULL,
      tipo TEXT NOT NULL, detalle TEXT NOT NULL, monto INTEGER, buscar TEXT NOT NULL) STRICT;
    CREATE INDEX IF NOT EXISTS bitacora_fecha ON bitacora (tienda, fecha);
    -- Lo anotado no se corrige ni se borra: ni siquiera por un error del programa.
    CREATE TRIGGER IF NOT EXISTS bitacora_fija BEFORE UPDATE ON bitacora BEGIN SELECT raise(ABORT, 'La trazabilidad no se modifica'); END;
    CREATE TRIGGER IF NOT EXISTS bitacora_queda BEFORE DELETE ON bitacora BEGIN SELECT raise(ABORT, 'La trazabilidad no se borra'); END;
    CREATE TABLE IF NOT EXISTS correos (
      id INTEGER PRIMARY KEY, tienda TEXT NOT NULL REFERENCES tiendas(id), para TEXT NOT NULL, asunto TEXT NOT NULL, texto TEXT NOT NULL, creado INTEGER NOT NULL,
      intentos INTEGER NOT NULL DEFAULT 0, proximo INTEGER NOT NULL DEFAULT 0, enviado INTEGER NOT NULL DEFAULT 0, error TEXT NOT NULL DEFAULT '') STRICT;
    CREATE INDEX IF NOT EXISTS docs_rev ON docs (tienda, rev);
    CREATE INDEX IF NOT EXISTS docs_fecha ON docs (tienda, tabla, fecha);
    CREATE INDEX IF NOT EXISTS docs_ref ON docs (tienda, tabla, ref);
    CREATE INDEX IF NOT EXISTS docs_cli ON docs (tienda, cli, tabla);
    CREATE INDEX IF NOT EXISTS usuarios_tienda ON usuarios (tienda);
  `);
  // Las instalaciones anteriores no conocían los roles encargado y bodega.
  if (!db.prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'usuarios'`).get().sql.includes('encargado')) {
    db.exec(`PRAGMA foreign_keys = OFF; BEGIN IMMEDIATE;
      ${TABLA_USUARIOS('usuarios_nueva')}
      INSERT INTO usuarios_nueva SELECT id, tienda, usuario, nombre, rol, clave, activo, temporal, creado FROM usuarios;
      DROP TABLE usuarios; ALTER TABLE usuarios_nueva RENAME TO usuarios;
      CREATE INDEX usuarios_tienda ON usuarios (tienda);
      COMMIT; PRAGMA foreign_keys = ON;`);
  }
  const hechas = new Map();
  const q = (sql) => { let s = hechas.get(sql); if (!s) hechas.set(sql, s = db.prepare(sql)); return s; };
  const abrirDoc = (f) => (f ? JSON.parse(f.datos) : null);

  return {
    db, q,
    cerrar: () => db.close(),
    /* O se guarda todo o no se guarda nada. */
    tx(f) {
      db.exec('BEGIN IMMEDIATE');
      try { const r = f(); db.exec('COMMIT'); return r; }
      catch (e) { db.exec('ROLLBACK'); throw e; }
    },
    doc: (tienda, tabla, id) => abrirDoc(q('SELECT datos FROM docs WHERE tienda = ? AND tabla = ? AND id = ?').get(tienda, tabla, String(id ?? ''))),
    docs: (tienda, tabla) => q('SELECT datos FROM docs WHERE tienda = ? AND tabla = ?').all(tienda, tabla).map(abrirDoc),
    docsDe: (tienda, tabla, ref) => q('SELECT datos FROM docs WHERE tienda = ? AND tabla = ? AND ref = ?').all(tienda, tabla, ref).map(abrirDoc),
    docsCliente: (tienda, tabla, cli) => q('SELECT datos FROM docs WHERE tienda = ? AND cli = ? AND tabla = ?').all(tienda, cli, tabla).map(abrirDoc),
    poner(tienda, rev, tabla, x) {
      q(`INSERT INTO docs VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT DO UPDATE SET rev = excluded.rev, fecha = excluded.fecha, ref = excluded.ref, cli = excluded.cli, usuario = excluded.usuario, datos = excluded.datos`)
        .run(tienda, tabla, x.id, rev, tabla === 'turnos' ? x.cerrado || ABIERTO : Math.trunc(x.fecha || 0),
          (tabla === 'kardex' ? x.pid : x.turnoId) || '', x.clienteId || '', x.usuarioId || '', JSON.stringify(x));
    },
    /* Deja constancia de quién hizo qué. Se guarda el nombre de ese momento. */
    anotar(tienda, fecha, u, tipo, detalle, monto = null) {
      const nombre = u?.nombre || 'Sistema';
      q('INSERT INTO bitacora (tienda, fecha, usuario, nombre, tipo, detalle, monto, buscar) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(tienda, fecha, u?.id || '', nombre, tipo, detalle, monto, normalizar(detalle + ' ' + nombre));
    },
    config: (clave) => q('SELECT valor FROM config WHERE clave = ?').get(clave)?.valor || '',
    ponerConfig: (clave, valor) => q('INSERT INTO config VALUES (?, ?) ON CONFLICT DO UPDATE SET valor = excluded.valor').run(clave, valor),
  };
}

module.exports = { abrirBase, Fallo, TABLAS };
