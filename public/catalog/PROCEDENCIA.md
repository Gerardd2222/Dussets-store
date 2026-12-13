# Procedencia de las imágenes de esta carpeta

Material de **referencia privada**. No publicar tal cual.

- Origen: paquete «Dussets_Peek_Analisis» (revisión del 2026-12-12) exportado del catálogo público de peekstore.com.
- 30 iconos de juego (`<juego>/icono.webp`) y 617 imágenes de producto (`<juego>/<producto>.webp`).
- Cada producto guarda en `data/catalog/products.json` la URL de origen (`reference.source`), la URL de la imagen (`reference.imageSource`), la ruta original del paquete y el SHA-256 del archivo.
- Tres productos no tienen imagen (Style Slot 14, 15 y 16 de Volleyball Legends): la tienda muestra el marcador de Dussets, no una imagen inventada.
- El arte de cada juego pertenece a sus creadores; las composiciones con título son de la tienda de referencia.

Antes de publicar Dussets: sustituir por arte propio o con permiso, y volver a importar con `npm run import:catalog -- "<carpeta>"`.
