# Pasarelas de pago

Tres pasarelas reales y una de prueba. Cada una implementa `PaymentProvider` (`src/server/payments/provider.ts`); `src/server/payments/registry.ts` decide cuál atiende cada método.

| Pasarela | Método en la tienda | Qué cobra | Monedas | Código |
|---|---|---|---|---|
| Wompi | `wompi` | Nequi, PSE, Bancolombia, tarjeta, Efecty | COP | `gateways/wompi.ts` |
| Mercado Pago | `mercadopago` | Tarjeta, PSE, Efecty | COP | `gateways/mercadopago.ts` |
| dLocal Go | `dlocalgo` (transferencia), `dlocalgo_cash` (efectivo), `dlocalgo_card` (tarjeta) | PSE, SPEI, Pix, Webpay, OXXO, Efecty, tarjetas… | COP, MXN, PEN, ARS, CLP, BRL | `gateways/dlocalgo.ts` |
| Prueba | `nequi`, `bancolombia`, `binance`, `paypal` | Nada (simulado) | — | `testProvider.ts` |

## Reglas de seguridad

- Las claves solo viven en `.env.local` (o en las variables del hosting). Nunca en el repositorio, en el navegador ni en un chat.
- Con `COMMERCE_ENABLED=false` solo funcionan claves de **prueba/sandbox** (`prv_test_`/`pub_test_`, `TEST-…`, `DLOCALGO_ENV=sandbox`). Claves de producción quedan bloqueadas y el panel /admin lo indica.
- Con `COMMERCE_ENABLED=true` es al revés: solo cobran claves de **producción**. Así una tarjeta de prueba nunca paga un pedido real.
- Una pasarela sin claves no aparece en la tienda.
- El webhook nunca se cree a sí mismo: se verifica la firma **y** se vuelve a consultar el pago en la API de la pasarela antes de marcar algo como pagado. Importe y moneda se comparan con el intento guardado; los eventos repetidos se ignoran.
- Respuestas del webhook: 401 firma inválida · 404 pasarela sin configurar · 500 si la consulta a la pasarela falla (la pasarela reintenta) · 200 procesado.

## Conectar cada pasarela (sandbox)

Necesitas una URL pública para que la pasarela llame a tu servidor local. Con la tienda corriendo (`npm run dev`):

```
npx cloudflared tunnel --url http://localhost:3000
```

Copia la URL `https://….trycloudflare.com` en `PUBLIC_URL` de `.env.local` y reinicia `npm run dev`.

### Wompi
1. Crea la cuenta en comercios.wompi.co (para producción pide cuenta Bancolombia/RUT).
2. Panel → Desarrolladores, en modo **Pruebas**: copia llave pública, llave privada, secreto de integridad y secreto de eventos a `WOMPI_*`.
3. URL de eventos: `<PUBLIC_URL>/api/webhooks/wompi`.
4. Paga con los datos de prueba de Wompi (tarjeta 4242 4242 4242 4242 aprobada; Nequi 3991111111 aprobado).

### Mercado Pago
1. mercadopago.com.co/developers → Tus integraciones → Crear aplicación (Checkout Pro).
2. Credenciales de prueba: el Access Token `TEST-…` va en `MP_ACCESS_TOKEN`.
3. Webhooks → URL `<PUBLIC_URL>/api/webhooks/mercadopago`, evento **Pagos**; copia la clave secreta a `MP_WEBHOOK_SECRET`.
4. Paga con una cuenta compradora de prueba y las tarjetas de prueba de MP (titular `APRO` = aprobado).

### dLocal Go
1. Crea la cuenta en dlocalgo.com y declara el dominio real del sitio (las claves quedan ligadas a ese dominio).
2. Dashboard en modo **Sandbox** → Integrations → API keys: `DLOCALGO_API_KEY`, `DLOCALGO_SECRET_KEY`, `DLOCALGO_ENV=sandbox`.
3. No hay que registrar webhook: la tienda envía `notification_url = <PUBLIC_URL>/api/webhooks/dlocalgo` en cada pago.
4. Usa las tarjetas de prueba de la documentación de dLocal Go.
5. En el servidor: `bash deploy/dlocalgo.sh` pide las claves, las comprueba, las guarda y reinicia la tienda. Elige solo sandbox o producción según `COMMERCE_ENABLED`.

## Reembolsos

Desde /admin → Pedidos → Reembolsar. Mercado Pago y dLocal Go se reembolsan por API; Wompi no tiene reembolso por API para todos los métodos, así que el pedido queda en "reembolso pendiente" y la anulación se hace en su panel (el evento `VOIDED` cierra el reembolso). Un reembolso hecho directamente en cualquier panel también llega por webhook y se registra.

## Pruebas

`npm test` incluye `tests/gateways.test.ts`: firma de integridad de Wompi con el ejemplo oficial, checksum de eventos de Wompi, `x-signature` de Mercado Pago (válida, alterada, vencida) y firma de dLocal Go.
