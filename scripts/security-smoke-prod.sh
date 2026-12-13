#!/usr/bin/env bash
# Comprobaciones de seguridad en MODO PRODUCCIÓN contra una instancia local (nunca contra la tienda real).
# Uso:
#   npm run build
#   NODE_ENV=production DATA_FILE=/tmp/ds-prueba.json ADMIN_TOKEN=<clave de prueba> SESSION_SECRET=<otra> \
#     ROBLOX_GATEWAY=mock npx next start -p 3100 &
#   ADMIN_TOKEN=<la misma clave de prueba> bash scripts/security-smoke-prod.sh http://localhost:3100
set -u
P="${1:-http://localhost:3100}"
O="origin: $P"
ok=0; bad=0
check() { if [ "$2" = "$3" ]; then echo "  ok   $1"; ok=$((ok+1)); else echo "  FALLO $1 (esperado $3, llegó $2)"; bad=$((bad+1)); fi; }

echo "Cabeceras"
h=$(curl -sI "$P/")
check "HSTS" "$(echo "$h" | grep -ci '^strict-transport-security: max-age=63072000')" "1"
check "CSP con nonce y sin unsafe-eval" "$(echo "$h" | grep -i '^content-security-policy' | grep -c "nonce-.*strict-dynamic" )$(echo "$h" | grep -i '^content-security-policy' | grep -c unsafe-eval)" "10"
check "X-Frame-Options" "$(echo "$h" | grep -ci '^x-frame-options: DENY')" "1"

echo "HTTPS"
check "http a https en un dominio real" "$(curl -s -o /dev/null -w '%{http_code}' -H 'host: tienda.example' -H 'x-forwarded-proto: http' "$P/robux")" "308"
check "host inválido" "$(curl -s -o /dev/null -w '%{http_code}' -H 'host: evil.com/<x>' -H 'x-forwarded-proto: http' "$P/")" "400"

echo "Atajos de demostración apagados"
check "código en pantalla" "$(curl -s -o /dev/null -w '%{http_code}' -X POST "$P/api/auth/code" -H "$O" -H 'content-type: application/json' -d '{"email":"x@test.dev"}')" "503"
check "enlace de recuperación en pantalla" "$(curl -s -o /dev/null -w '%{http_code}' -X POST "$P/api/auth/forgot" -H "$O" -H 'content-type: application/json' -d '{"email":"x@test.dev"}')" "503"

echo "Fuerza bruta con IP falsificada (5 intentos permitidos)"
codes=""
for i in 1 2 3 4 5 6 7; do codes="$codes$(curl -s -o /dev/null -w '%{http_code}' -X POST "$P/api/admin/session" -H "$O" -H "x-forwarded-for: 10.1.0.$i, 127.0.0.1" -H 'content-type: application/json' -d '{"token":"no-es-la-clave-1234567890"}') "; done
check "el 6.º intento se bloquea aunque cambie la IP declarada" "$(echo $codes | awk '{print $6}')" "429"

echo "Cookies"
c=$(curl -s -D - -o /dev/null -X POST "$P/api/auth/register" -H "$O" -H 'content-type: application/json' -d "{\"email\":\"smoke-$RANDOM@test.dev\",\"username\":\"smoke$RANDOM\",\"password\":\"Cielo-Azul-2026\",\"acceptTerms\":true}" | grep -i '^set-cookie')
check "__Host- + Secure + HttpOnly" "$(echo "$c" | grep -c '__Host-ds_session=.*Secure; HttpOnly')" "1"

echo "Resultado: $ok correctas, $bad fallidas"
[ "$bad" = 0 ]
