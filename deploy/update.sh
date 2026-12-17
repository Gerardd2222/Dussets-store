#!/usr/bin/env bash
# Actualiza la tienda con la última versión de GitHub. Ejecutar como el usuario dussets:
#   bash ~/Dussets-store/deploy/update.sh
set -euo pipefail
cd "$(dirname "$0")/.."
echo "1/4 Copia de seguridad antes de actualizar"
sudo /usr/local/bin/dussets-backup || echo "(sin copia: revisa backup.sh)"
echo "2/4 Bajando la última versión"
git pull --ff-only
echo "3/4 Instalando y compilando"
npm ci --no-audit --no-fund
npm run build
echo "4/4 Reiniciando la tienda"
pm2 reload deploy/ecosystem.config.cjs --update-env
pm2 save
echo "Preparando imágenes (en segundo plano)"
sleep 5
nohup node deploy/warm-cache.mjs http://127.0.0.1:3000 > ~/warm-cache.log 2>&1 &
echo "Listo. Revisa: pm2 logs dussets --lines 30"
