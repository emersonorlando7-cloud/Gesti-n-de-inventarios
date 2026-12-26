#!/usr/bin/env bash
# Instala o actualiza Cuadre en Ubuntu Server 26.04.
#   sudo bash instalar/instalar.sh
# Se puede ejecutar de nuevo para actualizar: conserva los datos y hace una copia antes.
set -Eeuo pipefail
trap 'echo; echo "La instalación se detuvo en la línea $LINENO. Corrija el error de arriba y ejecute de nuevo." >&2' ERR

ORIGEN="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd / # el usuario cuadre no puede leer las carpetas personales
APP=/opt/cuadre
DATOS=/var/lib/cuadre
CONF=/etc/cuadre.env
SITIO=/etc/nginx/sites-available/cuadre
NODE=/usr/bin/node

paso() { printf '\n\033[1m==> %s\033[0m\n' "$1"; }
fallar() { echo "Error: $1" >&2; trap - ERR; exit 1; }

[[ $EUID -eq 0 ]] || fallar "ejecute con sudo: sudo bash instalar/instalar.sh"
[[ -t 0 ]] || fallar "ejecute el instalador directamente en una terminal; hace algunas preguntas."
[[ -f "$ORIGEN/servidor/index.js" ]] || fallar "no encuentro los archivos de Cuadre junto al instalador."
. /etc/os-release
[[ "${ID:-}" == ubuntu ]] || fallar "este instalador es para Ubuntu Server."
[[ "${VERSION_ID:-}" == 26.04 ]] || echo "Aviso: está hecho para Ubuntu 26.04 y este equipo tiene ${VERSION_ID:-otra versión}."

# ---------- Preguntas (sólo la primera vez) ----------
DOMINIO=""; PUERTO=3000
if [[ -f $CONF ]]; then
  . "$CONF"
  echo "Actualizando Cuadre${DOMINIO:+ en $DOMINIO}."
else
  echo "Dominio de la plataforma, por ejemplo tienda.midominio.com"
  echo "Debe apuntar ya a este servidor. Déjelo vacío para usar sólo la dirección IP, sin HTTPS."
  read -rp "Dominio: " DOMINIO
  DOMINIO="${DOMINIO,,}"
  [[ -z $DOMINIO || $DOMINIO =~ ^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$ ]] || fallar "ese dominio no es válido. Escríbalo sin https://"
fi

# ---------- Programas ----------
paso "Instalando programas"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get install -yq nodejs nginx curl ca-certificates
[[ -z $DOMINIO ]] || apt-get install -yq certbot python3-certbot-nginx
$NODE --disable-warning=ExperimentalWarning -e '
  const [a, b] = process.versions.node.split(".").map(Number);
  if (a < 22 || (a === 22 && b < 13)) throw new Error("Se necesita Node 22.13 o más nuevo; hay " + process.versions.node);
  new (require("node:sqlite").DatabaseSync)(":memory:").close();
' || fallar "el Node.js de este equipo no sirve para Cuadre. Instale Node 22.13 o más nuevo."

# ---------- Archivos y usuario ----------
paso "Copiando Cuadre"
id cuadre &>/dev/null || useradd --system --home-dir "$DATOS" --shell /usr/sbin/nologin cuadre
install -d -o cuadre -g cuadre -m 700 "$DATOS" "$DATOS/copias"
printf 'DOMINIO=%s\nPUERTO=%s\nCUADRE_DB=%s/cuadre.db\nTZ=America/Guatemala\n' "$DOMINIO" "$PUERTO" "$DATOS" > "$CONF"
chmod 644 "$CONF"

admin() { runuser -u cuadre -- env CUADRE_DB="$DATOS/cuadre.db" TZ=America/Guatemala $NODE --disable-warning=ExperimentalWarning "$APP/servidor/admin.js" "$@"; }
if [[ -f $DATOS/cuadre.db && -f $APP/servidor/admin.js ]]; then admin respaldo "$DATOS/copias"; fi

if [[ "$ORIGEN" != "$APP" ]]; then
  rm -rf "$APP.nuevo"
  install -d -m 755 "$APP.nuevo"
  cp -r "$ORIGEN/servidor" "$ORIGEN/publico" "$ORIGEN/package.json" "$APP.nuevo/"
  chown -R root:root "$APP.nuevo"
  chmod -R u=rwX,go=rX "$APP.nuevo"
  rm -rf "$APP.anterior"
  if [[ -d $APP ]]; then mv "$APP" "$APP.anterior"; fi
  mv "$APP.nuevo" "$APP"
fi

# ---------- Servicio ----------
paso "Configurando el servicio"
install -m 644 "$ORIGEN/instalar/cuadre.service" "$ORIGEN/instalar/cuadre-copia.service" "$ORIGEN/instalar/cuadre-copia.timer" /etc/systemd/system/
systemctl daemon-reload
systemctl enable -q cuadre.service
systemctl restart cuadre.service
systemctl enable -q --now cuadre-copia.timer
listo=no
for _ in {1..20}; do
  if curl -fsS "http://127.0.0.1:$PUERTO/api/salud" &>/dev/null; then listo=si; break; fi
  sleep 1
done
[[ $listo == si ]] || { journalctl -u cuadre -n 30 --no-pager; fallar "Cuadre no arrancó. Arriba está el motivo."; }

# ---------- Página web ----------
paso "Configurando nginx"
if [[ ! -f $SITIO ]]; then
  if [[ -n $DOMINIO ]]; then ESCUCHA=""; NOMBRE=$DOMINIO; else ESCUCHA=" default_server"; NOMBRE=_; rm -f /etc/nginx/sites-enabled/default; fi
  sed -e "s/@ESCUCHA@/$ESCUCHA/g" -e "s/@NOMBRE@/$NOMBRE/" -e "s/@PUERTO@/$PUERTO/" "$ORIGEN/instalar/nginx.conf" > "$SITIO"
  ln -sf "$SITIO" /etc/nginx/sites-enabled/cuadre
fi
nginx -t
systemctl enable -q nginx
systemctl reload-or-restart nginx
if command -v ufw >/dev/null && ufw status | grep -q '^Status: active'; then ufw allow 'Nginx Full' >/dev/null; fi

if [[ -n $DOMINIO && ! -d /etc/letsencrypt/live/$DOMINIO ]]; then
  paso "Activando HTTPS"
  echo "Let's Encrypt le pedirá un correo y aceptar sus condiciones."
  certbot --nginx -d "$DOMINIO" --redirect || {
    echo "No se pudo activar HTTPS. Revise que $DOMINIO apunte a este servidor y que los puertos 80 y 443 estén abiertos."
    echo "Después ejecute: sudo certbot --nginx -d $DOMINIO --redirect"
  }
fi

# ---------- Super administrador ----------
ACCESO=/root/cuadre-acceso.txt
if ! admin hay-super; then
  paso "Creando el super administrador"
  (umask 077; admin crear-inicial > "$ACCESO")
fi

paso "Cuadre está listo"
if [[ -n $DOMINIO && -d /etc/letsencrypt/live/$DOMINIO ]]; then echo "Ábralo en https://$DOMINIO"
elif [[ -n $DOMINIO ]]; then echo "Ábralo en http://$DOMINIO (todavía sin HTTPS)"
else
  echo "Ábralo en http://$(hostname -I | awk '{print $1}')"
  echo "Sin dominio no hay HTTPS: úselo sólo en su red local. No podrá instalarse como app, usar la cámara ni abrirse sin conexión."
fi
if [[ -f $ACCESO ]]; then
  echo
  echo "Entre con estos datos. Le pedirá cambiar la contraseña la primera vez:"
  echo
  cat "$ACCESO"
  echo
  echo "Quedaron guardados en $ACCESO, que sólo puede leer root. Bórrelo después de entrar: sudo rm $ACCESO"
fi
