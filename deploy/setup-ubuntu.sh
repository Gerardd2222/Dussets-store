#!/usr/bin/env bash
# Prepara un VPS nuevo con Ubuntu 24.04 para la tienda. Ejecutar UNA vez como root:
#   bash setup-ubuntu.sh tudominio.com tucorreo@ejemplo.com https://github.com/USUARIO/REPO.git
# Instala: Node.js 22, PM2, Caddy (HTTPS automático), firewall, copias de seguridad diarias,
# actualizaciones de seguridad automáticas y memoria de intercambio. No arranca la tienda:
# falta crear .env.local con tus claves (ver docs/DEPLOY_VPS.md).
set -euo pipefail

DOMAIN="${1:?Falta el dominio. Uso: bash setup-ubuntu.sh tudominio.com tucorreo@ejemplo.com URL-del-repo}"
EMAIL="${2:?Falta el correo (para el certificado HTTPS)}"
REPO="${3:?Falta la URL del repositorio de GitHub}"
APP_USER=dussets
APP_DIR=/home/$APP_USER/Dussets-store
[ "$(id -u)" -eq 0 ] || { echo "Ejecuta este script como root (sudo -i)" >&2; exit 1; }
DOMAIN="${DOMAIN#https://}"; DOMAIN="${DOMAIN#http://}"; DOMAIN="${DOMAIN#www.}"; DOMAIN="${DOMAIN%/}"
[[ "$DOMAIN" =~ ^[a-z0-9.-]+\.[a-z]{2,}$ ]] || { echo "Dominio inválido: $DOMAIN" >&2; exit 1; }

echo "== 1/9 Sistema al día"
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get upgrade -y
apt-get install -y curl git ufw ca-certificates gnupg debian-keyring debian-archive-keyring apt-transport-https unattended-upgrades fail2ban
dpkg-reconfigure -f noninteractive unattended-upgrades

echo "== 2/9 Memoria de intercambio (para compilar sin quedarse sin RAM)"
if ! swapon --show | grep -q .; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  grep -q '/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

echo "== 3/9 Node.js 22 y PM2"
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 22 ]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi
npm install -g pm2@latest

echo "== 4/9 Caddy (servidor HTTPS)"
if ! command -v caddy >/dev/null; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -y
  apt-get install -y caddy
fi

echo "== 5/9 Usuario de la tienda ($APP_USER)"
id "$APP_USER" >/dev/null 2>&1 || adduser --disabled-password --gecos "" "$APP_USER"
if [ ! -d "$APP_DIR/.git" ]; then
  sudo -u "$APP_USER" git clone "$REPO" "$APP_DIR"
fi

echo "== 6/9 Caddy con tu dominio"
mkdir -p /var/log/caddy && chown caddy:caddy /var/log/caddy
sed -e "s/TU-DOMINIO.COM/$DOMAIN/g" -e "s/TU-CORREO/$EMAIL/g" "$APP_DIR/deploy/Caddyfile" > /etc/caddy/Caddyfile
install -m 755 "$APP_DIR/deploy/update-cloudflare-ips.sh" /usr/local/bin/dussets-cloudflare-ips
/usr/local/bin/dussets-cloudflare-ips
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
systemctl enable caddy
systemctl restart caddy

echo "== 7/9 Copias de seguridad cifradas cada 6 horas"
if [ ! -s /root/.dussets-backup.key ]; then
  umask 077
  openssl rand -hex 32 > /root/.dussets-backup.key
  NEW_BACKUP_KEY=1
fi
chmod 600 /root/.dussets-backup.key
install -m 755 "$APP_DIR/deploy/backup.sh" /usr/local/bin/dussets-backup
install -m 755 "$APP_DIR/deploy/restore.sh" /usr/local/bin/dussets-restore
echo "$APP_USER ALL=(root) NOPASSWD: /usr/local/bin/dussets-backup" > /etc/sudoers.d/dussets-backup
chmod 440 /etc/sudoers.d/dussets-backup
cat > /etc/cron.d/dussets <<CRON
# Copia cifrada cada 6 horas; prueba de restauración el día 1 de cada mes; lista de Cloudflare cada lunes.
17 */6 * * * root APP_DIR=$APP_DIR /usr/local/bin/dussets-backup >>/var/log/dussets-backup.log 2>&1
45 5 1 * * root APP_DIR=$APP_DIR bash -c 'f=\$(ls -t /var/backups/dussets/*.enc | head -1); /usr/local/bin/dussets-restore "\$f" --probar' >>/var/log/dussets-restore-test.log 2>&1
40 4 * * 1 root /usr/local/bin/dussets-cloudflare-ips >/dev/null 2>&1
CRON

echo "== 8/9 Firewall: solo SSH, HTTP y HTTPS"
if [ -f /etc/iptables/rules.v4 ] && grep -q "REJECT" /etc/iptables/rules.v4; then
  # Imágenes de Oracle Cloud: traen reglas iptables propias que rechazan todo salvo SSH (ufw no las reemplaza).
  # Se abren 80 y 443 antes de esa regla y se guardan para que sobrevivan al reinicio.
  for port in 80 443; do
    iptables -C INPUT -p tcp --dport "$port" -m state --state NEW -j ACCEPT 2>/dev/null || iptables -I INPUT 1 -p tcp --dport "$port" -m state --state NEW -j ACCEPT
  done
  command -v netfilter-persistent >/dev/null && netfilter-persistent save
else
  ufw allow OpenSSH
  ufw allow 80/tcp
  ufw allow 443/tcp
  ufw --force enable
fi

echo "== 9/9 PM2 arranca la tienda al encender el servidor"
env PATH="$PATH:/usr/bin" pm2 startup systemd -u "$APP_USER" --hp "/home/$APP_USER" >/dev/null

if [ "${NEW_BACKUP_KEY:-0}" = "1" ]; then
  echo
  echo "IMPORTANTE: guarda esta clave de las copias de seguridad en tu gestor de contraseñas."
  echo "Sin ella no se pueden abrir las copias si el servidor se daña:"
  cat /root/.dussets-backup.key
  echo
fi

cat <<MSG

Servidor listo. Siguientes pasos (docs/DEPLOY_VPS.md, paso 5):
  1) su - $APP_USER
  2) cd ~/Dussets-store && cp .env.example .env.local && nano .env.local   (pon tus claves)
  3) npm ci && npm run build
  4) pm2 start deploy/ecosystem.config.cjs && pm2 save
Luego abre https://$DOMAIN
MSG
