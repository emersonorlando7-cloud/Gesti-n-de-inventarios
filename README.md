# Cuadre · Plataforma de punto de venta

Punto de venta en la nube para varias tiendas de Guatemala. Cada tienda tiene sus usuarios, sus datos separados y un mes de demo. Un super administrador decide cuánto tiempo dura cada licencia.

## Usuarios

| Rol | Qué puede hacer |
| --- | --- |
| **Super administrador** | Ver todas las tiendas, dar más tiempo, suspender, crear tiendas y crear usuarios de cualquier rol. No ve las ventas de las tiendas. |
| **Dueño** | Todo lo de su tienda, incluidos reportes, usuarios y ajustes. |
| **Encargado** | Lleva la tienda en el día: vender, productos, precios, compras, inventarios, anulaciones y las cajas de todos. No ve reportes ni usuarios. |
| **Cajero** | Vender, fiar, cobrar abonos y cuadrar su propia caja. No ve costos ni ganancias. |
| **Bodega** | Recibir mercadería, contar existencias y generar inventarios. No vende ni ve costos. |

Los permisos los revisa el servidor, no sólo la pantalla.

## Cobro, caja e inventarios

- **Cobrar:** con el total en pantalla, escriba lo que recibe o toque un billete. El cambio aparece al momento, con los billetes y monedas que debe entregar. Tarjeta, transferencia, fiado y pagos combinados están en el botón de abajo.
- **Lector de código de barras:** funciona en Vender, Fiado y Caja, aunque el cursor esté en otro campo. Agrega el producto a la venta y se descuenta del inventario al cobrar.
- **Cuadre de caja:** queda guardado. Si no coincide, no se cierra sin una explicación, y al dueño le llega un correo con la diferencia y el motivo.
- **Reportes → Trazabilidad:** quién hizo cada venta, anulación, entrada, salida, cuadre y cambio de precio, inventario, cliente o usuario, y cuándo. Se filtra, se imprime y se descarga para Excel. Nadie puede modificarla desde la app, ni siquiera al borrar los datos de la tienda.
- **Inventario → Generar inventario:** completo, con movimiento o sin movimiento, entre las fechas que elija. Muestra existencia inicial, entradas, salidas, ajustes y final. Se imprime, se guarda en PDF o se descarga para Excel, y puede llevar una columna para contar a mano.

## Demo y licencias

1. Al registrarse, la tienda recibe **un mes gratis**. El dueño ve los días que le quedan.
2. **Siete días antes** de vencer aparece un aviso amarillo a todos los usuarios de la tienda. En el panel, la tienda pasa a «Por vencer» y hay un botón para escribirle por WhatsApp.
3. Al vencer se bloquean las ventas, pero **no se borra nada**. El dueño todavía puede descargar sus datos.
4. El super administrador pulsa **Dar más tiempo**: de 1 mes a 1 año, o una fecha exacta. Se suma a los días que quedaban y todo queda en el historial.

Después de instalar, entre como super administrador y ponga su WhatsApp en **Ajustes → Registro y contacto**. Sin él, los dueños no ven el botón para renovar. Ahí mismo puede cerrar el registro público.

## Subirlo a GitHub

1. Cree un repositorio en [github.com/new](https://github.com/new), sin README.
2. Elija **uploading an existing file** y arrastre el contenido de esta carpeta.
3. Pulse **Commit changes**.

GitHub sólo guarda el programa. GitHub Pages no sirve para esta versión porque necesita un servidor.

## Instalarlo en Ubuntu Server 26.04

La guía paso a paso está en [INSTALACION.pdf](INSTALACION.pdf). Incluye actualización, copias de seguridad y solución de problemas. En resumen:

```
sudo bash instalar/instalar.sh
```

El instalador crea el usuario `superadmin` con una contraseña temporal al azar y la muestra al terminar.

## Lo que debe saber

- **Sin internet** se puede seguir vendiendo si la app ya estaba abierta y la caja también. Las ventas se envían solas al volver la señal. Lo demás (productos, abonos, cuadre, reportes) necesita conexión.
- **Los avisos de vencimiento salen dentro de la app y en el panel.** El único correo automático es el de descuadre de caja.
- **Los pagos de las licencias se cobran por fuera.** El super administrador da el tiempo a mano.
- **No emite factura FEL.** El ticket es un comprobante interno; facturar ante la SAT requiere un certificador autorizado.
- **Las copias de la primera versión** se pueden cargar en Ajustes → Restaurar una copia.

## Para programadores

Node.js 22.13 o más nuevo y SQLite, sin dependencias que instalar.

```
npm run admin -- crear-inicial
npm start
```

Abre en `http://localhost:3000` y guarda los datos en `datos/`.

| Carpeta | Contenido |
| --- | --- |
| `publico/` | La app: `app.js` (pantallas), `cuentas.js` (ingreso y panel), `red.js` (conexión), `nucleo.js` (cálculos, también los usa el servidor) |
| `servidor/` | `index.js` (rutas), `cuentas.js` (usuarios y licencias), `tienda.js` (operaciones y permisos), `correo.js` (avisos), `base.js` (SQLite), `admin.js` (consola) |
| `instalar/` | Instalador, servicio, copia diaria y nginx |
