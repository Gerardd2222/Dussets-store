// Importa el paquete de referencia (juegos, productos e imágenes) como BORRADOR del catálogo de Dussets.
//
// Uso:
//   node scripts/import-catalog.mjs "<carpeta del paquete>"
//
// Idempotente: la clave estable de cada producto es `<slug-juego>/<slug-producto>`, tomada de la URL
// de origen del catálogo de referencia (no del nombre del archivo de imagen). Repetir la importación
// actualiza los mismos registros; no crea duplicados. Los campos que administra Dussets (verificación
// de gifting, precio manual, publicación, destacados) viven en la base de datos y la importación no los toca.
//
// Precios: se cruzan por NOMBRE EXACTO con los precios oficiales en Robux que publica Roblox
// (scripts/fetch-roblox-prices.mjs). Esa coincidencia queda marcada como "candidata" hasta que se confirme
// en /admin. Un producto sin coincidencia queda sin precio: no se inventa.

import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";

const pkg = process.argv[2];
if (!pkg || !existsSync(path.join(pkg, "catalogo-productos.json"))) {
  console.error('Uso: node scripts/import-catalog.mjs "<carpeta del paquete con catalogo-productos.json>"');
  process.exit(1);
}

const ROOT = path.resolve(import.meta.dirname, "..");
const OUT_DIR = path.join(ROOT, "data/catalog");
const IMG_DIR = path.join(ROOT, "public/catalog");
const RAW_DIR = path.join(ROOT, ".data/roblox-raw");
const REVIEWED_AT = "2026-12-12";

const slugify = (s) =>
  s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const lastSegment = (url) => new URL(url).pathname.split("/").filter(Boolean).pop();

const items = JSON.parse(readFileSync(path.join(pkg, "catalogo-productos.json"), "utf8"));
const priorityRows = readFileSync(path.join(pkg, "prioridad-juegos.csv"), "utf8").replace(/^﻿/, "").trim().split("\n").slice(1);
const missing = JSON.parse(readFileSync(path.join(pkg, "imagenes-pendientes.json"), "utf8"));
const universes = JSON.parse(readFileSync(path.join(ROOT, "data/roblox/universes.json"), "utf8"));
// Costo en Robux de entregar cada producto como regalo, leído de la tienda de referencia
// (scripts/fetch-reference-robux.mjs). Puede ser mayor que el precio normal del producto.
const refFile = path.join(ROOT, "data/catalog/reference-robux.json");
const reference = existsSync(refFile) ? JSON.parse(readFileSync(refFile, "utf8")) : { prices: {}, fetchedAt: null };

// Categorías comerciales de la referencia -> nombre y orden en Dussets. El tipo técnico va aparte.
const CATEGORY_LABEL = {
  "Gamepasses": "Gamepasses",
  "Permanent Fruits": "Frutas permanentes",
  "Products": "Boosts y productos",
  "Productos": "Productos",
};

// Juegos: orden y prioridad editorial propuestos en el paquete (no es un ranking medido).
const games = [];
for (const row of priorityRows) {
  const cols = row.split(",");
  const [order, name, productCount, , , , priority] = cols;
  const source = cols[cols.length - 1].trim();
  const refSlug = lastSegment(source);
  const slug = slugify(name); // identificador propio de Dussets, estable y legible
  const folder = readdirSync(path.join(pkg, "imagenes de los juegos")).find((f) => [refSlug, slug].includes(f.replace(/^\d+-/, "")));
  const uni = universes.games.find((g) => g.game === name);
  const iconSrc = folder ? path.join(pkg, "imagenes de los juegos", folder, "icono-juego.webp") : null;
  let icon = null;
  if (iconSrc && existsSync(iconSrc)) {
    mkdirSync(path.join(IMG_DIR, slug), { recursive: true });
    copyFileSync(iconSrc, path.join(IMG_DIR, slug, "icono.webp"));
    icon = `/catalog/${slug}/icono.webp`;
  }
  games.push({
    slug,
    name,
    order: Number(order),
    priority,
    // Un juego sin productos en la revisión queda como borrador hasta comprobar su catálogo.
    status: Number(productCount) > 0 ? "published" : "draft",
    icon,
    banner: icon, // la referencia solo trae un icono: no se fabrica un banner distinto
    source,
    reviewedAt: REVIEWED_AT,
    roblox: uni?.match?.universeId
      ? { universeId: uni.match.universeId, robloxName: uni.match.robloxName, status: "candidate", method: universes.method }
      : null,
  });
}

function robloxIndex(gameSlug) {
  const file = path.join(RAW_DIR, `${gameSlug}.json`);
  if (!existsSync(file)) return null;
  const d = JSON.parse(readFileSync(file, "utf8"));
  const map = new Map();
  for (const x of [...d.passes, ...d.products]) {
    const k = x.name.trim().toLowerCase();
    // Dos productos de Roblox con el mismo nombre exacto: ambiguo, no se usa.
    map.set(k, map.has(k) ? "ambiguous" : { ...x, universeId: d.universeId, fetchedAt: d.fetchedAt });
  }
  return map;
}

// Los archivos de precios se nombraron con el slug del nombre del juego; se busca el que corresponde.
const rawBySlug = new Map();
for (const g of games) {
  const nameSlug = slugify(g.name);
  rawBySlug.set(g.slug, robloxIndex(nameSlug));
}

const products = [];
const seen = new Set();
let copied = 0;
for (const it of items) {
  const game = games.find((g) => g.name === it.juego);
  if (!game) throw new Error(`Juego desconocido: ${it.juego}`);
  const slug = lastSegment(it.fuente);
  const key = `${game.slug}/${slug}`;
  if (seen.has(key)) throw new Error(`Clave repetida en el paquete: ${key}`);
  seen.add(key);

  let image = null;
  let imageSha256 = null;
  const src = it.imagen_local ? path.join(pkg, it.imagen_local) : null;
  if (src && existsSync(src)) {
    const destRel = `/catalog/${game.slug}/${slug}.webp`;
    mkdirSync(path.join(IMG_DIR, game.slug), { recursive: true });
    copyFileSync(src, path.join(ROOT, "public", destRel));
    imageSha256 = createHash("sha256").update(readFileSync(src)).digest("hex");
    image = destRel;
    copied++;
  }

  const idx = rawBySlug.get(game.slug);
  const hit = idx?.get(it.producto.trim().toLowerCase());
  const match = hit && hit !== "ambiguous" ? hit : null;

  products.push({
    key,
    gameSlug: game.slug,
    slug,
    name: it.producto,
    commercialCategory: it.categoria_peek,
    category: slugify(CATEGORY_LABEL[it.categoria_peek] ?? it.categoria_peek),
    categoryLabel: CATEGORY_LABEL[it.categoria_peek] ?? it.categoria_peek,
    // Tipo técnico según Roblox (solo si hay coincidencia de nombre), independiente de la categoría comercial.
    robloxKind: match ? match.kind : "unknown",
    images: image
      ? { card: image, detail: image, original: it.imagen_local, sha256: imageSha256 }
      : null,
    roblox: match
      ? {
          universeId: match.universeId,
          kind: match.kind,
          id: match.id,
          priceInRobux: match.priceInRobux,
          isForSale: match.isForSale,
          matchedBy: "nombre exacto",
          fetchedAt: match.fetchedAt,
          status: "candidate",
        }
      : hit === "ambiguous"
        ? { status: "ambiguous" }
        : null,
    // Repetible: un producto de desarrollador puede comprarse varias veces; un pase, una sola vez por cuenta.
    gift: reference.prices[key] != null ? { robux: reference.prices[key], source: reference.source, fetchedAt: reference.fetchedAt } : null,
    repeatable: match ? match.kind === "developer-product" : false,
    maxQuantity: match?.kind === "developer-product" ? 10 : 1,
    reference: {
      source: it.fuente,
      imageSource: it.fuente_imagen ?? null,
      featured: !!it.destacado_peek, // marcador de la tienda de referencia; no es una venta de Dussets
      giftInName: !!it.gift_en_nombre_peek, // señal del nombre en la referencia, no una prueba técnica
      assetUse: it.uso_asset,
      provisionalClass: it.clasificacion_provisional,
    },
    reviewedAt: REVIEWED_AT,
  });
}

for (const m of missing) {
  const p = products.find((x) => x.reference.source === m.url);
  if (p && p.images) throw new Error(`Imagen pendiente con archivo: ${m.url}`);
}

mkdirSync(OUT_DIR, { recursive: true });
writeFileSync(path.join(OUT_DIR, "games.json"), JSON.stringify(games, null, 1) + "\n");
writeFileSync(path.join(OUT_DIR, "products.json"), JSON.stringify(products, null, 1) + "\n");

const priced = products.filter((p) => p.roblox?.priceInRobux != null).length;
console.log(`${games.length} juegos (${games.filter((g) => g.status === "draft").length} en borrador), ${products.length} productos, ${copied} imágenes, ${products.length - copied} sin imagen, ${priced} con precio oficial candidato.`);
