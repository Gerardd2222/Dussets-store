#!/usr/bin/env bash
# Conecta dLocal Go: pide las claves (no se ven al escribirlas), las comprueba y reinicia la tienda.
# En el servidor, como el usuario dussets:   bash ~/Dussets-store/deploy/dlocalgo.sh
set -euo pipefail
cd "$(dirname "$0")/.."
ENV=.env.local
[ -f "$ENV" ] || { echo "No encuentro $ENV. Ejecuta primero deploy/configurar.sh" >&2; exit 1; }
get() { sed -n "s/^$1=//p" "$ENV" | tail -1 | tr -d "\"'\r "; }

if [ "$(get COMMERCE_ENABLED)" = "true" ]; then
  MODE=live; API=https://api.dlocalgo.com
  echo "La tienda vende de verdad: usa las claves de PRODUCCIÓN (Live) de dLocal Go."
else
  MODE=sandbox; API=https://api-sbx.dlocalgo.com
  echo "La tienda está en demostración: usa las claves de PRUEBA (Sandbox) de dLocal Go."
fi
echo "Están en el panel de dLocal Go → Integrations → API keys."
read -r -s -p "API key: " KEY; echo
read -r -s -p "Secret key: " SECRET; echo
KEY=$(printf '%s' "$KEY" | tr -d '[:space:]'); SECRET=$(printf '%s' "$SECRET" | tr -d '[:space:]')
for v in "$KEY" "$SECRET"; do
  [[ "$v" =~ ^[A-Za-z0-9._~+/=-]{8,200}$ ]] || { echo "Una clave está vacía o tiene caracteres raros. No cambié nada." >&2; exit 1; }
done

# Consulta un pago que no existe: con claves malas responde 401 o 403. La cabecera va por stdin para que
# las claves no aparezcan en la lista de procesos del servidor.
code=$(printf 'header = "Authorization: Bearer %s:%s"\n' "$KEY" "$SECRET" | curl -s -K - -m 20 -o /dev/null -w '%{http_code}' "$API/v1/payments/DP-0" || true)
case "$code" in
  401|403) echo "dLocal Go rechazó esas claves ($code). Revisa que sean las de $MODE. No cambié nada." >&2; exit 1 ;;
  000|5??) echo "No pude hablar con dLocal Go ($code). Intenta en unos minutos. No cambié nada." >&2; exit 1 ;;
esac

umask 077
cp "$ENV" "$ENV.antes-$(date +%s)"
tmp=$(mktemp "$ENV.XXXXXX")
grep -vE '^DLOCALGO_(API_KEY|SECRET_KEY|ENV)=' "$ENV" > "$tmp" || true
[ -z "$(tail -c1 "$tmp")" ] || echo >> "$tmp"
printf 'DLOCALGO_API_KEY=%s\nDLOCALGO_SECRET_KEY=%s\nDLOCALGO_ENV=%s\n' "$KEY" "$SECRET" "$MODE" >> "$tmp"
mv "$tmp" "$ENV"
echo "Claves guardadas ($MODE)."
if command -v pm2 >/dev/null; then pm2 reload dussets --update-env >/dev/null && echo "Tienda reiniciada."; fi
echo "Ahora haz una compra pequeña de prueba eligiendo México, Chile, Perú, Argentina o Brasil."
