#!/usr/bin/env bash
# Copia de seguridad CIFRADA de la base de la tienda (.data). Corre cada 6 horas por cron.
#  - Cifrado AES-256 con una clave que solo existe en el servidor (/root/.dussets-backup.key) y en tu gestor
#    de contraseñas. Sin esa clave nadie puede leer las copias (ni quien las robe).
#  - Guarda 30 días en /var/backups/dussets y, si configuras RCLONE_REMOTE, envía una copia fuera del servidor.
set -euo pipefail
APP_DIR="${APP_DIR:-/home/dussets/Dussets-store}"
DEST="${DEST:-/var/backups/dussets}"
KEY="${BACKUP_KEY_FILE:-/root/.dussets-backup.key}"
[ -f /etc/dussets-backup.env ] && . /etc/dussets-backup.env
[ -s "$KEY" ] || { echo "Falta la clave de las copias ($KEY). Ejecuta setup-ubuntu.sh o créala con: openssl rand -hex 32 > $KEY" >&2; exit 1; }
mkdir -p "$DEST"
chmod 700 "$DEST"
stamp=$(date +%Y-%m-%d_%H%M)
out="$DEST/dussets-$stamp.tar.gz.enc"
# La tienda escribe con archivo temporal + rename: el archivo nunca queda a medias.
tar -C "$APP_DIR" -czf - .data | openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -md sha256 -salt -pass "file:$KEY" -out "$out"
sha256sum "$out" | awk '{print $1}' > "$out.sha256"
chmod 600 "$out" "$out.sha256"
find "$DEST" -name 'dussets-*.tar.gz.enc*' -mtime +30 -delete
# Copia fuera del servidor (recomendado): rclone hacia Google Drive, Backblaze B2, etc. Ver docs/DEPLOY_VPS.md.
if [ -n "${RCLONE_REMOTE:-}" ] && command -v rclone >/dev/null; then
  rclone copy "$out" "$RCLONE_REMOTE" && rclone copy "$out.sha256" "$RCLONE_REMOTE" || echo "No se pudo subir la copia a $RCLONE_REMOTE" >&2
fi
echo "Copia cifrada lista: $out"
