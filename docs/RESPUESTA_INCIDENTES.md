# Plan de respuesta a incidentes de seguridad — Dussets Store

Tenlo impreso o a mano. En un incidente, **primero contener, después investigar**.

## Responsables y contacto

| Rol | Persona | Contacto de emergencia |
|---|---|---|
| Responsable del incidente (decide) | [Administrador 1] | [celular] |
| Apoyo técnico | [Administrador 2] | [celular] |
| Asesor legal | [abogado] | [celular / correo] |

Canal de emergencia: un grupo privado de WhatsApp o Signal solo con estas personas. Nunca compartas claves por ahí.

## Señales de alarma

- Correo "Entrada al panel de administración" que **no** reconoces.
- Correo "Cambio sensible en el panel" (reembolso, cuentas de transferencia, tarifas) que nadie del equipo hizo.
- Alertas "Pago con importe o moneda distintos" o "Pago doble" repetidas.
- Clientes que reportan cobros que no hicieron, o páginas de pago con un aspecto distinto.
- `/api/health` caído, o muchas entradas `security.*` en la Auditoría del panel.

## 1. Contener (primeros 15 minutos)

1. **Pausar los pagos:** panel → Ajustes → "Pausar pagos (emergencia)". Nadie puede hacer pedidos ni pagar; los avisos de
   pagos ya hechos se siguen procesando.
2. Si sospechas de una cuenta de administrador: quita su correo de `ADMIN_EMAILS` en el servidor y reinicia
   (`pm2 reload dussets --update-env`). Pierde el acceso al momento.
3. Si se filtró una clave, **rótala** (paso 3).
4. Si alguien cambió las cuentas de transferencia, corrígelas y avisa a los clientes con transferencias abiertas.

## 2. Investigar

- Panel → **Auditoría**: quién hizo qué y cuándo (cada acción del panel queda con la cuenta que la hizo).
- En el servidor: `pm2 logs dussets --lines 500`, `/var/log/caddy/dussets.log`, `/var/log/auth.log` (accesos SSH).
- Paneles de las pasarelas: compara los pagos con los pedidos de la tienda.
- Guarda una copia de todo (capturas, registros) **antes** de cambiar nada más.

## 3. Rotar credenciales

| Credencial | Cómo |
|---|---|
| `SESSION_SECRET` | Genera uno nuevo (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`), cámbialo en `.env.local` y reinicia. Cierra **todas** las sesiones y obliga a registrar de nuevo las apps de 2FA del panel. |
| `ADMIN_TOKEN` | Igual: nuevo valor y reinicia. |
| App 2FA de un administrador | `node scripts/admin-2fa-reset.mjs correo@ejemplo.com` (con la tienda detenida). |
| Claves de pasarelas | Genera nuevas en el panel de cada pasarela, actualiza `.env.local` y reinicia. Revoca las anteriores. |
| `RESEND_API_KEY` | Nueva clave en Resend; borra la anterior. |
| Acceso al VPS | Cambia la contraseña de root / llaves SSH en Hostinger. |
| Llave de despliegue de GitHub | Bórrala en GitHub → Settings → Deploy keys y crea otra. |

## 4. Recuperar

- Si la base fue alterada: restaura la última copia buena (`dussets-restore …`, ver `docs/DEPLOY_VPS.md`).
- Si el servidor está comprometido: crea un VPS nuevo, instala con `setup-ubuntu.sh`, pega la clave de las copias,
  restaura y rota **todas** las credenciales.
- Reanuda los pagos (panel → Ajustes → "Reanudar pagos") solo cuando sepas qué pasó y esté corregido.

## 5. Avisar

- **Clientes afectados:** por correo, explicando qué pasó, qué datos se vieron afectados, qué hiciste y qué deben hacer.
- **Superintendencia de Industria y Comercio:** si se afectaron datos personales, repórtalo en el Registro Nacional de Bases
  de Datos (RNBD) dentro del plazo que fija la SIC (hoy, 15 días hábiles desde que lo detectas). Confírmalo con tu abogado.
- **Pasarelas de pago:** si hubo fraude con pagos, avísales de inmediato.
- **Autoridades:** en caso de delito informático, denuncia ante la Policía Nacional (CAI Virtual) o la Fiscalía.

## 6. Cerrar y aprender

Escribe en un documento: fecha, qué pasó, cómo se detectó, qué se afectó, qué se hizo, qué se cambió para que no se repita.
Revisa este plan después de cada incidente.
