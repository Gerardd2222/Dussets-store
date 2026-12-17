# Auditoría de seguridad — Dussets Store

Fecha: 13 de diciembre de 2026 · Alcance: todo el repositorio (frontend Next.js 16, rutas `/api`, base de datos en archivo JSON, autenticación, administración, pagos y webhooks, configuración y dependencias). Referencias: OWASP Top 10 (2021) y OWASP ASVS 4.0.3 (niveles 1 y 2).

Todas las pruebas se hicieron en local con datos inventados (correos `@test.dev`, usuarios de Roblox simulados) y claves generadas solo para la prueba. No se tocó producción ni se rotó ninguna credencial real.

> Auditoría previa al lanzamiento (pagos, datos, panel, servidor, legal): ver [`docs/AUDITORIA_LANZAMIENTO.md`](docs/AUDITORIA_LANZAMIENTO.md)
> y el plan de incidentes en [`docs/RESPUESTA_INCIDENTES.md`](docs/RESPUESTA_INCIDENTES.md).

## Resumen

| Gravedad | Encontradas | Corregidas y verificadas |
|---|---|---|
| Crítica | 2 | 2 |
| Alta | 3 | 3 |
| Media | 4 | 4 |
| Baja | 7 | 7 |

Pruebas al cerrar: 36/36 unitarias, 33/33 de recorridos (24 funcionales y 9 de seguridad), 9/9 comprobaciones en modo producción, compilación de producción sin errores y las páginas principales funcionando en producción sin errores de consola.

## Vulnerabilidades encontradas y corregidas

### C1 · Crítica · Cualquiera podía entrar a cualquier cuenta en producción
- **Qué pasaba:** sin proveedor de correo (`EMAIL_PROVIDER` vacío), el servidor devolvía en la respuesta el código de acceso de 6 dígitos y el enlace para restablecer la contraseña, para mostrarlos en pantalla en la demo. Desplegado así, bastaba escribir el correo de una víctima para entrar a su cuenta o cambiarle la contraseña. (OWASP A07, ASVS 2.5 / 2.7)
- **Archivos:** `src/server/auth.ts`.
- **Solución:** esos atajos solo existen fuera de producción. En producción sin correo conectado, pedir código o enlace responde `503` ("entra con tu contraseña"); el código y el enlace nunca viajan al navegador.
- **Verificado:** `scripts/security-smoke-prod.sh` → las dos rutas responden 503 en modo producción. En desarrollo siguen funcionando (pruebas `auth.test.mjs`).

### C2 · Crítica · Los secretos de ejemplo de `.env.example` eran aceptados
- **Qué pasaba:** `ADMIN_TOKEN` y `SESSION_SECRET` de ejemplo tenían el largo mínimo y el servidor los aceptaba. Con el repositorio a la vista, cualquiera podía entrar al panel de administración de un despliegue que no los cambiara. (A05, A02 · ASVS 2.10, 6.4)
- **Archivos:** `src/server/config.ts` (nuevo), `src/server/security.ts`, `src/server/auth.ts`, `src/server/payments/testProvider.ts`, `.env.example`.
- **Solución:** validación central que **falla cerrada** en producción: un secreto vacío, corto (< 32), de ejemplo o trivial no se usa; el panel no abre y lo que dependa de él se detiene. `.env.example` explica cómo generar uno.
- **Verificado:** una instancia de producción arrancada con los valores de ejemplo responde `401` al entrar al panel con la "clave" de ejemplo. Tu `.env.local` ya usa claves propias (se comprobó sin mostrar su valor).

### A1 · Alta · Un aviso de pago de una pasarela podía aprobar un pago de otra
- **Qué pasaba:** al recibir un evento de pago, el servidor buscaba el intento por su referencia pero no comprobaba que el evento viniera de la misma pasarela que lo creó. Un evento del proveedor de prueba (o de otra pasarela) con la referencia de un pago de Wompi lo marcaba como pagado. (A01, A08 · ASVS 4.1, 11.1)
- **Archivos:** `src/server/checkout.ts` (`processProviderEvent`), `src/server/payments/webhookRoute.ts`, `src/app/api/webhooks/test/route.ts`.
- **Solución:** cada evento lleva la pasarela que verificó su firma; si no coincide con la del intento, se rechaza y queda registrado. Además, el webhook de prueba responde 404 con comercio real activo.
- **Verificado con control negativo:** quitando la comprobación, un evento de prueba firmado marcó como **pagado** un pedido de Wompi (respuesta 200); con la corrección se rechaza (422) y el pedido sigue sin pagar (`security.test.mjs`).

### A2 · Alta · Cerrar sesión no cerraba la sesión
- **Qué pasaba:** la sesión era una cookie firmada válida 30 días. "Salir" la borraba del navegador, pero una copia robada seguía sirviendo hasta vencer. Igual con la sesión del panel (8 horas). (A07 · ASVS 3.3)
- **Archivos:** `src/server/sessions.ts` (nuevo), `src/server/auth.ts`, `src/server/security.ts`, `src/server/store.ts`.
- **Solución:** sesiones guardadas en el servidor. La cookie lleva un identificador aleatorio de 256 bits y en la base solo se guarda su SHA-256. Salir la revoca; cambiar la contraseña cierra las demás; restablecerla las cierra todas. Máximo 20 sesiones por cuenta. Las cookies antiguas firmadas dejan de aceptarse.
- **Verificado:** una cookie copiada antes de salir ya no da acceso; cookies inventadas y del formato antiguo tampoco; la sesión de administración también se revoca al salir (`security.test.mjs`, `auth.test.mjs`).

### A3 · Alta · El límite de intentos se saltaba cambiando una cabecera
- **Qué pasaba:** la IP se tomaba de la primera entrada de `X-Forwarded-For`, que escribe el propio cliente. Cambiándola en cada petición se podía probar claves del panel o contraseñas sin límite. (A07 · ASVS 2.2.1, 11.1.4)
- **Archivos:** `src/server/security.ts` (`clientIp`, `rateLimit`).
- **Solución:** se usa la IP que pone la plataforma (`X-Real-IP`) o la última entrada de `X-Forwarded-For` (la del proxy más cercano). La memoria del limitador está acotada.
- **Verificado:** en modo producción, 7 intentos de clave del panel con una IP declarada distinta cada vez → los dos últimos reciben 429.

### M1 · Media · Sin HTTPS forzado ni HSTS
- **Archivos:** `src/proxy.ts` (nuevo).
- **Solución:** en producción, las peticiones por `http` se redirigen (308) a `https` con el mismo dominio (validado) y se envía `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`. `localhost` queda exceptuado para pruebas y `FORCE_HTTPS=false` existe solo si el proxy de delante ya redirige. Las cookies llevan `Secure` y el prefijo `__Host-`.
- **Verificado:** redirección 308 a `https://tienda.example/...`, host malicioso → 400, cabecera HSTS presente, cookie `__Host-ds_session; Secure; HttpOnly; SameSite=lax`.

### M2 · Media · La política de seguridad de contenidos permitía scripts en línea
- **Qué pasaba:** `script-src 'unsafe-inline'` dejaba sin efecto la CSP frente a un XSS. (A03 · ASVS 14.4.3)
- **Archivos:** `src/proxy.ts`, `src/app/layout.tsx`, `next.config.ts`.
- **Solución:** CSP con **nonce aleatorio por petición** y `'strict-dynamic'` (según la guía de Next.js 16): solo corren los scripts de la aplicación. Sin `unsafe-eval` en producción. Se agregaron `Cross-Origin-Opener-Policy`, `Cross-Origin-Resource-Policy` y `X-Permitted-Cross-Domain-Policies`.
- **Verificado:** nonce distinto en cada respuesta; las páginas principales (inicio, Robux, Plus, entrar, juegos, reseñas, ayuda) cargan y responden en producción sin errores de consola, y la compra de Robux sigue calculando bien.

### M3 · Media · Contraseñas con un costo de hash por debajo de lo recomendado
- **Qué pasaba:** scrypt con N=2^14. OWASP recomienda como mínimo N=2^17, r=8, p=1. (A02 · ASVS 2.4)
- **Archivos:** `src/server/domain/password.ts`, `src/server/auth.ts`.
- **Solución:** scrypt N=2^17 (~0,5 s y 128 MiB por cálculo). Los hashes antiguos siguen sirviendo y se recalculan al entrar. Los parámetros de un hash guardado están acotados, para que uno manipulado no provoque un cálculo gigante. El hash de relleno, usado cuando la cuenta no existe, tiene el mismo costo, así el tiempo de respuesta no revela qué cuentas existen. Se eligió scrypt porque Node 22 no trae Argon2id sin una dependencia nativa; ambos están recomendados por OWASP.
- **Verificado:** pruebas unitarias en `password.test.ts` y `security.test.ts`.

### M4 · Media · Peticiones de cualquier tamaño
- **Qué pasaba:** las rutas leían el cuerpo completo sin límite, lo que abría la puerta a agotar memoria. (A05 · ASVS 13.1.3)
- **Archivos:** `src/server/security.ts` (`api`), webhooks.
- **Solución:** máximo 32 KB por petición JSON (413 si se pasa) y 256 KB en webhooks.
- **Verificado:** una reseña de 200 KB → 413.

### B1 · Baja · Redirección abierta después de entrar
- `next=/\evil.com` pasaba el filtro (los navegadores lo tratan como `//evil.com`). Corregido en `src/lib/safeNext.ts`, que solo acepta rutas internas y limita la longitud. Probado con 9 casos maliciosos.

### B2 · Baja · Cabecera interna aceptada desde fuera
- `x-ds-query-data-id` (uso interno del webhook de Mercado Pago) podía venir del cliente. Sin impacto real, porque la firma HMAC igual lo impide. Ahora toda cabecera `x-ds-*` externa se descarta (`webhookRoute.ts`).

### B3 · Baja · Proveedor de pagos de prueba con comercio real
- El webhook de prueba seguía activo con `COMMERCE_ENABLED=true`. Ahora responde 404, y su secreto pasa por la misma validación de producción.

### B4 · Baja · Sin registro de actividad sospechosa (ASVS 7.2)
- Nuevo `securityEvent()` que registra en Auditoría (`/admin`): límites excedidos, escrituras desde otro origen, clave del panel incorrecta, firmas de webhook falsas y cuentas bloqueadas. Nunca guarda contraseñas, códigos ni tokens, y como máximo deja un registro igual por IP y minuto.

### B5 · Baja · Comparación de la clave del panel
- Se comparaba primero la longitud. Ahora se comparan los SHA-256 en tiempo constante.

### B6 · Baja · Precio mostrado distinto del cobrado
- La portada usaba una tabla fija y el pago usaba las reglas de precio. El cobro siempre fue correcto (lo calcula el servidor), pero lo mostrado podía diferir. Ahora la portada se calcula con la misma regla que el pago.

### B7 · Baja · Memoria del limitador sin tope
- El mapa de límites podía crecer sin fin con IP falsas. Ahora está acotado a 50.000 entradas y se limpia.

### B8 · Baja · Enlace de recuperación construido con la cabecera Host
- Al añadir el envío real del correo, el enlace se armaba con el dominio de la petición: un atacante podía pedir la recuperación de otra persona con una cabecera Host falsa y hacer que el correo apuntara a su sitio. Ahora el enlace usa siempre `PUBLIC_URL`; en producción, sin `PUBLIC_URL`, la recuperación se niega (503). Verificado: el correo de prueba trae el dominio configurado, el enlace se usa una sola vez (segundo uso → 400).

### B9 · Baja · El panel se abría solo con una clave compartida
- Cualquiera que conociera `ADMIN_TOKEN` entraba al panel, sin saber quién hizo cada acción. Ahora el panel exige
  **una de las cuentas de `ADMIN_EMAILS` (máximo 2)** con su sesión abierta **y** la clave del panel. La lista vive
  en el servidor: nadie puede hacerse administrador desde la página (el registro ignora cualquier "rol").
  Con más de 2 correos o uno inválido, el panel queda cerrado; en producción, sin `ADMIN_EMAILS`, también.
  La sesión del panel queda atada a la cuenta: cerrar la sesión de la cuenta, o sacar su correo de la lista,
  quita el acceso al momento. Cada acción queda en la auditoría con la cuenta que la hizo.
  Verificado: sin cuenta o con una cuenta de cliente, la clave correcta da 403; las 2 cuentas autorizadas entran;
  las 266 cuentas existentes son clientes.

## Revisado y correcto (sin cambios)

| Control | Resultado |
|---|---|
| Precios, descuentos y cantidades | Los calcula el servidor; los campos de precio enviados se ignoran; cantidades 0, negativas o enormes → 422 (`security.test.mjs`). |
| Cotizaciones y pedidos ajenos | Una cotización de otra persona → 404; pedido ajeno: leer y pagar → 404 (IDOR). |
| Pago antes de aprobar | Un pedido queda `pending` hasta que llega un webhook con firma válida y, en las pasarelas reales, hasta volver a consultar el pago en su API. Se comparan importe y moneda. |
| Duplicados | Eventos repetidos se ignoran por su id; pedidos idempotentes por clave; una verificación de pase sirve para un solo pedido. |
| Firma de webhooks | Wompi (checksum SHA-256 con ventana de 600 s), Mercado Pago (`x-signature` HMAC, ventana de 300 s), dLocal Go (HMAC del cuerpo crudo). |
| Datos bancarios | No se guardan: el pago ocurre en la página de cada pasarela. Solo se guarda el id del pago, que se muestra recortado. |
| CSRF | Toda escritura exige `Origin` del mismo sitio (403 si falta o es otro); cookies `SameSite`; la del panel, `Strict`. |
| CORS | Ninguna ruta envía `Access-Control-Allow-Origin`: solo el mismo origen puede leer las respuestas. |
| XSS | React escapa todo; no hay `dangerouslySetInnerHTML` ni `eval`. Una reseña con `<script>` aprobada se muestra como texto. |
| Inyección SQL | No hay SQL: la base actual es un archivo JSON con escrituras en cola. El paso a PostgreSQL previsto usa Prisma (consultas parametrizadas). |
| Subida de archivos | No existe en la aplicación. |
| Claves de APIs | Solo en el servidor (no hay variables `NEXT_PUBLIC_*`). Las claves de las pasarelas y de la IA no llegan al navegador. |
| Imágenes de Roblox (SSRF) | El proxy solo acepta `https://*.rbxcdn.com`, con un máximo de 512 KB y tipos de imagen. |
| Asistente | Cada conversación pertenece a su usuario (404 si es ajena). |
| Modo depuración | Producción sin mapas de código, errores genéricos al cliente (el detalle queda solo en el registro del servidor), `X-Powered-By` desactivado y `RATE_LIMIT_SCALE` ignorado en producción. |
| Dependencias | `npm audit`: 0 vulnerabilidades (producción y desarrollo). No hay paquetes sin uso. |
| Historial de Git | Se revisaron los 8 commits buscando patrones de claves (Wompi, Mercado Pago, Anthropic, GitHub, AWS, llaves privadas, valores de ADMIN/SESSION). Solo aparecen prefijos en comentarios de documentación. **No hay credenciales filtradas ni claves que revocar.** `.env*` y `.data/` están en `.gitignore`. |

## Pruebas realizadas

| Prueba | Dónde | Resultado |
|---|---|---|
| Unitarias (precios por moneda, tramos, firmas de pasarelas, contraseñas, redirección, referidos, membresía) | `npm test` | 36/36 |
| Recorridos funcionales (compra, webhooks, permisos, saldo, reembolsos, cuentas, referidos, membresía, reseñas) | `npm run test:e2e` | 24/24 |
| Seguridad controlada (CSRF, tamaño, sesiones revocadas y falsificadas, panel, precios manipulados, IDOR, webhooks falsos, pasarela cruzada, XSS, cabeceras) | `tests/e2e/security.test.mjs` | 9/9 |
| Control negativo de A1 (sin la corrección, el ataque funciona) | manual | confirmado: 200 sin corrección, 422 con ella |
| Modo producción (HSTS, CSP sin `unsafe-eval`, HTTPS, atajos apagados, fuerza bruta con IP falsa, cookies `__Host-`) | `scripts/security-smoke-prod.sh` | 9/9 |
| Instancia de producción con secretos de ejemplo | manual | panel cerrado (401) |
| Páginas en producción con la CSP nueva | Playwright | sin errores de consola |

## Riesgos pendientes

1. **Un solo administrador con clave compartida (media).** No hay cuentas de administrador por persona, roles ni segundo factor. Recomendado: administradores como usuarios con rol `admin` o `support` y TOTP, y quitar `ADMIN_TOKEN`.
2. **Base de datos en un archivo JSON con una sola instancia (media).** Sirve para la demo. En producción, PostgreSQL con un usuario de permisos mínimos (sin `DROP` ni `ALTER`), copias de seguridad cifradas y acceso solo desde el servidor. El límite de intentos y las sesiones deben ir a Redis o PostgreSQL si hay varias instancias. En Vercel el archivo se pierde entre despliegues.
3. **Sin envío de correos.** En producción no hay entrada con código ni recuperación de contraseña hasta conectar un proveedor (Resend, SES…), con SPF, DKIM y DMARC.
4. **Estilos en línea permitidos (`style-src 'unsafe-inline'`) (baja).** Lo necesitan las animaciones. El riesgo es bajo porque los scripts siguen bloqueados.
5. **Abuso del programa de referidos (baja).** Una persona puede invitarse con otra cuenta. Hoy la comisión solo se paga al entregarse el pedido y se anula si se reembolsa. Conviene vigilar cuentas que compran solo con el código de otra.
6. **Enumeración de correos al registrarse (baja, aceptada).** "Ya hay una cuenta con ese correo" revela que existe. Es un compromiso de usabilidad y está limitado a 5 registros por hora por IP.
7. **Sin alertas ni WAF.** Los eventos quedan en Auditoría, pero nadie recibe aviso. Recomendado: reenviar los `security.*` a un canal o correo, y un WAF o protección DDoS de la plataforma.
8. **Riesgo de negocio.** Revender Robux puede ir contra los términos de Roblox y de las pasarelas (ver `docs/pending.md`).

## Recomendaciones antes de publicar

- [ ] Generar `ADMIN_TOKEN` y `SESSION_SECRET` nuevos y aleatorios (32 bytes o más) **solo** en las variables del hosting. Nunca reutilizar los de desarrollo.
- [ ] Mantener `COMMERCE_ENABLED=false` hasta tener contratos, autorización legal y claves de producción de las pasarelas.
- [ ] Registrar las URL de webhook con HTTPS y probar un pago de sandbox de punta a punta en cada pasarela.
- [ ] Migrar a PostgreSQL con un usuario de permisos mínimos, copias de seguridad diarias y cifrado en reposo.
- [ ] Conectar el proveedor de correo.
- [ ] Crear administradores por persona con segundo factor.
- [ ] Enviar el dominio a la lista de precarga HSTS solo cuando todos los subdominios usen HTTPS.
- [ ] Activar Dependabot (o similar) y repetir `npm audit` antes de cada despliegue.
- [ ] Ejecutar `npm test`, `npm run test:e2e` y `scripts/security-smoke-prod.sh` antes de cada publicación.
