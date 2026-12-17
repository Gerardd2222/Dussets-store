#!/usr/bin/env bash
# Restaura una copia cifrada. Ejecutar como root:
#   bash deploy/restore.sh /var/backups/dussets/dussets-AAAA-MM-DD_HHMM.tar.gz.enc
# Con --probar solo descifra y revisa la copia (sin tocar la tienda): úsalo cada mes para comprobar que sirven.
set -euo pipefail
FILE="${1:?Uso: bash restore.sh ARCHIVO.tar.gz.enc [--probar]}"
MODE="${2:-}"
APP_DIR="${APP_DIR:-/home/dussets/Dussets-store}"
KEY="${BACKUP_KEY_FILE:-/root/.dussets-backup.key}"
[ -s "$KEY" ] || { echo "Falta la clave de las copias ($KEY). Si el servidor es nuevo, pégala desde tu gestor de contraseñas." >&2; exit 1; }
if [ -f "$FILE.sha256" ] && [ "$(sha256sum "$FILE" | awk '{print $1}')" != "$(cat "$FILE.sha256")" ]; then
  echo "La copia está alterada o incompleta (la huella no coincide). Usa otra." >&2
  exit 1
fi
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -md sha256 -pass "file:$KEY" -in "$FILE" | tar -xzf - -C "$tmp"
node -e 'const d=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")); if(d.version!==2) throw new Error("versión"); console.log(`Copia válida: ${d.users.length} cuentas, ${d.orders.length} pedidos, ${d.products.length} productos.`)' "$tmp/.data/db.json"
if [ "$MODE" = "--probar" ]; then
  echo "Prueba de restauración correcta (no se cambió nada)."
  exit 0
fi
read -r -p "Esto reemplaza la base actual de la tienda. Escribe RESTAURAR para seguir: " ok
[ "$ok" = "RESTAURAR" ] || { echo "Cancelado."; exit 1; }
su - dussets -c "pm2 stop dussets" || true
mv "$APP_DIR/.data" "$APP_DIR/.data-antes-de-restaurar-$(date +%s)"
cp -a "$tmp/.data" "$APP_DIR/.data"
chown -R dussets:dussets "$APP_DIR/.data"
su - dussets -c "pm2 start dussets"
echo "Restaurado. La base anterior quedó en $APP_DIR/.data-antes-de-restaurar-*"
