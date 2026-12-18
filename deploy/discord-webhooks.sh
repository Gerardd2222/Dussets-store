#!/usr/bin/env bash
# Guarda los webhooks de Discord en .env.local (sin mostrarlos), recarga la tienda y manda un mensaje de prueba.
# Ejecutar en el servidor como el usuario dussets:
#   bash ~/Dussets-store/deploy/discord-webhooks.sh
# En blanco = deja el valor que ya había.
set -euo pipefail
cd "$(dirname "$0")/.."
ENV=.env.local
[ -f "$ENV" ] || { echo "No existe $ENV: ejecuta primero deploy/configurar.sh" >&2; exit 1; }
cp -p "$ENV" "$ENV.antes-discord-$(date +%s)"

set_var() { # set_var NOMBRE valor
  local tmp; tmp="$(mktemp -p . .env.tmp.XXXXXX)"
  K="$1" V="$2" awk 'BEGIN{k=ENVIRON["K"]; v=ENVIRON["V"]; done=0}
    index($0, k"=")==1 {print k"="v; done=1; next} {print}
    END{if(!done) print k"="v}' "$ENV" > "$tmp"
  cat "$tmp" > "$ENV"; rm -f "$tmp"
}
valid() { [[ "$1" =~ ^https://(ptb\.|canary\.)?discord(app)?\.com/api/webhooks/[0-9]+/[A-Za-z0-9_-]+$ ]]; }
ask() { # ask NOMBRE "Pregunta"
  local v=""
  while :; do
    read -r -s -p "$2 (no se vera; Enter para dejarlo igual): " v; echo
    v="$(printf '%s' "$v" | tr -d '[:space:]')"
    if [ -z "$v" ]; then echo "   (sin cambios)"; return; fi
    if valid "$v"; then set_var "$1" "$v"; echo "   guardado"; return; fi
    echo "   Eso no parece una URL de webhook de Discord (https://discord.com/api/webhooks/...). Intenta otra vez."
  done
}
test_hook() { # test_hook NOMBRE "Canal"
  local url; url="$(grep -E "^$1=" "$ENV" | tail -1 | cut -d= -f2-)"
  [ -n "$url" ] || { echo "  $2: sin webhook"; return; }
  local code
  code=$(curl -s -o /dev/null -w '%{http_code}' -H 'content-type: application/json' \
    -d '{"username":"Dussets Store","allowed_mentions":{"parse":[]},"embeds":[{"title":"Conexion lista","description":"Mensaje de prueba: este canal ya recibe los avisos de dussetsstore.com. Puedes borrar este mensaje.","color":5793266}]}' \
    "$url?wait=true")
  if [ "$code" = "200" ]; then echo "  $2: mensaje de prueba enviado"; else echo "  $2: Discord respondio $code (revisa que el webhook exista)"; fi
}

echo "== Webhooks de Discord =="
echo "En Discord: canal -> Editar canal -> Integraciones -> Webhooks -> Nuevo webhook -> Copiar URL del webhook."
ask DISCORD_WEBHOOK_COMPRAS "URL del webhook del canal de COMPRAS"
ask DISCORD_WEBHOOK_VOUCHES "URL del webhook del canal de VOUCHES"
chmod 600 "$ENV"
echo
echo "Probando:"
test_hook DISCORD_WEBHOOK_COMPRAS "Compras"
test_hook DISCORD_WEBHOOK_VOUCHES "Vouches"
echo
pm2 reload dussets --update-env >/dev/null && pm2 save >/dev/null && echo "Tienda recargada. Desde ahora cada compra pagada y cada resena aprobada llegan a Discord."
