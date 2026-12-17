# Publicar Dussets Store en un VPS de Hostinger

Guía paso a paso, sin saber de servidores. Tiempo aproximado: 1 hora la primera vez.

Al terminar tendrás:

```
Visitante ──► Cloudflare (gratis: caché de imágenes y protección) ──► tu VPS
                                                                       ├─ Caddy  (HTTPS automático)
                                                                       └─ PM2    (mantiene la tienda encendida)
                                                                            └─ Dussets Store + base de datos (.data)
                                                                               └─ copia de seguridad diaria
```

Archivos que usa esta guía (carpeta `deploy/`):

| Archivo | Para qué sirve |
|---|---|
| `setup-ubuntu.sh` | Prepara el servidor una sola vez (Node.js, Caddy, firewall, copias, etc.) |
| `Caddyfile` | HTTPS automático y caché de imágenes |
| `ecosystem.config.cjs` | Mantiene la tienda encendida y la reinicia si se cae |
| `backup.sh` | Copia de seguridad diaria de la base (guarda 30 días) |
| `update.sh` | Publica una versión nueva con un solo comando |
| `warm-cache.mjs` | Prepara todas las imágenes para que nadie las vea "cargando" |
| `update-cloudflare-ips.sh` | Mantiene al día la lista de Cloudflare (para ver la IP real de cada visitante) |

---

## 1. Comprar el VPS

1. En Hostinger: **VPS → KVM 2** (2 núcleos, 8 GB de RAM) alcanza de sobra para empezar.
2. Sistema operativo: **Ubuntu 24.04** "limpio" (sin panel de control).
3. Ubicación: la más cercana a tus clientes que te ofrezcan (Estados Unidos o Brasil para Latinoamérica).
4. Pon una **contraseña de root larga** y guárdala en un lugar seguro (gestor de contraseñas). No la compartas por chat.
5. Anota la **IP** del VPS (algo como `123.45.67.89`).

## 2. Apuntar el dominio al VPS

En Hostinger → **Dominios → tu dominio → DNS / Nameservers → Administrar registros DNS**:

| Tipo | Nombre | Apunta a | TTL |
|---|---|---|---|
| A | `@` | la IP del VPS | 3600 |
| A | `www` | la IP del VPS | 3600 |

Borra otros registros `A` o `CNAME` de `@` y `www` que Hostinger haya puesto por defecto (por ejemplo, el de su página de "parking").
El cambio puede tardar desde minutos hasta unas horas.

## 3. Entrar al VPS desde tu PC

En Windows abre **PowerShell** y escribe (cambia la IP):

```bash
ssh root@123.45.67.89
```

La primera vez pregunta si confías en el servidor: escribe `yes`. Luego pide la contraseña de root (al escribirla no se ve nada; es normal).

## 4. Bajar la tienda y preparar el servidor

Copia y pega estos bloques **uno por uno**, dentro del VPS.

**4.1 Usuario de la tienda y llave para GitHub** (tu repositorio es privado: el servidor necesita una llave de solo lectura):

```bash
apt update && apt install -y git
adduser --disabled-password --gecos "" dussets
sudo -u dussets mkdir -p -m 700 /home/dussets/.ssh
sudo -u dussets ssh-keygen -t ed25519 -N "" -f /home/dussets/.ssh/id_ed25519
cat /home/dussets/.ssh/id_ed25519.pub
```

Copia la línea que empieza por `ssh-ed25519` y en GitHub ve a tu repositorio → **Settings → Deploy keys → Add deploy key**.
Título: `VPS Hostinger`. Pega la llave. **No** marques "Allow write access". Guarda.

**4.2 Bajar el código:**

```bash
sudo -u dussets bash -c 'ssh-keyscan github.com >> ~/.ssh/known_hosts && git clone git@github.com:Gerardd2222/Dussets-store.git ~/Dussets-store'
```

**4.3 Preparar el servidor** (cambia `tudominio.com` y el correo; el correo solo lo usa Let's Encrypt para avisos del certificado):

```bash
bash /home/dussets/Dussets-store/deploy/setup-ubuntu.sh tudominio.com tucorreo@gmail.com git@github.com:Gerardd2222/Dussets-store.git
```

Tarda unos minutos. Instala Node.js 22, PM2, Caddy, el firewall (solo deja entrar SSH, HTTP y HTTPS), las copias de
seguridad diarias, las actualizaciones de seguridad automáticas y memoria de intercambio. Al final dice "Servidor listo".

## 5. Tus claves y la primera publicación

```bash
su - dussets
cd ~/Dussets-store
cp .env.example .env.local
chmod 600 .env.local
```

Genera dos secretos (ejecuta el comando **dos veces** y copia cada resultado):

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Abre el archivo con `nano .env.local` y completa (las flechas mueven el cursor; **Ctrl+O, Enter** guarda; **Ctrl+X** sale):

| Variable | Qué poner |
|---|---|
| `SESSION_SECRET` | el primer secreto generado |
| `ADMIN_TOKEN` | el segundo secreto generado (es la clave del panel; guárdala en tu gestor de contraseñas) |
| `ADMIN_EMAILS` | los correos de las 2 cuentas de administración, separados por coma |
| `PUBLIC_URL` | `https://tudominio.com` |
| `ROBLOX_GATEWAY` | `live` |
| `COMMERCE_ENABLED` | `false` hasta que hayas probado los pagos (ver paso 8) |
| `EMAIL_PROVIDER`, `RESEND_API_KEY`, `EMAIL_FROM` | los de Resend, para los correos de recuperación |
| `WOMPI_*`, `MP_*` | las claves de prueba de cada pasarela |

Nunca pegues estas claves en un chat ni las subas a GitHub (`.env.local` ya está excluido).

Compila y enciende:

```bash
npm ci
npm run build
pm2 start deploy/ecosystem.config.cjs
pm2 save
node deploy/warm-cache.mjs
```

Abre `https://tudominio.com`: debe cargar con el candado de HTTPS. Si no carga, espera a que el DNS del paso 2 se propague.

Luego registra en la página las 2 cuentas de `ADMIN_EMAILS` (si no existen) y entra a `https://tudominio.com/admin`.

## 6. Cloudflare (gratis, recomendado)

Cloudflare guarda copias de las imágenes cerca de cada cliente (cargan más rápido) y frena ataques que tumban páginas.

1. Crea una cuenta en **cloudflare.com** → **Add a site** → escribe tu dominio → plan **Free**.
2. Revisa que estén los registros `A` de `@` y `www` con la IP del VPS y la **nube naranja** (Proxied).
3. Cloudflare te da 2 **nameservers**. En Hostinger → Dominios → tu dominio → **Nameservers → Cambiar**, pon los de Cloudflare.
4. En Cloudflare → **SSL/TLS → Overview**: modo **Full (strict)**. En **Edge Certificates**: activa **Always Use HTTPS**.
5. Espera a que Cloudflare diga "Active" (minutos u horas).

La tienda ya viene preparada para Cloudflare: lee la IP real de cada visitante (para los límites de intentos) solo cuando
la petición viene de Cloudflare, así nadie puede falsificarla.

## 7. El día a día

| Quiero… | Comando (como usuario `dussets`) |
|---|---|
| Publicar la última versión de GitHub | `bash ~/Dussets-store/deploy/update.sh` |
| Ver si la tienda está encendida | `pm2 status` |
| Ver los últimos mensajes / errores | `pm2 logs dussets --lines 50` |
| Reiniciar la tienda | `pm2 reload dussets` |
| Hacer una copia de seguridad ya | `sudo /usr/local/bin/dussets-backup` |
| Ver las copias (como root) | `ls -lh /var/backups/dussets` |

`update.sh` hace una copia antes de actualizar, compila, reinicia sin cortar las visitas y prepara las imágenes.

**Copia fuera del servidor (recomendado cada semana):** desde PowerShell en tu PC:

```bash
scp root@123.45.67.89:/var/backups/dussets/*.tar.gz .
```

**Restaurar una copia** (si algo sale mal). Entra como root (`ssh root@IP`) y cambia la fecha por la de la copia:

```bash
su - dussets -c "pm2 stop dussets"
cd /home/dussets/Dussets-store && mv .data .data-roto
tar -xzf /var/backups/dussets/dussets-AAAA-MM-DD_HHMM.tar.gz -C /home/dussets/Dussets-store
chown -R dussets:dussets /home/dussets/Dussets-store/.data
su - dussets -c "pm2 start dussets"
```

## 8. Antes de recibir dinero real

- [ ] Probaste pagos completos con las claves **de prueba** de Wompi / Mercado Pago, en el dominio real.
- [ ] En el panel de cada pasarela pusiste la URL de avisos:
  - Wompi: `https://tudominio.com/api/webhooks/wompi`
  - Mercado Pago: `https://tudominio.com/api/webhooks/mercadopago` (y su clave secreta en `MP_WEBHOOK_SECRET`)
- [ ] Configuraste tus cuentas de transferencia directa en `/admin → Transferencias`.
- [ ] Probaste "¿Olvidaste tu contraseña?" y llegó el correo.
- [ ] Bajaste una copia de seguridad a tu PC y sabes restaurarla.
- [ ] Cambiaste a claves de **producción** y `COMMERCE_ENABLED=true`, y publicaste con `pm2 reload dussets --update-env`.

## Capacidad y cuándo crecer

Medido en modo producción: unas **40 páginas por segundo** con 50 personas a la vez, sin errores. Eso son varios cientos
de personas navegando al mismo tiempo. La tienda corre en **un solo proceso** porque la base de datos es un archivo; no
cambies `instances` en `ecosystem.config.cjs`.

Señales para dar el siguiente paso: `pm2 status` muestra CPU cerca de 100 % durante mucho rato, o las páginas tardan más de
2 segundos en horas pico. El siguiente paso es pasar la base de datos a PostgreSQL (`prisma/schema.prisma` ya está
preparado) y entonces sí correr varias copias de la tienda.
