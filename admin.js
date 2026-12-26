/* Tareas desde la consola del servidor:
     crear-inicial        crea el usuario superadmin con una contraseña al azar
     crear-super          crea un super administrador
     clave                pone una contraseña nueva a cualquier usuario
     hay-super            termina bien si ya existe uno
     respaldo <carpeta>   copia la base de datos y conserva las últimas 14 */
const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline');
const { abrirBase } = require('./base.js');
const { cuentas } = require('./cuentas.js');
const { archivoDatos } = require('./index.js');

const lineas = [];
let esperando = null, oculto = false;
const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY });
rl._writeToOutput = (s) => { if (!oculto) process.stdout.write(s); }; // no muestra la contraseña al escribirla
rl.on('line', (l) => { if (esperando) { const f = esperando; esperando = null; f(l); } else lineas.push(l); });
rl.on('close', () => { if (esperando) { console.error('\nCancelado.'); process.exit(1); } });

async function preguntar(texto, secreto = false) {
  process.stdout.write(texto);
  oculto = secreto;
  const r = lineas.length ? lineas.shift() : await new Promise((ok) => { esperando = ok; });
  if (secreto) process.stdout.write('\n');
  oculto = false;
  return r.trim();
}
async function pedirClave() {
  const a = await preguntar('Contraseña (no se verá al escribir): ', true);
  if (a !== await preguntar('Repita la contraseña: ', true)) throw new Error('Las contraseñas no coinciden.');
  return a;
}

(async () => {
  const [orden, destino] = process.argv.slice(2);
  const B = abrirBase(archivoDatos()), C = cuentas(B);
  if (orden === 'crear-inicial') {
    const { usuario, clave } = await C.crearInicial();
    console.log(`Usuario: ${usuario}\nContraseña temporal: ${clave}`);
  } else if (orden === 'crear-super') {
    const nombre = await preguntar('Nombre: '), usuario = await preguntar('Usuario o correo: ');
    await C.crearSuper({ nombre, usuario, clave: await pedirClave() });
    console.log('Super administrador creado.');
  } else if (orden === 'clave') {
    const usuario = await preguntar('Usuario: ');
    await C.claveDeConsola(usuario, await pedirClave());
    console.log('Contraseña cambiada.');
  } else if (orden === 'hay-super') process.exitCode = C.haySuper() ? 0 : 1;
  else if (orden === 'respaldo' && destino) {
    fs.mkdirSync(destino, { recursive: true, mode: 0o700 });
    const final = path.join(destino, `cuadre-${new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19)}.db`);
    B.q('VACUUM INTO ?').run(final);
    fs.chmodSync(final, 0o600);
    const viejas = fs.readdirSync(destino).filter((f) => /^cuadre-[\d-]+\.db$/.test(f)).sort().slice(0, -14);
    viejas.forEach((f) => fs.unlinkSync(path.join(destino, f)));
    console.log('Copia guardada en ' + final);
  } else { console.log('Use: crear-inicial | crear-super | clave | hay-super | respaldo <carpeta>'); process.exitCode = 2; }
  B.cerrar(); rl.close();
})().catch((e) => { console.error('Error: ' + e.message); process.exit(1); });
