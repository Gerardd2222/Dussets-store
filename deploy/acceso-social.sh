#!/usr/bin/env bash
# Conecta "Continuar con Google" y "Continuar con Discord": pide las claves, las guarda y reinicia la tienda.
# En el servidor, como el usuario dussets:   bash ~/Dussets-store/deploy/acceso-social.sh
set -euo pipefail
cd "$(dirname "$0")/.."
ENV=.env.local
[ -f "$ENV" ] || { echo "No encuentro $ENV. Ejecuta primero deploy/configurar.sh" >&2; exit 1; }
URL=$(sed -n 's/^PUBLIC_URL=//p' "$ENV" | tail -1 | tr -d "\"'\r "); URL=${URL%/}
[[ "$URL" == https://* ]] || { echo "Falta PUBLIC_URL=https://tu-dominio en $ENV. No cambié nada." >&2; exit 1; }

NEW=""; DROP=""
ask() { # nombre visible, prefijo de la variable, ruta, formato del Client ID
  local id secret
  echo; echo "── $1 (deja vacío y pulsa Enter para no cambiarlo)"
  echo "   URL de redirección que debe estar registrada: $URL/api/auth/social/$3/volver"
  read -r -p "   Client ID: " id; id=$(printf '%s' "$id" | tr -d '[:space:]')
  [ -n "$id" ] || return 0
  [[ "$id" =~ $4 ]] || { echo "Ese Client ID de $1 no tiene el formato esperado. No cambié nada." >&2; exit 1; }
  read -r -s -p "   Client Secret (no se ve al pegarlo): " secret; echo; secret=$(printf '%s' "$secret" | tr -d '[:space:]')
  [[ "$secret" =~ ^[A-Za-z0-9._~+/=-]{16,200}$ ]] || { echo "El Client Secret de $1 está vacío o tiene caracteres raros. No cambié nada." >&2; exit 1; }
  NEW+="$2_CLIENT_ID=$id"$'\n'"$2_CLIENT_SECRET=$secret"$'\n'
  DROP+="${DROP:+|}$2"
}
ask Google GOOGLE google '^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$'
ask Discord DISCORD discord '^[0-9]{15,22}$'
[ -n "$NEW" ] || { echo "No escribiste ninguna clave. No cambié nada."; exit 0; }

umask 077
cp "$ENV" "$ENV.antes-$(date +%s)"
tmp=$(mktemp "$ENV.XXXXXX")
grep -vE "^($DROP)_CLIENT_(ID|SECRET)=" "$ENV" > "$tmp" || true
[ -z "$(tail -c1 "$tmp")" ] || echo >> "$tmp"
printf '%s' "$NEW" >> "$tmp"
mv "$tmp" "$ENV"
echo "Claves guardadas."
if command -v pm2 >/dev/null; then pm2 reload dussets --update-env >/dev/null && echo "Tienda reiniciada."; fi
echo "Prueba los botones en $URL/entrar"
