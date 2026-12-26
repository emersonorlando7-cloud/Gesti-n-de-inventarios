/* Correos de la plataforma. Se guardan en una bandeja de salida y se reintentan: si no hay internet, no se pierden. */
const net = require('node:net');
const tls = require('node:tls');
const crypto = require('node:crypto');
const { Fallo } = require('./base.js');

const DIA = 86400000, ESPERA = 20000, POR_DIA = 30;
const esCorreo = (v) => typeof v === 'string' && v.length <= 120 && /^[^\s@<>,;:"()[\]\\]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(v);
const esLocal = (host) => ['localhost', '127.0.0.1', '::1'].includes(host);

/* Habla SMTP con el servidor de correo. La contraseña sólo viaja cifrada. */
async function enviarSMTP(cfg, { para, asunto, texto }) {
  let socket, resto = '', lineas = [], esperando = null, roto = null;
  const fallar = (e) => { roto ||= e; esperando?.mal(roto); esperando = null; };
  function escuchar(s) {
    socket = s; resto = ''; lineas = [];
    s.setEncoding('utf8'); s.setTimeout(ESPERA);
    s.on('timeout', () => s.destroy(new Error('el servidor no respondió')));
    s.on('error', fallar); s.on('close', () => fallar(new Error('se cortó la conexión')));
    s.on('data', (d) => {
      resto += d;
      if (resto.length > 65536) return s.destroy(new Error('respuesta demasiado larga'));
      for (let i; (i = resto.indexOf('\n')) >= 0;) {
        const l = resto.slice(0, i).trimEnd(); resto = resto.slice(i + 1); lineas.push(l);
        if (/^\d{3}( |$)/.test(l)) { const r = lineas; lineas = []; esperando?.ok({ codigo: Number(l.slice(0, 3)), texto: r.join('\n') }); esperando = null; }
      }
    });
  }
  const respuesta = () => new Promise((ok, mal) => { if (roto) mal(roto); else esperando = { ok, mal }; });
  async function pedir(linea, bien) {
    const r = respuesta();
    if (linea !== null && !roto) socket.write(linea + '\r\n');
    const x = await r;
    if (!bien.includes(x.codigo)) throw Object.assign(new Error(x.texto.slice(0, 200)), { codigo: x.codigo });
    return x.texto;
  }
  const cifrado = (opciones) => new Promise((ok, mal) => {
    const s = tls.connect({ ...opciones, servername: net.isIP(cfg.host) ? '' : cfg.host }, () => { s.removeAllListeners('timeout'); s.off('error', mal); ok(s); });
    s.once('error', mal); s.setTimeout(ESPERA, () => s.destroy(new Error('el servidor no respondió')));
  });
  try {
    if (cfg.puerto === 465) escuchar(await cifrado({ host: cfg.host, port: cfg.puerto }));
    else escuchar(net.connect({ host: cfg.host, port: cfg.puerto }));
    await pedir(null, [220]);
    const sabe = await pedir('EHLO cuadre.local', [250]);
    if (cfg.puerto !== 465 && /STARTTLS/i.test(sabe)) {
      await pedir('STARTTLS', [220]);
      const plano = socket;
      for (const e of ['data', 'timeout', 'error', 'close']) plano.removeAllListeners(e);
      escuchar(await cifrado({ socket: plano }));
      await pedir('EHLO cuadre.local', [250]);
    } else if (cfg.puerto !== 465 && !esLocal(cfg.host)) throw new Error('el servidor no ofrece conexión segura');
    if (cfg.usuario) {
      await pedir('AUTH LOGIN', [334]);
      await pedir(Buffer.from(cfg.usuario).toString('base64'), [334]);
      await pedir(Buffer.from(cfg.clave).toString('base64'), [235]);
    }
    await pedir(`MAIL FROM:<${cfg.de}>`, [250]);
    for (const p of para) await pedir(`RCPT TO:<${p}>`, [250, 251]);
    await pedir('DATA', [354]);
    const b64 = (s) => Buffer.from(s).toString('base64');
    // Un asunto con tildes se parte en trozos de 45 bytes, como pide el estándar.
    const trozos = []; let t = '';
    for (const c of asunto.replace(/\s+/g, ' ')) { if (Buffer.byteLength(t + c) > 45) { trozos.push(t); t = ''; } t += c; }
    trozos.push(t);
    await pedir([`From: Cuadre <${cfg.de}>`, `To: ${para.join(', ')}`, `Subject: ${trozos.map((x) => `=?UTF-8?B?${b64(x)}?=`).join('\r\n ')}`,
      `Date: ${new Date().toUTCString().replace('GMT', '+0000')}`, `Message-ID: <${crypto.randomUUID()}@${cfg.de.split('@')[1]}>`,
      'MIME-Version: 1.0', 'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: base64', 'Auto-Submitted: auto-generated', '',
      ...b64(texto).match(/.{1,76}/g), '.'].join('\r\n'), [250]);
    socket.write('QUIT\r\n');
  } catch (e) {
    if ([534, 535].includes(e.codigo)) throw new Error('El usuario o la contraseña del correo no son correctos. En Gmail se usa una «contraseña de aplicación».');
    if (e.codigo) throw new Error('El servidor de correo rechazó el envío: ' + e.message);
    throw new Error(`No se pudo conectar con ${cfg.host}:${cfg.puerto} (${e.code || e.message}).`);
  } finally { socket?.end(); setTimeout(() => socket?.destroy(), 2000).unref(); }
}

function correos(B, bitacora, ahora = Date.now) {
  const { q } = B;
  const config = () => { const t = B.config('correo'); return t ? JSON.parse(t) : null; };
  let trabajando = null;

  function leerConfig(d) {
    const viejo = config() || {}, host = String(d.host ?? '').trim().toLowerCase(), usuario = String(d.usuario ?? '').trim(), puerto = Number(d.puerto);
    if (!/^[a-z0-9.:-]{3,100}$/.test(host)) throw new Fallo('Revise el servidor de correo.');
    if (!Number.isInteger(puerto) || puerto < 1 || puerto > 65535) throw new Fallo('Revise el puerto.');
    if (/[\r\n]/.test(usuario) || usuario.length > 120) throw new Fallo('Revise el usuario del correo.');
    const de = String(d.de || usuario).trim();
    if (!esCorreo(de)) throw new Fallo('Escriba el correo que envía los avisos.');
    // Google muestra la contraseña de aplicación en grupos separados por espacios.
    let clave = typeof d.clave === 'string' ? d.clave.slice(0, 200) : '';
    if (host === 'smtp.gmail.com') clave = clave.replace(/\s/g, '');
    if (!clave && viejo.host === host && viejo.puerto === puerto && viejo.usuario === usuario) clave = viejo.clave;
    if (usuario && !clave) throw new Fallo('Escriba la contraseña del correo.');
    return { host, puerto, usuario, clave, de };
  }

  return {
    esCorreo,
    /* Lo que puede ver el super administrador: nunca la contraseña. */
    resumen() {
      const c = config(), pendientes = q('SELECT count(*) n, max(error) error FROM correos WHERE enviado = 0').get();
      return { config: c && { host: c.host, puerto: c.puerto, usuario: c.usuario, de: c.de }, pendientes: pendientes.n, error: pendientes.error || '' };
    },
    /* Sólo se guarda si el correo de prueba salió. */
    async configurar(d) {
      const c = leerConfig(d);
      if (!esCorreo(d.prueba)) throw new Fallo('Escriba a qué correo enviar la prueba.');
      try { await enviarSMTP(c, { para: [d.prueba], asunto: 'Prueba de Cuadre', texto: 'Los avisos por correo de Cuadre están funcionando.' }); }
      catch (e) { throw new Fallo(e.message); }
      B.ponerConfig('correo', JSON.stringify(c));
      q('UPDATE correos SET proximo = 0 WHERE enviado = 0').run();
      this.despachar();
      return {};
    },
    /* Se llama dentro de la misma transacción que guarda el cuadre. Devuelve qué pasará con el aviso. */
    encolar(tienda, para, asunto, texto) {
      const a = [...new Set(para.map((x) => x.toLowerCase()))].filter(esCorreo).slice(0, 5);
      if (!a.length) return 'sinDestino';
      if (q('SELECT count(*) n FROM correos WHERE tienda = ? AND creado > ?').get(tienda, ahora() - DIA).n >= POR_DIA) return 'limite';
      q('INSERT INTO correos (tienda, para, asunto, texto, creado) VALUES (?, ?, ?, ?, ?)').run(tienda, a.join(','), asunto, texto, ahora());
      return config() ? 'enviando' : 'sinServidor';
    },
    /* Envía lo pendiente. Cada fallo espera más que el anterior y a los 7 días se abandona, con constancia. */
    despachar: () => (trabajando ||= (async () => {
      const c = config();
      for (const m of q('SELECT * FROM correos WHERE enviado = 0 AND proximo <= ? ORDER BY id LIMIT 50').all(ahora())) {
        let error = c ? '' : 'El correo de la plataforma no está configurado.';
        if (c) try { await enviarSMTP(c, { ...m, para: m.para.split(',') }); } catch (e) { error = e.message; }
        B.tx(() => {
          if (!error) {
            q('UPDATE correos SET enviado = ?, error = ? WHERE id = ?').run(ahora(), '', m.id);
            bitacora(m.tienda, null, 'cuadre', `Correo enviado a ${m.para}: ${m.asunto}`);
          } else if (m.creado < ahora() - 7 * DIA) {
            q('DELETE FROM correos WHERE id = ?').run(m.id);
            bitacora(m.tienda, null, 'cuadre', `No se pudo enviar el correo a ${m.para}: ${m.asunto}. ${error}`);
          } else q('UPDATE correos SET intentos = intentos + 1, proximo = ?, error = ? WHERE id = ?').run(ahora() + Math.min(6 * 3600000, 60000 * 2 ** m.intentos), error, m.id);
        });
      }
      q('DELETE FROM correos WHERE enviado > 0 AND enviado < ?').run(ahora() - 30 * DIA);
    })().catch((e) => console.error('Correo:', e)).finally(() => { trabajando = null; })),
  };
}

module.exports = { correos, esCorreo };
