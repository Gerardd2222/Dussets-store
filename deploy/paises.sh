#!/usr/bin/env bash
# De qué países son las visitas que ya quedaron en el registro del servidor. Ejecutar como root:
#   bash /home/dussets/Dussets-store/deploy/paises.sh
# Solo lee. Las IP no salen del servidor: se comparan con una lista pública de países que se descarga y se borra.
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
LOGS="${LOGS:-/var/log/caddy}"
[ -r "$LOGS" ] || { echo "No puedo leer $LOGS. Entra como root (no como dussets) y repite el comando."; exit 1; }
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
echo "Descargando la lista de países…"
(cd "$TMP" && npm pack --silent @ip-location-db/geo-whois-asn-country >/dev/null && tar -xzf ./*.tgz)
node "$DIR/paises.mjs" "$TMP/package" "$LOGS"
