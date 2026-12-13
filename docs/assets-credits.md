# Assets y créditos

## Imágenes generadas (public/img)

Generadas con IA desde Figma (modelo gpt-image-2.5-flare) en el archivo «Dussets Store — assets» del equipo de Figma del usuario. Arte original monocromático; no usa el logo de Roblox.

| Archivo | Uso | Prompt resumido |
|---|---|---|
| `hero-desktop.png` (1536×864) | Hero escritorio | Avatar de bloques con gafas y chaqueta negra a la derecha, monedas hexagonales cromadas, lado izquierdo negro para texto |
| `hero-mobile.png` (1024×1536) | Hero móvil | Mismo personaje en vertical, parte superior despejada |
| `pack-coin.png` | Paquetes de 200 y 400 | Una moneda hexagonal cromada |
| `pack-small.png` | Paquetes de 500 y 1.000 | Pila corta de cuatro monedas |
| `pack-stack.png` | Paquetes de 2.000 a 10.000 | Torre de monedas con monedas sueltas |
| `method-group.png` | Tarjeta Robux por Grupo | Tres avatares de bloques juntos |
| `method-gamepass.png` | Tarjeta Robux por Gamepass | Pase cromado con emblema hexagonal |
| `share.jpg` | Imagen para redes (1200×630) | Recorte del hero |

Revisa los términos de uso de imágenes generadas de tu plan de Figma antes del uso comercial. Los PNG pesan entre 0,7 y 2,2 MB; `next/image` los sirve en AVIF/WebP redimensionados.

## Iconos (public/icons)

Obtenidos con `scripts/icons.mjs` de tasteskill; detalle en `public/icons/icons-credits.json`.

- PayPal: SVG Logos (Gil Barbara), CC0.
- Binance, Tether: Simple Icons, CC0 (marca de un color).
- Google: SVG Logos, CC0 (no usado aún).

Los logos son marcas de sus dueños.

## Faltan (los aporta Dussets)

- **Logo original de Dussets en SVG** → `public/brand/logo.svg`. Hoy se usa un sustituto tipográfico en `src/components/layout/Brand.tsx`.
- **Logos oficiales de Nequi y Bancolombia** de sus kits de prensa (no hay versión con licencia libre). Hoy se muestran con su inicial.
- Fotos o capturas reales de pedidos entregados, si se quieren mostrar.
- Ilustraciones propias para «Cómo funciona» y estados vacíos (hoy son números e iconos de Lucide).

## Catálogo de juegos

Las imágenes de `public/catalog/` (iconos de 30 juegos y 617 productos) son el arte de los ítems y gamepasses de cada juego de Roblox, extraído con el paquete de análisis. Su procedencia por archivo está en `public/catalog/PROCEDENCIA.md` y `data/catalog/products.json`. El arte pertenece a los creadores de cada juego.

Los precios oficiales en Robux se leyeron de las APIs públicas de Roblox el 2026-12-13 (`scripts/fetch-roblox-prices.mjs`), y el costo al regalar de cada ficha de la tienda de referencia (`scripts/fetch-reference-robux.mjs`).
