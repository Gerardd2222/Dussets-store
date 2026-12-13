# Pendientes

Revisado el 2026-12-13, después de implementar catálogo de juegos, flujo de Robux con verificación de pase, pedidos con pagos de prueba, cuentas, billetera y asistente.

## Bloqueante antes de vender

- **Autorización de Roblox.** Roblox restringe vender Robux e ítems por dinero real fuera de sus programas autorizados. `COMMERCE_ENABLED=false` mantiene todo como demostración: no se cobra, no se entrega. No activarlo sin autorización por escrito y revisión legal.
- **Audiencia con menores.** Buena parte de quienes juegan Roblox son menores de edad. Antes de cobrar hay que definir con un abogado: edad mínima, consentimiento de padres, textos legales y límites de gasto. El programa de beneficios no usa recompensas aleatorias (ruletas, cajas) y debe seguir así.
- **Arte de los juegos.** Las imágenes de `public/catalog/` son el arte de cada juego de Roblox (ver `public/catalog/PROCEDENCIA.md`); pertenece a sus creadores.

## Integraciones que faltan por conectar

| Integración | Estado actual | Qué falta |
|---|---|---|
| Pasarelas de pago | **Wompi, Mercado Pago y dLocal Go integrados** (`src/server/payments/gateways/`), más el adaptador de prueba. Ver `docs/pagos.md` | Crear cuentas, poner claves de sandbox en `.env.local`, registrar los webhooks y probar un pago de sandbox de punta a punta en cada una |
| Métodos simulados (Nequi, Bancolombia, Binance, PayPal sueltos) | Solo en modo demostración | Nequi, PSE y Bancolombia ya llegan por Wompi. Binance y PayPal no tienen integración |
| Roblox (lectura) | **Real**: usuarios, avatares, experiencias, pases, precios | Nada para leer. Para producción: límites de uso de Roblox y caché compartida |
| Roblox (comprar pases / pagar desde grupo) | Manual, por la cola de entregas | Cuenta compradora de Dussets y procedimiento operativo; no hay API autorizada para automatizarlo |
| Entrega de ítems de juegos | Cola manual con evidencia | Procedimiento verificado por juego y producto (hoy **0 de 620** verificados) |
| Correo (códigos, enlaces de recuperación, avisos) | Código y enlace de recuperación visibles en pantalla en modo demo | Proveedor de email; `EMAIL_PROVIDER`. Sin él, en producción nadie podría recuperar su contraseña |
| IA del asistente | Respuestas por reglas sobre las guías | `AI_PROVIDER=anthropic` + `ANTHROPIC_API_KEY` en el servidor |
| PostgreSQL | Esquema en `prisma/schema.prisma` | `DATABASE_URL`, instalar Prisma, reimplementar `readDb/mutateDb` con transacciones |
| Redis | No hace falta con una instancia | Rate limit y caché compartidos al escalar |

## Pagos: antes de cobrar en producción

- **Términos de cada pasarela.** Revisar con Wompi, Mercado Pago y dLocal Go que aceptan vender bienes virtuales de videojuegos; si no, pueden congelar fondos.
- **Facturación electrónica (DIAN).** Toda venta en Colombia necesita factura electrónica; falta proveedor (Alegra, Siigo, etc.).
- **Comisiones.** `settings.paymentFees` está en 0 para las pasarelas: decidir si se trasladan al cliente o se absorben (referencia de PagoKit: Wompi 2,65 % + $900; Mercado Pago 3,49 %).
- **Stripe no aplica:** no abre cuentas a comercios de Colombia.

## Referidos y membresía

- **Valores por defecto, no decididos por Dussets:** comisión 5 %, descuento del amigo 5 %, membresía 8.000 / 14.900 / 119.000 COP, +2 % de cashback y cupón de 5 %. Están en `settings.referral` y `settings.membership`; falta pantalla en /admin para editarlos.
- **Cobro recurrente:** la membresía no se renueva sola (las pasarelas exigen otro flujo para suscripciones). Falta el aviso de vencimiento por correo.
- **Términos:** el programa de referidos y la membresía necesitan condiciones escritas (abuso de cuentas, vigencia del saldo, cancelación).

## Datos y reglas que Dussets debe definir

- **Tarifa de ítems por regalo:** 25 COP por Robux (1.000 R$ = $25.000). Robux por Gamepass: 27 COP por Robux (1.000 R$ = $27.000). Ajustables en `/admin`.
- **Precios de ítems:** Robux base = el mayor entre el precio oficial en Roblox (cruzado por nombre exacto) y el costo de entregarlo como regalo (leído de la ficha de la tienda de referencia). Precio = Robux base × 25, redondeado a $50. Así los productos que cuestan más al regalarse no se venden por debajo del costo.
- **Universos de Roblox de cada juego:** resultado de la búsqueda pública, marcados como candidatos. Revisar especialmente «Bite By Night» (devolvió una experiencia «Practice») y «Slayers 2» («Project Slayers 2»).
- **Cashback y niveles:** 1 %, niveles Bronce/Plata/Oro: **valores de demostración**. No se copiaron cifras de la referencia.
- **Cupones y descuentos por volumen:** la estructura existe (campo de descuento, `volumeDiscounts`, modelo `Coupon`), sin reglas cargadas.
- **Cargos por método de pago:** en 0 hasta que el proveedor los defina.
- **Grupo de Roblox de Dussets:** falta el enlace del grupo para mostrarlo en el pedido.
- **Plazos** «14 a 15 días» (Grupo): de la referencia visual original de Dussets.
- Precios de Robux en monedas distintas de COP: sin publicar.
- Textos legales (`/terminos`, `/privacidad`): borradores para revisión de un abogado.

## Límites conocidos de la verificación del pase

- **Managed Pricing** (precio regional) no se puede leer con las APIs públicas de Roblox. La interfaz lo muestra como «no pudimos verificarlo» y se controla al comprar el pase: si la cuenta compradora ve otro precio, no compra y el pedido pasa a «requiere acción».
- Para que un pase se pueda comprar fuera de su experiencia, Roblox pide marcarlo como «Listed» en Monetization → Shop. Tampoco es legible por API; está en las guías.
- El enlace «Editar» lleva a `create.roblox.com/dashboard/creations` (la ruta que documenta Roblox) con los pasos exactos. No se usó un enlace directo a la página de ventas del pase porque no se pudo comprobar sin sesión.
- Desde el 30 de mayo de 2026 Roblox desactivó las ventas de pases entre experiencias; el flujo no depende de ellas.

## Pendiente técnico

- CSP con `'unsafe-inline'` en scripts: migrar a nonces antes de producción.
- El almacén JSON lee el archivo en cada petición: sirve para la demo, no para producción.
- Rate limit en memoria por proceso.
- No se midieron Core Web Vitals reales.
- La ficha en modal se probó en Chromium; falta una pasada en Safari iOS.
