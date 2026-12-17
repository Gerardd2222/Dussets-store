#!/usr/bin/env bash
# Copia de seguridad de la base de la tienda (.data). La deja comprimida en /var/backups/dussets y
# guarda 30 días. Corre todos los días por cron (lo programa setup-ubuntu.sh).
set -euo pipefail
APP_DIR="${APP_DIR:-/home/dussets/Dussets-store}"
DEST="${DEST:-/var/backups/dussets}"
mkdir -p "$DEST"
chmod 700 "$DEST"
stamp=$(date +%Y-%m-%d_%H%M)
# Copia consistente: la tienda escribe con un archivo temporal + rename, así que el archivo nunca queda a medias.
tar -C "$APP_DIR" -czf "$DEST/dussets-$stamp.tar.gz" .data
chmod 600 "$DEST/dussets-$stamp.tar.gz"
find "$DEST" -name 'dussets-*.tar.gz' -mtime +30 -delete
echo "Copia lista: $DEST/dussets-$stamp.tar.gz"
