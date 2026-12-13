# Arquitectura

## Stack

- **Next.js 16 (App Router) + React 19 + TypeScript estricto.** Server Components por defecto; Client Components donde hay interacción.
- **CSS propio**: `globals.css` (tokens y portada), `motion.css` y `shop.css` (tienda, cuenta, asistente, admin). Sin Tailwind.
- **Zod** valida toda entrada en el servidor. **lucide-react** para iconos. **next/font** (Sora + Figtree).
- **Motion y GSAP** solo en la portada (hero y revelaciones), como ya estaban.
- **@anthropic-ai/sdk** solo en el servidor, para el asistente cuando `AI_PROVIDER=anthropic`.

## Módulos del servidor (`src/server`)

| Módulo | Responsabilidad |
|---|---|
| `domain/robux.ts` | Neto, precio bruto del pase (70/30 versionado), cotización y presupuesto inverso. Solo enteros. |
| `domain/passRules.ts` | Reglas del pase: tipo, dueño (usuario, no grupo), a la venta, precio exacto. Puras. |
| `domain/itemPricing.ts` | Precio de un ítem = Robux oficiales × tarifa de Dussets por moneda (o precio manual). |
| `domain/lifecycle.ts` | Máquinas de estado separadas: pago, intento de pago y entrega; estado general derivado. |
| `domain/ledger.ts` | Saldo como suma de movimientos, por unidad (nunca mezcla monedas); cashback, XP, niveles. |
| `catalog.ts` | Juegos, productos públicos, búsqueda, recomendaciones. |
| `roblox/gateway.ts` | Adaptador de Roblox: real (timeouts, caché acotada, 429 con espera) y simulado. |
| `robux.ts` | Calculadora, búsqueda de destinatario y pases, verificación guardada en el servidor. |
| `payments/provider.ts` | Contrato `PaymentProvider`: `configured`, `chargesRealMoney`, `listMethods`, `quoteFees`, `createPayment`, `handleWebhook`, `refund`. |
| `payments/registry.ts` | Pasarelas disponibles, método → pasarela, `canCharge` (en modo demo solo claves sandbox). |
| `payments/gateways/` | Wompi, Mercado Pago, dLocal Go; `signatures.ts` con las firmas puras (probadas). Ver `docs/pagos.md`. |
| `payments/webhookRoute.ts` | Manejo común de `/api/webhooks/{wompi,mercadopago,dlocalgo}`: firma, re-consulta, eventos idempotentes. |
| `payments/testProvider.ts` | Adaptador de prueba con estado propio y webhooks HMAC (métodos simulados del modo demo). |
| `checkout.ts` | Cotización, pedido idempotente, intentos de pago, webhooks, entregas, reembolsos, beneficios. |
| `account.ts` | Resumen, billetera, notificaciones derivadas de datos reales. |
| `assistant.ts`, `help/articles.ts` | Asistente (IA configurable o reglas) y centro de ayuda versionado. |
| `auth.ts` | Acceso con código de un solo uso y cookie firmada. |
| `admin.ts` | Catálogo, verificación de entrega, tarifas, beneficios, ajustes. |
| `store.ts` | Almacén JSON de la demo (frontera para PostgreSQL) y sincronización del catálogo importado. |

## Recorrido de compra

```
Carrito (navegador: solo qué quiere)
  → POST /api/checkout/quote        el servidor calcula precios, cargos por método y saldo; vence en 15 min
  → POST /api/checkout/order        idempotente (clave UUID); vuelve a leer cada pase en Roblox; consume las verificaciones;
                                    guarda copia inmutable de lo aceptado; crea un intento de pago
  → proveedor (prueba: /pago/prueba/…)
  → POST /api/webhooks/test         firma HMAC + tolerancia de tiempo; deduplica por id de evento; compara importe y moneda;
                                    ignora eventos fuera de orden; marca pagado UNA vez; crea una entrega por línea
  → /admin cola de entrega          "empezar" vuelve a leer el pase; si cambió → requiere acción (sin cobrar otra vez)
                                    "entregado" exige evidencia; cuando todo se entrega, el cashback y la XP pasan a disponibles
  → reembolso                       asociado al pago original; revierte beneficios y devuelve el saldo usado
```

Volver del proveedor al navegador no confirma nada: la página del pedido lee el estado del servidor.

## Verificación del pase (Gamepass)

1. Destinatario: `users.roblox.com` por nombre → id estable, nombre visible y avatar. Cambiar de destinatario borra la verificación.
2. Pases: experiencias públicas del destinatario (`games.roblox.com/v2/users/{id}/games`) y sus pases (`apis.roblox.com/game-passes/v1/universes/{u}/game-passes`), paginado. Se ordenan por cumplimiento; no se elige por nombre.
3. «Ya lo cambié, verificar»: el servidor vuelve a leer el pase (`product-info`), comprueba tipo, dueño, venta y precio exacto, y guarda una `PassVerification` con vencimiento (20 min), destinatario, pase, neto, precio y política.
4. La cotización, el pedido y la entrega exigen una verificación válida, vigente, propia y no usada, y vuelven a leer Roblox. Alterar el DOM o llamar a la API directamente no sirve.
5. Managed Pricing no es legible: se muestra «no pudimos verificarlo» y se controla al comprar.

## Seguridad

- Zod en cada endpoint; errores uniformes (`security.ts → api()`).
- Escrituras solo desde el mismo origen (`Origin`); cookies `httpOnly`, firmadas con HMAC, `secure` en producción.
- Cada cliente ve solo sus pedidos, saldo y conversaciones: un código de otra cuenta responde igual que uno inexistente.
- Rate limit por IP y acción (en memoria; Redis al escalar). Login con código: 5 por 10 min; verificación: 5 intentos.
- El asistente no ejecuta acciones de dinero ni de entrega; solo lee con funciones autorizadas. Su clave vive en el servidor.
- Nunca se piden ni guardan contraseñas, códigos ni cookies de Roblox.
- Auditoría de cambios de catálogo, precios, entregas, reembolsos y soporte.

## Migrar a PostgreSQL

1. `npm i -D prisma && npm i @prisma/client`, definir `DATABASE_URL`.
2. `npx prisma migrate dev --name init` con `prisma/schema.prisma` (restricciones únicas para idempotencia, entregas y beneficios).
3. Reimplementar `readDb`/`mutateDb` con Prisma dentro de transacciones (`SELECT … FOR UPDATE` en pedidos al aplicar webhooks).

## Cuentas y acceso

- `src/server/auth.ts`: correo o usuario + contraseña (scrypt, `domain/password.ts`), registro, código por correo, recuperación con enlace de un solo uso (30 min, se guarda solo su SHA-256), bloqueo de 15 min tras 5 intentos fallidos. La cookie lleva `sessionVersion`: cambiar o restablecer la contraseña cierra las demás sesiones.
- Rutas: `/api/auth/{register,login,forgot,reset,code,verify,logout}`, `/api/me/{password,username}`. Páginas: `/entrar` (con `?modo=registro`), `/entrar/restablecer?token=…`.
- Comprar exige sesión: el carrito se guarda sin cuenta, pero pagar lleva a entrar.

## Foto del usuario de Roblox

`/api/roblox/avatar/[userId]` sirve la foto desde nuestro dominio (solo acepta imágenes de `*.rbxcdn.com`, máx. 512 KB, caché 1 h). Así la política de seguridad (`img-src 'self'`) sigue estricta y el navegador no contacta a Roblox. `components/roblox/RobloxUserLookup.tsx` busca mientras se escribe (pausa de 450 ms).

## Transacciones

`transactionsFor()` en `src/server/account.ts` une pagos (intentos), reembolsos y movimientos de saldo; `/cuenta/transacciones` los muestra con filtros, agrupados por mes, con detalle, línea de tiempo y exportación CSV. El id de la pasarela se muestra recortado.

