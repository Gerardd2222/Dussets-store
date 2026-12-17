#!/usr/bin/env bash
# Genera /etc/caddy/cloudflare-ips.caddy con los rangos oficiales de Cloudflare y recarga Caddy.
# Se ejecuta una vez en la instalación y luego cada semana (cron).
set -euo pipefail
OUT=/etc/caddy/cloudflare-ips.caddy
v4=$(curl -fsS --max-time 20 https://www.cloudflare.com/ips-v4 || true)
v6=$(curl -fsS --max-time 20 https://www.cloudflare.com/ips-v6 || true)
ranges=$(printf '%s\n%s\n' "$v4" "$v6" | grep -E '^[0-9a-fA-F:.]+/[0-9]+$' | tr '\n' ' ' || true)
if [ -z "$ranges" ]; then
  echo "No se pudo leer la lista de Cloudflare; se deja la anterior." >&2
  # Primera vez sin lista: archivo vacío para que Caddy arranque (se usa la IP de la conexión).
  [ -f "$OUT" ] || echo "# sin rangos de Cloudflare todavía" > "$OUT"
  exit 0
fi
tmp=$(mktemp)
{
  echo "trusted_proxies static $ranges"
  echo "client_ip_headers CF-Connecting-IP"
} > "$tmp"
install -m 644 "$tmp" "$OUT"
rm -f "$tmp"
systemctl reload caddy 2>/dev/null || true
echo "Rangos de Cloudflare actualizados en $OUT"
