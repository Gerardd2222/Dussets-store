# Auditoría de ciberseguridad antes del lanzamiento — Dussets Store

Fecha: 17 de diciembre de 2026 · Versión revisada: rama `main` del repositorio `Gerardd2222/Dussets-store`.

Cada punto de la lista de verificación se revisó contra el código real y se marcó así:

| Marca | Significa |
|---|---|
| ✅ | Implementado **y comprobado** (prueba automática, captura o medición). Se indica la evidencia. |
| 🟡 | Depende de ti o de un proveedor (cuentas, contratos, configuración en paneles externos). Se indica qué hacer. |
| ⚠️ | Riesgo que el código no puede eliminar. Se explica. |

**Resultado: NO APROBAR TODAVÍA.** El código cumple todos los controles críticos que dependen de él, pero hay
condiciones críticas que solo puedes cumplir tú (sección 16): cuentas de pagos verificadas, prueba de seguridad independiente,
revisión legal, datos del vendedor y el servidor con HTTPS publicado.

Pruebas automáticas al cierre de esta auditoría: **40 unitarias + 41 de recorrido + 9 de producción, todas aprobadas**
(`npm test`, `npm run test:e2e`, `scripts/security-smoke-prod.sh`). Dependencias: `npm audit` → 0 vulnerabilidades.

## Arquitectura (sección 18)

- **Aplicación propia** en Next.js 16 (React 19, TypeScript estricto), un solo proceso Node.js 22.
- **Base de datos:** archivo JSON en el servidor (`.data/db.json`), escritura atómica y serializada, en memoria congelada.
  No es SQL: no hay superficie de inyección SQL. Plan de crecimiento: PostgreSQL (`prisma/schema.prisma`).
- **Pagos:** páginas alojadas por la pasarela (Wompi Web Checkout, Mercado Pago Checkout Pro, dLocal Go) + transferencia
  directa verificada a mano. Confirmación solo por avisos firmados del servidor de la pasarela.
- **Infraestructura prevista:** VPS Ubuntu 24.04 (Hostinger) + Caddy (HTTPS) + PM2 + Cloudflare (WAF/DDoS/CDN). Ver `docs/DEPLOY_VPS.md`.
- **Servicios externos:** Roblox (consultas públicas), Resend (correo), Cloudflare, pasarelas; IA del asistente opcional.

---

## 1. Seguridad de los pagos

### 1.1 Pasarela reconocida
- 🟡 Wompi (Bancolombia, Colombia), Mercado Pago y dLocal Go son pasarelas reguladas. **Tú** debes: abrir las cuentas
  a tu nombre, confirmar que aceptan el giro "productos digitales para videojuegos", leer sus políticas de contracargos y
  activar sus filtros antifraude en el panel de cada una.
- ⚠️ Los términos de Roblox restringen el intercambio de Robux por dinero fuera de sus programas. Una pasarela o Roblox
  puede congelar cuentas o fondos por ese motivo. Es un riesgo de negocio, no técnico: consúltalo con un abogado.

### 1.2 Sin datos de tarjetas
- ✅ La tienda **nunca** recibe números de tarjeta, CVV ni fechas: el cliente paga en la página de la pasarela.
  Evidencia: `src/server/payments/gateways/*.ts` solo crean una redirección (`checkout.wompi.co`, `init_point`,
  `redirect_url`); búsqueda en el código: no existe ningún campo de tarjeta. Los registros (`console.*`) no guardan datos de pago.

### 1.3 PCI DSS 4.0.1
- ✅ Con páginas de pago alojadas por la pasarela, la integración corresponde al cuestionario más simple (**SAQ A**).
- 🟡 Pide a cada pasarela su certificado de cumplimiento PCI DSS (AOC) y confirma con ella qué cuestionario te corresponde.
  Guarda esos documentos.

### 1.4 Verificación de los pagos
- ✅ Solo el servidor marca un pedido como pagado, al recibir un aviso con **firma criptográfica válida** de la pasarela
  (Wompi checksum SHA-256, Mercado Pago HMAC `x-signature`, dLocal Go HMAC). El navegador nunca confirma nada.
- ✅ Se comprueba: referencia ↔ pedido, **importe exacto**, **moneda**, estado aprobado, pasarela correcta (un aviso de
  una pasarela no puede pagar un pedido de otra), eventos duplicados (idempotencia por id de evento), avisos viejos o
  fuera de orden (un pedido cancelado no vuelve a pagado), y pagos dobles (se marcan para reembolso).
- ✅ Idempotencia al crear pedidos (`idempotencyKey`): repetir el clic no cobra dos veces.
- Evidencia: pruebas `flows.test.mjs` y `security.test.mjs` (firma inválida → 401, importe distinto → rechazado,
  aviso repetido → duplicado, aviso de otra pasarela → rechazado).

### 1.5 Fraude
- ✅ Límites de intentos por IP en pedidos, pagos y cotizaciones; **máximo de pedidos sin pagar por cuenta** (5 en 24 h, configurable).
- ✅ **Revisión antes de entregar** de pedidos grandes (desde 20.000 Robux equivalentes, configurable) y de pedidos medianos en
  cuentas de menos de 24 horas, con alerta por correo a los administradores.
- ✅ Anti-robots en registro y recuperación (campo trampa + Cloudflare Turnstile opcional).
- 🟡 3D Secure lo aplica cada pasarela: actívalo/déjalo activo en su panel.
- ✅ Procedimiento de investigación: `docs/RESPUESTA_INCIDENTES.md`.

### 1.6 Reembolsos
- ✅ Solo administradores; cada reembolso pide de nuevo el **código de 2FA**; se registra quién lo hizo (auditoría con la cuenta);
  solo sobre pagos reales y por el importe pagado (no se puede reembolsar más); el cliente recibe un correo.
  Evidencia: prueba `security.test.mjs` (reembolso sin código → 428), correo "Te devolvimos tu dinero" verificado.

## 2. Datos personales

- ✅ 2.1 Se piden solo correo, usuario y contraseña; en cada pedido, el usuario de Roblox que recibe. Nunca contraseñas de otras plataformas.
- ✅ 2.2 Política de privacidad completa en `/privacidad` (responsable, datos, finalidades, encargados, transferencias
  internacionales, conservación, derechos, plazos, menores, cookies). 🟡 **Completa `LEGAL_*`** (nombre, cédula/NIT,
  ciudad, correo): mientras falten, la página los muestra como pendientes y el panel lo advierte.
- ✅ 2.3 HTTPS forzado + HSTS en producción; contraseñas con scrypt; secretos 2FA cifrados (AES-256-GCM); copias cifradas;
  ningún dato personal en las direcciones URL (los pedidos usan un código, no correos).
- ✅ 2.4 Cada cliente solo ve lo suyo (pruebas de "otra cuenta no puede ver/cancelar/avisar" en pedidos, transferencias
  y descargas); accesos administrativos registrados; quitar a alguien de `ADMIN_EMAILS` le quita el acceso al momento.
- 🟡 2.5 Ley 1581: **registra la base de datos** en el Registro Nacional de Bases de Datos (RNBD) de la SIC si te aplica
  (obligatorio para sociedades y entidades con más de 100.000 UVT en activos; recomendado revisar con tu contador),
  y haz revisar la política por un abogado. Clientes de otros países: revisa sus leyes (México LFPDPPP, Argentina 25.326,
  Perú 29733, Chile 19.628; RGPD si vendes a la UE).
- ✅ Derechos al instante: **Ajustes → Tus datos** (descargar mis datos en JSON / eliminar mi cuenta).

## 3. Cuentas y contraseñas

- ✅ 3.1 Registro con validación del formato del correo, anti-robots, límite de 5 registros por hora por IP, recuperación por
  enlace de un solo uso (30 min) que responde igual exista o no la cuenta.
  ⚠️ El registro dice si un correo ya existe (para que la persona sepa que debe entrar). Mitigado con límites y anti-robots.
  🟡 Verificación del correo al registrarse: hoy el correo se comprueba al recuperar contraseña o entrar con código.
- ✅ 3.2 scrypt (N=2¹⁷) con sal, rehash automático, nunca texto plano ni por correo; contraseñas de hasta 128 caracteres;
  bloqueo de comunes y de **filtradas** (Have I Been Pwned por k-anonimato, activo en producción).
  Nota: Argon2id es la primera opción de OWASP; scrypt con estos parámetros también es aceptado por OWASP.
- ✅ 3.3 **2FA obligatorio para administradores** (app de autenticación, códigos de un solo uso), confirmación con código en
  acciones sensibles, correo de alerta en cada entrada al panel. 🟡 2FA para clientes: pendiente (recomendado en la próxima versión).
- ✅ 3.4 Cookies `__Host-`, `Secure`, `HttpOnly`, `SameSite`; identificador nuevo en cada inicio de sesión; sesiones guardadas
  en el servidor (cerrar sesión las revoca de verdad); cambiar la contraseña cierra las demás; **"Cerrar sesión en los demás
  dispositivos"** en Ajustes; panel con cierre a los 30 minutos sin uso y máximo 8 horas; protección CSRF.

## 4. Ataques

- ✅ 4.1 Inyección SQL: no hay SQL. Todas las entradas se validan con esquemas (zod) en el servidor.
- ✅ 4.2 XSS: React codifica todo; no hay `dangerouslySetInnerHTML` con contenido de usuarios; CSP con nonce y `strict-dynamic`, sin `unsafe-eval` en producción.
- ✅ 4.3 CSRF: toda escritura exige el mismo origen; cookies SameSite; el panel usa SameSite=Strict.
- ✅ 4.4 IDOR/BOLA: permisos verificados en el servidor en cada operación; precios siempre calculados en el servidor.
- ✅ 4.5 Fuerza bruta: límites por acción e IP (la IP no se puede falsificar detrás de Caddy/Cloudflare), bloqueo progresivo de cuentas, 2FA en el panel.
- 🟡 4.6 DDoS/WAF: Cloudflare (guía paso 6). Recomendado en Cloudflare: reglas WAF administradas y una regla de límite para `/api/auth/*` y `/api/checkout/*`.
- ✅ 4.7 Carga de archivos: la tienda **no acepta archivos** de usuarios (superficie inexistente).

## 5. Servidor y alojamiento

- ✅ 5.1/5.2 Script de instalación: actualizaciones automáticas de seguridad, firewall (solo 22/80/443), fail2ban para SSH,
  la app escucha solo en `127.0.0.1`, la base no es accesible desde internet, permisos por usuario dedicado.
- 🟡 Recomendado: entrar al VPS con **llave SSH** y desactivar la contraseña de root; activar 2FA en Hostinger.
- ✅ 5.3 Secretos solo en `.env.local` (excluido de git, permiso 600); en producción se rechazan secretos de ejemplo o débiles;
  claves de prueba y de producción separadas (`COMMERCE_ENABLED=false` bloquea claves de producción).
  🟡 Rota `ADMIN_TOKEN`, `SESSION_SECRET` y las claves de pasarelas si sospechas una filtración (`docs/RESPUESTA_INCIDENTES.md`).
- ✅ 5.4 Base: sin acceso público, copias **cifradas cada 6 horas**, 30 días, prueba de restauración automática mensual.
- 🟡 5.5 DNS y dominio: en Hostinger activa **2FA**, **bloqueo de transferencia** y **renovación automática**; en Cloudflare,
  DNSSEC (un clic). Si usas correo con tu dominio: SPF, DKIM y DMARC (Resend los da al verificar el dominio).

## 6. Código

- ✅ 6.1 Sin usuarios ni contraseñas de demostración en producción (los atajos de demo se apagan; prueba de producción);
  el proveedor de pagos de prueba responde 404 con comercio real. 🟡 Revisión por otro desarrollador antes de cada versión.
- ✅ 6.2 `npm audit` → 0 vulnerabilidades; versiones fijadas en `package-lock.json`; dependencias nuevas con versión exacta.
  🟡 Activa Dependabot en GitHub (Settings → Code security).
- ✅ 6.3 API: autenticación y permisos por ruta, validación de datos, límites, sin CORS abierto, sin datos sensibles en respuestas.
- ✅ 6.4 Errores: el cliente ve mensajes claros; las trazas solo quedan en el registro del servidor.

## 7. Panel de administración

- ✅ 2FA obligatorio · ✅ cuentas individuales (máximo 2, `ADMIN_EMAILS`) · ✅ sin cuentas compartidas (la clave del panel solo
  sirve una vez para registrar la app) · ✅ registro de entradas, precios, estados de pedidos, reembolsos y transferencias con
  la cuenta que lo hizo · ✅ confirmación con código para acciones sensibles · ✅ cierre por inactividad · ✅ correo de alerta en
  cada entrada · ✅ no existe exportación masiva de clientes · ✅ no se pueden crear administradores desde la página.
- 🟡 Roles diferenciados (p. ej. "solo entregas"): hoy los 2 administradores tienen los mismos permisos.

## 8. Servicios externos

- ✅ La página no carga scripts de terceros (sin analítica ni publicidad externas); Turnstile solo si lo activas.
- 🟡 Activa 2FA en **todas** las cuentas: GitHub, Hostinger, Cloudflare, Resend, Wompi, Mercado Pago, dLocal Go, Discord y el correo.

## 9. Copias y recuperación

- ✅ Automáticas cada 6 h, cifradas, 30 días, huella de integridad, prueba de restauración mensual, procedimiento documentado.
- ✅ **RPO 6 horas · RTO menos de 1 hora.**
- 🟡 Copia fuera del servidor: configura `RCLONE_REMOTE` (p. ej. Backblaze B2 con bloqueo de objetos, para que nadie con acceso
  al servidor pueda borrarlas) o descárgalas cada semana. **Guarda la clave de las copias en tu gestor de contraseñas.**

## 10. Monitoreo

- ✅ Registro de intentos fallidos, accesos al panel, avisos con firma inválida y pagos anómalos (Auditoría del panel);
  alertas por correo a los administradores; `/api/health` para monitoreo externo.
- 🟡 Crea un monitor gratis en UptimeRobot (o similar) sobre `https://tudominio.com/api/health` con aviso a tu correo/celular.
- ✅ Los registros no guardan contraseñas, códigos, tokens ni datos de tarjetas.

## 11. Protección del cliente durante la compra

- ✅ Precio, moneda, cargos y total visibles antes de pagar; aceptación de términos, reembolsos y tratamiento de datos;
  estado del pago y de la entrega en "Mis pedidos"; correos de pago confirmado, entrega y reembolso; políticas de
  cancelación y reembolso (`/reembolsos`); soporte 24/7. 🟡 Factura electrónica DIAN: consúltalo con tu contador.
- ✅ Dominio único; redirecciones solo internas (protección de "redirección abierta" probada); las URL de pago las genera el servidor.

## 12. Pruebas

- ✅ 12.1 Escaneo de dependencias y configuración; ✅ pruebas de producción (cabeceras, HTTPS, cookies, fuerza bruta).
- 🟡 12.2 **Prueba de penetración independiente**: contrátala antes de vender (alcance: sección 12.2 de la lista), en un
  entorno de prueba y con autorización escrita.
- ✅ 12.3 Pagos (con el proveedor de prueba): aprobado, rechazado, pendiente, vencido, duplicado, aviso repetido, firma
  inválida, importe y moneda incorrectos, reembolso, pausa. 🟡 Repite los escenarios con las **claves sandbox reales** de cada
  pasarela en el dominio publicado (incluido un contracargo de prueba si la pasarela lo permite).
- ✅ 12.4 Revisado en escritorio y en tamaño iPhone (capturas en `capturas/`). 🟡 Prueba en un Android y un iPhone reales.

## 13–14. Incidentes y mantenimiento

- ✅ Plan en `docs/RESPUESTA_INCIDENTES.md`: responsables, pausa de pagos, revocar credenciales, investigar, avisar a
  clientes y a la SIC, registrar lo ocurrido.
- ✅ Mantenimiento: `deploy/update.sh` (copia antes de actualizar), actualizaciones automáticas del sistema, lista de Cloudflare semanal.
- 🟡 Una vez al mes: `npm audit`, revisar la Auditoría del panel, probar una copia, revisar quién está en `ADMIN_EMAILS`.

## 15. Documentación legal

- ✅ Términos, privacidad y tratamiento de datos, reembolsos y cancelaciones, contacto y soporte, pagos y monedas, entregas, reclamos.
- 🟡 Completar `LEGAL_*`, revisión por un **abogado** (en especial retracto en bienes digitales, menores de edad y el riesgo de
  los términos de Roblox) y contratos de tratamiento de datos con los proveedores (normalmente se aceptan en sus paneles).

---

## 16. Condiciones para autorizar el lanzamiento

| Condición | Nivel | Estado | Qué falta |
|---|---|---|---|
| Pasarela verificada y correctamente integrada | Crítico | 🟡 | Integración lista y probada; faltan tus cuentas aprobadas y probar con sus claves sandbox en el dominio |
| Verificación de transacciones desde el servidor | Crítico | ✅ | — |
| Datos bancarios protegidos y PCI DSS aplicable | Crítico | ✅ / 🟡 | Código en alcance SAQ A; pide el AOC PCI a cada pasarela |
| HTTPS y TLS correctos | Crítico | 🟡 | Configurado (Caddy + HSTS); se comprueba al publicar en el VPS |
| 2FA para administradores | Crítico | ✅ | — |
| Control de permisos y protección de cuentas | Crítico | ✅ | — |
| Base de datos protegida, sin exposición pública | Crítico | ✅ | — |
| Protección contra inyección, XSS y CSRF | Crítico | ✅ | — |
| Protección de secretos y credenciales | Crítico | ✅ / 🟡 | Activa 2FA en todas las cuentas de proveedores |
| Copias y restauración comprobadas | Crítico | ✅ / 🟡 | Probado aquí; repite `--probar` en el VPS y guarda la clave |
| Pruebas de seguridad independientes | Crítico | 🟡 | Contratar la prueba de penetración |
| Proceso de compra y reembolsos protegidos | Crítico | ✅ | — |
| Privacidad y cumplimiento legal revisados | Crítico | 🟡 | `LEGAL_*` + revisión de abogado (+ RNBD si aplica) |
| Monitoreo y alertas | Alto | ✅ / 🟡 | Configurar correo (Resend) y el monitor de `/api/health` |
| Plan de respuesta a incidentes | Alto | ✅ | — |
| Dependencias y servicios externos revisados | Alto | ✅ / 🟡 | Dependabot y 2FA en proveedores |
| Pruebas en dispositivos y navegadores | Alto | 🟡 | Probar en Android e iPhone reales |
| Documentación comercial y soporte | Alto | ✅ / 🟡 | Revisión legal |

**Veredicto:** no aprobar hasta cerrar las condiciones críticas en 🟡. Ninguna requiere cambiar el código: son cuentas,
configuración, documentos y una revisión independiente.

Referencias: OWASP ASVS 5.0.0, PCI DSS 4.0.1 (SAQ A), NIST CSF 2.0, Ley 1581 de 2012, Ley 1480 de 2011.
