# Dussets Store — tienda en modo demostración

Tienda de Robux (por Grupo o Gamepass) e ítems de juegos de Roblox: catálogo de 30 juegos y 620 productos, ficha de producto, carrito, verificación del pase en Roblox antes de pagar, pedidos con pago y entrega separados, cuenta con billetera y beneficios, asistente de soporte y panel de administración.

> **Las ventas reales están desactivadas** (`COMMERCE_ENABLED=false`). Ningún pago se cobra y nada se entrega. Roblox restringe vender Robux e ítems por dinero fuera de sus programas autorizados, y su público incluye menores: no actives el comercio real sin autorización por escrito y revisión legal. Ver `docs/pending.md`.

## Requisitos

- Node.js 22 o superior
- npm

## Instalación

```powershell
npm install
Copy-Item .env.example .env.local
```

Edita `.env.local` y pon valores largos y aleatorios en `ADMIN_TOKEN` (16+ caracteres) y `SESSION_SECRET` (32+).

## Uso

```powershell
npm run dev
```

| Página | Qué es |
|---|---|
| http://localhost:3000 | Portada con «Elige tu juego» (Blox Fruits primero) |
| /juegos, /juegos/blox-fruits | Juegos, catálogo con filtros, búsqueda y orden en la URL |
| /juegos/blox-fruits/dragon | Ficha con URL propia (también se abre como modal desde el catálogo) |
| /robux | Calculadora y compra por Gamepass o Grupo con verificación del pase |
| /checkout | Cotización del servidor, métodos con cargo y total, pago de prueba |
| /cuenta | Resumen, pedidos, billetera, beneficios y ajustes |
| /ayuda | Centro de ayuda; el asistente está en el botón flotante |
| /admin | Cola de entrega, pedidos, catálogo y verificación, juegos, soporte, precios (pide `ADMIN_TOKEN`) |

**Entrar:** se pide un código al correo. Sin proveedor de correo, la demo muestra el código en pantalla.

**Probar la verificación del pase sin cuenta de Roblox:** arranca con `ROBLOX_GATEWAY=mock` y usa el destinatario `demo_cliente` (su pase vale 9 R$; el botón «Simulación: hacer como si cambiara el precio» representa al cliente editándolo en Roblox). Con `ROBLOX_GATEWAY=live` (por defecto) se consultan las APIs públicas reales de Roblox.

**Pagar:** el adaptador de prueba abre `/pago/prueba/…`, que hace de pasarela: aprobar, rechazar, dejar vencer, o enviar webhooks duplicados, con importe alterado o con firma inválida.

Los datos de la demo se guardan en `.data/db.json`. Bórralo para volver al estado inicial.

## Comandos

| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo |
| `npm run build` / `npm start` | Build y servidor de producción |
| `npm run typecheck` | TypeScript estricto |
| `npm test` | Pruebas de dominio: cálculo 70/30, presupuesto, reglas del pase, estados, saldo |
| `npm run test:e2e` | Recorridos completos contra el servidor en marcha (requiere `ROBLOX_GATEWAY=mock`; con `RATE_LIMIT_SCALE=50` se puede repetir seguido) |
| `npm run import:catalog -- "<carpeta del paquete>"` | Importa juegos, productos e imágenes (idempotente) |
| `npm run roblox:prices -- <universeId> <salida.json>` | Descarga precios oficiales en Robux de una experiencia |

## Documentación

- `docs/architecture.md`: arquitectura, seguridad, estados y modelo de datos
- `docs/pending.md`: lo que falta conectar y las reglas que Dussets debe definir
- `docs/assets-credits.md` y `public/catalog/PROCEDENCIA.md`: origen de imágenes e iconos
- `docs/design-research.md`, `docs/motion.md`: decisiones visuales y de movimiento
- `prisma/schema.prisma`: modelo objetivo en PostgreSQL

## Actualizar precios y pases desde Roblox

Los precios de los ítems salen del precio oficial en Robux (o del costo al regalar, si es mayor) × la tarifa de
la tienda: en COP, **25 por Robux (1.000 Robux = $25.000)**; en las demás monedas, lo mismo que 1.000 Robux por
Grupo en esa moneda. Para traer precios nuevos, lo que Roblox ya no vende y los pases nuevos (con su ícono):

```bash
NODE_USE_ENV_PROXY=1 node scripts/update-roblox-catalog.mjs --fetch
```

La tienda vuelve a sincronizar el catálogo sola al detectar el cambio. La tabla completa de precios por moneda
está en `docs/precios-items.csv`, y el resumen de la última actualización en `data/catalog/roblox-update.json`.

## Publicar en un servidor

Guía paso a paso para un VPS de Hostinger (HTTPS, Cloudflare, copias de seguridad y actualizaciones):
[`docs/DEPLOY_VPS.md`](docs/DEPLOY_VPS.md).
