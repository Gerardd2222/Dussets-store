#!/usr/bin/env bash
# Crea .env.local con preguntas sencillas. Las claves secretas se generan solas y nada pasa por un chat.
# Ejecutar en el servidor, como el usuario dussets, dentro de la carpeta de la tienda:
#   bash deploy/configurar.sh
set -euo pipefail
cd "$(dirname "$0")/.."
ENV=.env.local

ask() { # ask VARIABLE "Pregunta" [obligatorio=1] [secreto=0]
  local var="$1" q="$2" req="${3:-1}" secret="${4:-0}" v=""
  while :; do
    if [ "$secret" = 1 ]; then read -r -s -p "$q: " v; echo; else read -r -p "$q: " v; fi
    v="$(printf '%s' "$v" | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//')"
    if [ -n "$v" ] || [ "$req" = 0 ]; then break; fi
    echo "  (obligatorio)"
  done
  printf -v "$var" '%s' "$v"
}

echo "== Configuración de Dussets Store =="
echo "Deja en blanco lo opcional. Puedes volver a ejecutar este script cuando quieras."
echo
ask DOMAIN "Tu dominio (ej. dussets.com)"
DOMAIN="${DOMAIN#https://}"; DOMAIN="${DOMAIN#http://}"; DOMAIN="${DOMAIN#www.}"; DOMAIN="${DOMAIN%/}"
while :; do
  ask ADMIN_EMAILS "Correos de los administradores (máximo 2, separados por coma)"
  n=$(printf '%s' "$ADMIN_EMAILS" | tr ',' '\n' | grep -c '@' || true)
  [ "$n" -ge 1 ] && [ "$n" -le 2 ] && break
  echo "  Escribe 1 o 2 correos."
done
echo
echo "-- Datos legales del vendedor (salen en Privacidad y Términos) --"
ask LEGAL_NAME "Nombre completo o razón social"
ask LEGAL_ID "Documento (ej. CC 1.234.567.890 o NIT 901.234.567-8)"
ask LEGAL_CITY "Ciudad"
ask LEGAL_EMAIL "Correo de contacto para clientes y datos personales"
ask LEGAL_PHONE "Teléfono de contacto (opcional)" 0
echo
echo "-- Correo (Resend) para recuperar contraseñas y avisos (opcional, se puede después) --"
ask RESEND_API_KEY "Clave de Resend (no se mostrará)" 0 1
EMAIL_FROM=""; EMAIL_PROVIDER=""
if [ -n "$RESEND_API_KEY" ]; then
  ask EMAIL_FROM "Remitente verificado (ej. Dussets Store <no-responder@$DOMAIN>)"
  EMAIL_PROVIDER=resend
fi
echo
echo "-- Wompi, claves de PRUEBA (opcional, se puede después) --"
ask WOMPI_PUBLIC_KEY "Llave pública (pub_test_...)" 0
ask WOMPI_PRIVATE_KEY "Llave privada (prv_test_..., no se mostrará)" 0 1
ask WOMPI_INTEGRITY_SECRET "Secreto de integridad (no se mostrará)" 0 1
ask WOMPI_EVENTS_SECRET "Secreto de eventos (no se mostrará)" 0 1

[ -f "$ENV" ] && cp "$ENV" "$ENV.antes-$(date +%s)" && chmod 600 "$ENV".antes-*
SESSION_SECRET=$(openssl rand -hex 32)
ADMIN_TOKEN=$(openssl rand -hex 24)
PAYMENT_TEST_WEBHOOK_SECRET=$(openssl rand -hex 32)
umask 077
cat > "$ENV" <<CONF
# Generado por deploy/configurar.sh el $(date '+%Y-%m-%d %H:%M'). No lo subas a GitHub ni lo compartas.
SESSION_SECRET=$SESSION_SECRET
ADMIN_TOKEN=$ADMIN_TOKEN
ADMIN_EMAILS=$ADMIN_EMAILS
PUBLIC_URL=https://$DOMAIN
COMMERCE_ENABLED=false
FORCE_HTTPS=true
ROBLOX_GATEWAY=live
DATA_FILE=.data/db.json
AI_PROVIDER=none
PAYMENT_TEST_WEBHOOK_SECRET=$PAYMENT_TEST_WEBHOOK_SECRET

LEGAL_NAME=$LEGAL_NAME
LEGAL_ID=$LEGAL_ID
LEGAL_CITY=$LEGAL_CITY
LEGAL_EMAIL=$LEGAL_EMAIL
LEGAL_PHONE=$LEGAL_PHONE

EMAIL_PROVIDER=$EMAIL_PROVIDER
RESEND_API_KEY=$RESEND_API_KEY
EMAIL_FROM=$EMAIL_FROM

WOMPI_PUBLIC_KEY=$WOMPI_PUBLIC_KEY
WOMPI_PRIVATE_KEY=$WOMPI_PRIVATE_KEY
WOMPI_INTEGRITY_SECRET=$WOMPI_INTEGRITY_SECRET
WOMPI_EVENTS_SECRET=$WOMPI_EVENTS_SECRET
MP_ACCESS_TOKEN=
MP_WEBHOOK_SECRET=
DLOCALGO_API_KEY=
DLOCALGO_SECRET_KEY=
DLOCALGO_ENV=sandbox
TURNSTILE_SITE_KEY=
TURNSTILE_SECRET_KEY=
CONF
chmod 600 "$ENV"
echo
echo "Listo: $ENV creado (solo lo puede leer este usuario)."
echo
echo "GUARDA ESTA CLAVE DEL PANEL en tu gestor de contraseñas (solo se usa la primera vez que cada"
echo "administrador entra a https://$DOMAIN/admin, para registrar su app de autenticación):"
echo
echo "   $ADMIN_TOKEN"
echo
echo "Ahora: npm ci && npm run build && pm2 start deploy/ecosystem.config.cjs && pm2 save"
echo "(si la tienda ya estaba encendida: pm2 reload dussets --update-env)"
