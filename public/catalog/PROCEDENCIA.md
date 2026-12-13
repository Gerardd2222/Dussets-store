# Procedencia de las imágenes de esta carpeta

- 30 iconos de juego (`<juego>/icono.webp`) y 617 imágenes de producto (`<juego>/<producto>.webp`).
- Son imágenes de los ítems y gamepasses de cada juego original de Roblox, extraídas el 2026-12-12 con el paquete «Dussets_Peek_Analisis». Según el dueño de Dussets, corresponden al arte del juego y no a material propio de Peek Store.
- Cada producto guarda en `data/catalog/products.json` la URL de la ficha consultada (`reference.source`), la URL de la imagen (`reference.imageSource`), la ruta original del paquete y el SHA-256 del archivo.
- Tres productos no tienen imagen (Style Slot 14, 15 y 16 de Volleyball Legends): la tienda muestra el marcador de Dussets.
- El arte de cada juego pertenece a sus creadores.

Para volver a importarlas: `npm run import:catalog -- "<carpeta del paquete>"`.
