'use strict';
/* Ingreso, cuenta propia, usuarios de la tienda, licencia y panel del super administrador. */

let PANEL = null, filtroTienda = '', filtroUsuario = '', soloTiendas = '', publico = { registro: true, contacto: '' };
const QUE_PUEDE = {
  cajero: 'Vende, cobra abonos y cuadra su propia caja. No ve costos ni ganancias.',
  encargado: 'Lleva la tienda en el día: productos, precios, compras, anulaciones y todas las cajas. No ve reportes ni usuarios.',
  bodega: 'Recibe mercadería, cuenta existencias y genera inventarios. No vende ni ve costos.',
  dueno: 'Todo lo de la tienda, incluidos reportes, usuarios y ajustes.',
  super: 'Todas las tiendas: licencias, suspensiones y usuarios.',
};
/* Lista de roles con la explicación del que está elegido. */
const elegirRol = (roles) => `<label>Rol<select name="rol" data-rol>${opciones(roles.map((x) => [x, ROLES[x]]), roles[0])}</select><small>${QUE_PUEDE[roles[0]]}</small></label>`;
document.addEventListener('change', (e) => { if (e.target.dataset.rol !== undefined) e.target.nextElementSibling.textContent = QUE_PUEDE[e.target.value]; });
const clave = (nombre, etiqueta, nueva = true, ayuda = '') => `<label>${etiqueta}<input name="${nombre}" type="password" autocomplete="${nueva ? 'new-password' : 'current-password'}" maxlength="200">${ayuda ? `<small>${ayuda}</small>` : ''}</label>`;

/* ---------- Ingreso y registro ---------- */
async function portada(cual, mensaje = '') {
  document.body.classList.add('fuera');
  document.body.classList.remove('cerrada');
  document.documentElement.dataset.tema = 'auto';
  pintarBanda();
  publico = await RED.get('publico').catch(() => publico);
  pestanaRep = 'ventas'; trazas.datos = null; trazas.usuario = ''; // nada de la sesión anterior queda a la vista
  const entrar = cual === 'entrar' || !publico.registro;
  $('#vista').className = 'v-portada';
  $('#vista').innerHTML = `<div class="toldo" aria-hidden="true"></div><form id="fPortada" data-cual="${entrar ? 'entrar' : 'registro'}" novalidate>
    <div class="marca"><img src="icons/icono.svg" alt="" width="44" height="44"><b>Cuadre</b></div>
    <h1>${entrar ? 'Ingrese a su tienda' : 'Pruebe un mes gratis'}</h1>
    ${mensaje ? `<p class="nota">${esc(mensaje)}</p>` : ''}
    ${entrar ? `<label>Usuario<input name="usuario" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="80"></label>${clave('clave', 'Contraseña', false)}`
      : `<p>Sin tarjeta. Le avisamos una semana antes de que termine.</p>${entrada('tienda', 'Nombre de la tienda', '', 'maxlength="60"')}
        <div class="par">${entrada('nombre', 'Su nombre', '', 'maxlength="60"')}${entrada('telefono', 'WhatsApp', '', 'inputmode="tel" maxlength="20"')}</div>
        <label>Usuario o correo<input name="usuario" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="80"></label>${clave('clave', 'Contraseña', true, 'Al menos 8 caracteres')}`}
    <p class="error" role="alert"></p>
    <button class="cobrar">${entrar ? 'Ingresar' : 'Crear mi tienda'}</button>
    ${publico.registro ? `<button type="button" data-a="portada" data-v="${entrar ? 'registro' : 'entrar'}">${entrar ? 'Crear una tienda, un mes gratis' : 'Ya tengo cuenta'}</button>` : ''}
    ${entrar ? '<small>¿Olvidó su contraseña? Los empleados la piden al dueño; el dueño, al administrador de la plataforma.</small>' : ''}</form>`;
  $('#fPortada input').focus();
}
async function enviarPortada(f) {
  const d = Object.fromEntries(new FormData(f)), entrar = f.dataset.cual === 'entrar';
  try { await iniciarSesion(await RED.post(entrar ? 'entrar' : 'registro', d)); }
  catch (e) { const p = $('.error', f); if (p?.isConnected) p.textContent = e.message; else throw e; }
}
async function iniciarSesion(s) {
  const previo = await RED.leerEstado().catch(() => null);
  if (previo?.S?.usuario.id !== s.usuario.id) { // otra persona en el mismo dispositivo: nada de lo anterior se queda
    await RED.borrarEstado(); D = VACIO();
    if (previo) limpiarVenta();
  }
  if (s.usuario.temporal) { S = s; document.body.classList.add('fuera'); $('#vista').innerHTML = ''; return cambiarClave(true); }
  enLinea = true; vista = '';
  if (s.usuario.rol === 'super') { S = s; await cargarPanel(); }
  else {
    S = s;
    if (cola.some((x) => x.error)) { cola.forEach((x) => delete x.error); for (const x of cola) await RED.encolar(x); } // quizá ahora sí pasan
    if (cola.length) await vaciarCola().catch(console.error);
    await cargarEstado();
  }
  pintar(); enfocarBusqueda();
}
function cambiarClave(obligada = false) {
  modal(obligada ? 'Elija su contraseña' : 'Cambiar mi contraseña', `${obligada ? '<p>Su contraseña es temporal. Elija una que sólo usted conozca.</p>' : ''}${clave('actual', obligada ? 'Contraseña temporal' : 'Contraseña actual', false)}${clave('nueva', 'Contraseña nueva', true, `Al menos ${S.usuario.rol === 'super' ? 12 : 8} caracteres`)}${clave('otra', 'Repita la contraseña nueva')}`, 'Cambiar contraseña', async (f) => {
    if (f.nueva.value !== f.otra.value) return errorModal('Las contraseñas nuevas no coinciden.');
    await RED.post('clave', { actual: f.actual.value, nueva: f.nueva.value });
    if (obligada) { S.usuario.temporal = false; cerrarModal(); await iniciarSesion(await RED.get('sesion')); }
    aviso('Contraseña cambiada.');
  });
}
const seccionCuenta = () => `<section class="bloque"><header><h2>${esDueno() ? 'Mi cuenta' : esc(S.usuario.nombre)}</h2></header><p class="intro">${esc(S.usuario.usuario)} · ${ROLES[S.usuario.rol]}${S.tienda ? ' de ' + esc(ajustes().nombre) : ''}</p>
  <div class="acciones"><button data-a="cambiarClave">Cambiar mi contraseña</button><button data-a="salir">Cerrar sesión</button></div></section>`;

/* ---------- Licencia vencida ---------- */
function vistaVencida(l) {
  const dueno = esDueno();
  return `<div class="vencida"><h1>${l.suspendida ? 'Esta tienda está suspendida' : l.plan === 'demo' ? 'Su mes de prueba terminó' : 'Su licencia venció'}</h1>
    <p>${l.suspendida ? '' : `Venció el ${fechaLarga(l.vence)}. `}Sus productos, ventas y clientes siguen guardados. ${dueno ? 'Al renovar continúa justo donde se quedó.' : 'Avise al dueño para renovarla.'}</p>
    ${cola.length ? `<p class="nota">Hay ${plural(cola.length, 'venta hecha', 'ventas hechas')} sin conexión por enviar. No cierre sesión ni borre los datos del navegador.</p>` : ''}
    <div class="acciones">${dueno && S.contacto ? '<button class="cobrar" data-a="renovar">Renovar por WhatsApp</button>' : ''}<button class="${dueno && S.contacto ? '' : 'pri'}" data-a="revisarLicencia">Ya se renovó</button>${dueno ? '<button data-a="respaldar">Descargar mis datos</button>' : ''}<button data-a="salir">Cerrar sesión</button></div></div>`;
}

/* ---------- Panel del super administrador ---------- */
async function cargarPanel() { PANEL = await RED.get('super'); }
const refrescarPanel = async () => { await cargarPanel(); pintar(); };
const tiendaDe = (el) => PANEL.tiendas.find((t) => t.id === el.dataset.id);
const tipoLic = (l) => (l.suspendida ? 'suspendida' : l.vencida ? 'vencida' : l.avisar ? 'pronto' : l.plan);
function selloLic(l) {
  const t = tipoLic(l);
  const texto = { suspendida: 'Suspendida', vencida: 'Vencida', pronto: `Vence en ${plural(l.dias, 'día', 'días')}`, demo: `Demo, ${plural(l.dias, 'día', 'días')}`, pagada: `Pagada, ${plural(l.dias, 'día', 'días')}` }[t];
  return `<span class="sello ${{ suspendida: 'mal', vencida: 'mal', pronto: 'sobra' }[t] || 'bien'}">${texto}</span>`;
}
Object.assign(VISTAS, {
  tiendas() {
    const cuenta = (f) => PANEL.tiendas.filter((t) => f(t.licencia)).length;
    return cabeza('Tiendas', '<button class="pri" data-a="crearTienda">Crear tienda</button>') +
      `<dl class="cifras"><div><dt>Activas</dt><dd>${cuenta((l) => l.activa)}</dd><small>${cuenta((l) => l.activa && l.plan === 'demo')} en demo</small></div><div><dt>Por vencer</dt><dd>${cuenta((l) => l.avisar)}</dd><small>En los próximos 7 días</small></div><div><dt>Vencidas</dt><dd>${cuenta((l) => l.vencida)}</dd><small>${plural(cuenta((l) => l.suspendida), 'suspendida', 'suspendidas')}</small></div></dl>
      <div class="filtros"><input id="buscarTienda" type="search" placeholder="Buscar tienda, dueño o teléfono" aria-label="Buscar tienda" value="${esc(filtroTienda)}"><select id="verTiendas" aria-label="Filtrar">${opciones([['', 'Todas'], ['pronto', 'Por vencer'], ['vencida', 'Vencidas'], ['demo', 'En demo'], ['pagada', 'Pagadas'], ['suspendida', 'Suspendidas']], soloTiendas)}</select></div><div id="listaTiendas"></div>`;
  },
  admins() {
    return cabeza('Usuarios', '<button class="pri" data-a="crearUsuario">Crear usuario</button>') +
      `<div class="filtros uno"><input id="buscarUsuario" type="search" placeholder="Buscar por nombre, usuario, rol o tienda" aria-label="Buscar usuario" value="${esc(filtroUsuario)}"></div><div id="listaUsuarios"></div>`;
  },
});
const nombreTienda = (tid) => PANEL.tiendas.find((t) => t.id === tid)?.nombre || '';
const filaUsuario = (x, conTienda = true) => `<li class="${x.activo ? '' : 'anulada'}"><div><b>${esc(x.nombre)}</b><small>${esc(x.usuario)} · ${ROLES[x.rol]}${x.tienda && conTienda ? ' en ' + esc(nombreTienda(x.tienda)) : ''}${x.activo ? '' : ' · desactivado'}</small></div>${x.id === S.usuario.id ? '<small>Usted</small>' : `<button type="button" data-a="claveNueva" data-id="${esc(x.id)}">Contraseña nueva</button><button type="button" data-a="activarCuenta" data-id="${esc(x.id)}">${x.activo ? 'Desactivar' : 'Activar'}</button>`}</li>`;
function pintarUsuarios() {
  const b = N.normalizar(filtroUsuario), orden = ['super', 'dueno', 'encargado', 'cajero', 'bodega'];
  const us = PANEL.usuarios.filter((x) => N.normalizar([x.nombre, x.usuario, ROLES[x.rol], nombreTienda(x.tienda)].join(' ')).includes(b)).sort((x, y) => orden.indexOf(x.rol) - orden.indexOf(y.rol) || x.nombre.localeCompare(y.nombre, 'es'));
  $('#listaUsuarios').innerHTML = us.length ? `<p class="suma">${plural(us.length, 'usuario', 'usuarios')}</p><ul class="lista usuarios">${us.slice(0, 200).map((x) => filaUsuario(x)).join('')}</ul>` : vacio('Nadie coincide', 'Cambie la búsqueda.');
}
const seccionPlataforma = () => `<section class="bloque"><header><h2>Registro y contacto</h2><button data-a="configurar">Cambiar</button></header><p>WhatsApp para renovar: <b>${esc(PANEL.contacto) || 'sin configurar'}</b></p><p>Registro de tiendas nuevas: <b>${PANEL.registro ? 'abierto, con un mes de demo' : 'cerrado'}</b></p>${PANEL.contacto ? '' : '<p class="nota">Sin este número, los dueños no verán el botón para renovar.</p>'}</section>
  <section class="bloque"><header><h2>Correo para avisos</h2><button data-a="configurarCorreo">${PANEL.correo.config ? 'Cambiar' : 'Configurar'}</button></header>${PANEL.correo.config ? `<p>Los avisos salen de <b>${esc(PANEL.correo.config.de)}</b></p>` : '<p class="nota">Sin esto no se envían los correos de descuadre. Quedan esperando hasta 7 días.</p>'}${PANEL.correo.pendientes ? `<p>${plural(PANEL.correo.pendientes, 'correo', 'correos')} por enviar. ${esc(PANEL.correo.error)}</p>` : ''}</section>`;
function pintarTiendas() {
  const duenos = (t) => PANEL.usuarios.filter((x) => x.tienda === t.id && x.rol === 'dueno' && x.activo);
  const b = N.normalizar(filtroTienda);
  const ts = PANEL.tiendas.filter((t) => (!soloTiendas || (soloTiendas === 'demo' || soloTiendas === 'pagada' ? t.licencia.activa && t.licencia.plan === soloTiendas : tipoLic(t.licencia) === soloTiendas)) &&
    N.normalizar([t.nombre, t.telefono, ...duenos(t).flatMap((d) => [d.nombre, d.usuario])].join(' ')).includes(b)).sort((x, y) => x.licencia.vence - y.licencia.vence);
  $('#listaTiendas').innerHTML = ts.length ? `<ul class="lista tiendas">${ts.map((t) => `<li><div><b>${esc(t.nombre)}</b><small>${esc(duenos(t)[0]?.nombre || 'Sin dueño activo')} · ${esc(t.telefono)} · ${plural(t.usuarios, 'usuario', 'usuarios')}</small><small>${t.actividad ? 'Último uso ' + fechaHora(t.actividad) : 'Sin uso todavía'}</small></div>
    <div class="der">${selloLic(t.licencia)}<small>${fechaLarga(t.licencia.vence)}</small></div><div class="acciones"><button class="pri" data-a="extender" data-id="${esc(t.id)}">Dar más tiempo</button><button data-a="opcionesTienda" data-id="${esc(t.id)}">Opciones</button></div></li>`).join('')}</ul>`
    : vacio(PANEL.tiendas.length ? 'Ninguna tienda coincide' : 'Todavía no hay tiendas', PANEL.tiendas.length ? 'Cambie la búsqueda o el filtro.' : 'Aparecerán aquí cuando alguien se registre o usted cree una.');
}
function mostrarClave(titulo, usuario, c) {
  modal(titulo, `<p>Entregue estos datos. La contraseña no se volverá a mostrar y se cambia al ingresar por primera vez.</p><dl class="credencial"><dt>Usuario</dt><dd>${esc(usuario)}</dd><dt>Contraseña temporal</dt><dd>${esc(c)}</dd></dl>`, null, null);
}

/* ---------- Acciones ---------- */
Object.assign(A, {
  portada: (el) => portada(el.dataset.v),
  cambiarClave: () => cambiarClave(),
  async salir() {
    if (cola.length) return aviso(`No puede salir: hay ${plural(cola.length, 'venta', 'ventas')} por enviar al servidor.`, true);
    await RED.post('salir'); await RED.borrarEstado();
    limpiarVenta(); D = VACIO(); S = null; PANEL = null; await portada('entrar');
  },
  renovar() { whatsapp(S.contacto, `Hola, quiero renovar Cuadre para mi tienda «${ajustes().nombre}». Mi usuario es ${S.usuario.usuario}.`); },
  async revisarLicencia() { await cargarEstado(); pintar(); if (!lic().activa) aviso('Todavía aparece sin renovar.', true); },
  verCola() {
    modal('Ventas sin enviar', `<p>El servidor no aceptó estas ventas hechas sin conexión.</p><ul class="lista">${cola.filter((x) => x.error).map((x) => `<li><div><b>${fechaHora(x.datos.fecha)} · ${q(x.datos.total)}</b><small>${esc(x.datos.items.map((i) => `${num(i.cant)} ${i.nombre}`).join(', '))}</small><small class="mal">${esc(x.error)}</small></div><button type="button" class="peligro" data-a="descartarVenta" data-id="${esc(x.id)}">Descartar</button></li>`).join('')}</ul>`, 'Intentar de nuevo', async () => {
      for (const x of cola) { delete x.error; await RED.encolar(x); }
      await vaciarCola(); pintar();
      if (!cola.length) aviso('Ventas enviadas.');
    });
  },
  descartarVenta(el) {
    const x = cola.find((y) => y.id === el.dataset.id);
    confirmar('Descartar venta', `La venta de ${q(x.datos.total)} no quedará registrada y no se puede recuperar.`, 'Descartar', async () => { await RED.desencolar(x.id); cola = await RED.cola(); await cargarEstado(); pintar(); });
  },

  /* Usuarios de la tienda */
  agregarUsuario() {
    modal('Agregar usuario', `${entrada('nombre', 'Nombre', '', 'maxlength="60"')}${elegirRol(['cajero', 'encargado', 'bodega', 'dueno'])}${entrada('usuario', 'Usuario para ingresar', '', 'autocapitalize="none" spellcheck="false" maxlength="80"', 'Debe ser único, por ejemplo maria.latiendita')}${clave('clave', 'Contraseña', true, 'Al menos 8 caracteres')}`, 'Agregar usuario', async (f) => {
      META.equipo = await RED.post('equipo', { nombre: f.nombre.value, rol: f.rol.value, usuario: f.usuario.value, clave: f.clave.value }); pintar(); aviso('Usuario agregado.');
    });
  },
  claveUsuario(el) {
    const x = META.equipo.find((y) => y.id === el.dataset.id);
    modal('Contraseña de ' + x.nombre, clave('clave', 'Contraseña nueva', true, 'Se cerrará su sesión en todos los dispositivos'), 'Guardar', async (f) => { META.equipo = await RED.post('equipo', { id: x.id, clave: f.clave.value }); aviso('Contraseña cambiada.'); });
  },
  activarUsuario(el) {
    const x = META.equipo.find((y) => y.id === el.dataset.id), hacer = async () => { META.equipo = await RED.post('equipo', { id: x.id, activo: !x.activo }); pintar(); };
    return x.activo ? confirmar('Desactivar usuario', `${x.nombre} ya no podrá ingresar. Sus ventas se conservan.`, 'Desactivar', hacer) : hacer();
  },

  /* Super administrador */
  extender(el) {
    const t = tiendaDe(el), l = t.licencia;
    modal('Más tiempo para ' + t.nombre, `<p>${l.vencida ? 'Venció' : 'Vence'} el ${fechaLarga(l.vence)}. ${l.vencida ? 'El tiempo nuevo empieza hoy.' : 'El tiempo nuevo se suma al que le queda.'}</p>
      <label>Agregar<select name="meses">${opciones([[1, '1 mes'], [2, '2 meses'], [3, '3 meses'], [6, '6 meses'], [12, '1 año'], ['', 'Elegir la fecha de vencimiento']], 1)}</select></label>
      <label id="lHasta" hidden>Vence el<input name="hasta" type="date"></label>
      <label>Tipo<select name="plan">${opciones([['pagada', 'Pagada'], ['demo', 'Seguir en demo']], 'pagada')}</select></label>${entrada('nota', 'Nota', '', 'maxlength="120" placeholder="Número de recibo, motivo…"')}<p id="nuevoVence"></p>`, 'Dar más tiempo', async (f) => {
      const r = await RED.post('super/extender', { tienda: t.id, plan: f.plan.value, nota: f.nota.value, ...(f.meses.value ? { meses: Number(f.meses.value) } : { hasta: f.hasta.value || 'x' }) });
      await refrescarPanel(); aviso(`${t.nombre} vence ahora el ${fechaLarga(r.vence)}.`);
    });
    const f = $('#modal form'), ver = () => {
      $('#lHasta').hidden = !!f.meses.value;
      const fin = f.meses.value ? N.sumarMeses(Math.max(Date.now(), l.vence), Number(f.meses.value)) : f.hasta.value ? new Date(f.hasta.value + 'T12:00').getTime() : 0;
      $('#nuevoVence').innerHTML = fin ? `Quedará hasta el <b>${fechaLarga(fin)}</b>.` : '';
    };
    f.addEventListener('input', ver); ver();
  },
  async opcionesTienda(el) {
    const t = tiendaDe(el), h = await RED.get('super/historial?id=' + encodeURIComponent(t.id));
    modal(t.nombre, `<p class="intro">Creada el ${fechaLarga(t.creada)}. ${esc(t.telefono)}</p><div class="acciones"><button type="button" data-a="avisarTienda" data-id="${esc(t.id)}">Avisar por WhatsApp</button><button type="button" class="${t.licencia.suspendida ? '' : 'peligro'}" data-a="suspender" data-id="${esc(t.id)}">${t.licencia.suspendida ? 'Reactivar' : 'Suspender'}</button></div>
      <h3>Usuarios</h3><ul class="lista">${PANEL.usuarios.filter((x) => x.tienda === t.id).map((x) => filaUsuario(x, false)).join('')}</ul><button type="button" data-a="crearUsuario" data-tienda="${esc(t.id)}">Crear usuario en esta tienda</button>
      <h3>Historial de licencia</h3><ul class="lista">${h.map((x) => `<li><div><b>${esc(x.detalle)}</b><small>${fechaLarga(x.fecha)} · ${esc(x.por)}</small></div></li>`).join('')}</ul>`, null, null);
  },
  avisarTienda(el) {
    const t = tiendaDe(el), l = t.licencia;
    whatsapp(t.telefono, l.vencida ? `Hola, la licencia de Cuadre para «${t.nombre}» venció el ${fechaLarga(l.vence)}. Sus datos siguen guardados. ¿Desea renovarla?` : `Hola, le recordamos que ${l.plan === 'demo' ? 'su demo' : 'su licencia'} de Cuadre para «${t.nombre}» vence en ${plural(l.dias, 'día', 'días')}, el ${fechaLarga(l.vence)}. ¿Desea renovarla?`);
  },
  suspender(el) {
    const t = tiendaDe(el), s = !t.licencia.suspendida;
    confirmar(s ? 'Suspender tienda' : 'Reactivar tienda', s ? `Nadie de «${t.nombre}» podrá vender hasta reactivarla. Sus datos se conservan.` : `«${t.nombre}» podrá volver a vender${t.licencia.vencida ? ' cuando además le dé más tiempo' : ''}.`, s ? 'Suspender' : 'Reactivar', async () => { await RED.post('super/suspender', { tienda: t.id, suspendida: s }); await refrescarPanel(); });
  },
  claveNueva(el) {
    const x = PANEL.usuarios.find((y) => y.id === el.dataset.id);
    confirmar('Contraseña nueva', `La contraseña actual de ${x.nombre} dejará de funcionar. Antes de entregar la nueva, confirme que habla con esa persona.`, 'Crear contraseña', async () => { const r = await RED.post('super/clave', { id: x.id }); await refrescarPanel(); mostrarClave('Contraseña nueva', x.usuario, r.clave); return false; });
  },
  crearUsuario(el) {
    const fija = el.dataset.tienda, hay = PANEL.tiendas.length;
    modal('Crear usuario', `${elegirRol([...(hay ? ['cajero', 'encargado', 'bodega', 'dueno'] : []), ...(fija ? [] : ['super'])])}
      <label id="lTienda">Tienda<select name="tienda">${opciones([...PANEL.tiendas].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')).map((t) => [t.id, t.nombre]), fija || '')}</select></label>
      ${entrada('nombre', 'Nombre', '', 'maxlength="60"')}${entrada('usuario', 'Usuario o correo', '', 'autocapitalize="none" spellcheck="false" maxlength="80"', 'Debe ser único en toda la plataforma. Se creará una contraseña temporal')}`, 'Crear usuario', async (f) => {
      const r = await RED.post('super/usuario', { rol: f.rol.value, tienda: f.tienda.value, nombre: f.nombre.value, usuario: f.usuario.value });
      await refrescarPanel(); mostrarClave('Usuario creado', r.usuario, r.clave); return false;
    });
    const f = $('#modal form'), ver = () => { $('#lTienda').hidden = f.rol.value === 'super'; };
    f.addEventListener('input', ver); ver();
  },
  activarCuenta(el) {
    const x = PANEL.usuarios.find((y) => y.id === el.dataset.id), hacer = async () => { await RED.post('super/usuario', { id: x.id, activo: !x.activo }); await refrescarPanel(); };
    return x.activo ? confirmar('Desactivar usuario', `${x.nombre} ya no podrá ingresar. Lo que hizo se conserva.`, 'Desactivar', hacer) : hacer().then(cerrarModal);
  },
  crearTienda() {
    modal('Crear tienda', `<p>Empieza con un mes de demo.</p>${entrada('tienda', 'Nombre de la tienda', '', 'maxlength="60"')}<div class="par">${entrada('nombre', 'Dueño', '', 'maxlength="60"')}${entrada('telefono', 'WhatsApp', '', 'inputmode="tel" maxlength="20"')}</div>${entrada('usuario', 'Usuario o correo', '', 'autocapitalize="none" spellcheck="false" maxlength="80"')}`, 'Crear tienda', async (f) => {
      const usuario = f.usuario.value.trim().toLowerCase(), r = await RED.post('super/tienda', { tienda: f.tienda.value, nombre: f.nombre.value, telefono: f.telefono.value, usuario });
      await refrescarPanel(); mostrarClave('Tienda creada', usuario, r.clave); return false;
    });
  },
  configurarCorreo() {
    const c = PANEL.correo.config || { host: 'smtp.gmail.com', puerto: 465, usuario: '', de: '' }, gmail = c.host === 'smtp.gmail.com';
    modal('Correo para avisos', `<label>Servicio<select name="servicio">${opciones([['gmail', 'Gmail'], ['otro', 'Otro servidor']], gmail ? 'gmail' : 'otro')}</select></label>
      <div class="par" data-otro>${entrada('host', 'Servidor SMTP', c.host, 'autocapitalize="none" spellcheck="false"')}${entrada('puerto', 'Puerto', c.puerto, 'inputmode="numeric"', '465 o 587')}</div>
      ${entrada('usuario', 'Correo que envía', c.usuario, 'inputmode="email" autocapitalize="none" spellcheck="false" maxlength="120"')}
      <label>Contraseña<input name="clave" type="password" autocomplete="new-password"${PANEL.correo.config ? ' placeholder="Vacío conserva la actual"' : ''}><small data-gmail>En Gmail es una «contraseña de aplicación» de 16 letras. Se crea en myaccount.google.com/apppasswords y necesita la verificación en dos pasos.</small></label>
      ${entrada('prueba', 'Enviar una prueba a', '', 'inputmode="email" autocapitalize="none" spellcheck="false" maxlength="120"', 'Sólo se guarda si la prueba sale bien')}`, 'Probar y guardar', async (f) => {
      const g = f.servicio.value === 'gmail';
      await RED.post('super/correo', { host: g ? 'smtp.gmail.com' : f.host.value, puerto: g ? 465 : Number(f.puerto.value), usuario: f.usuario.value, clave: f.clave.value, prueba: f.prueba.value.trim() }, 60);
      await refrescarPanel(); aviso('Correo configurado. Revise que llegó la prueba.');
    });
    const f = $('#modal form'), ver = () => { const g = f.servicio.value === 'gmail'; $('[data-otro]', f).hidden = g; $('[data-gmail]', f).hidden = !g; };
    f.addEventListener('input', ver); ver();
  },
  configurar() {
    modal('Registro y contacto', `${entrada('contacto', 'WhatsApp para renovar', PANEL.contacto, 'inputmode="tel" maxlength="20"', 'Lo verán los dueños de todas las tiendas')}<label class="check"><input type="checkbox" name="registro"${PANEL.registro ? ' checked' : ''}> Cualquiera puede crear su tienda con un mes de demo</label>`, 'Guardar', async (f) => {
      await RED.post('super/config', { contacto: f.contacto.value, registro: f.registro.checked }); await refrescarPanel();
    });
  },
});

/* Quien cierra la ventana sin elegir contraseña vuelve al ingreso. */
$('#modal').addEventListener('close', () => { if (S?.usuario.temporal) { S = null; portada('entrar'); } });
