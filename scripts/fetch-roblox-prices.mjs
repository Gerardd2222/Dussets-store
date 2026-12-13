// Descarga los precios oficiales (en Robux) de pases y productos de desarrollador de una experiencia.
// Uso: node scripts/fetch-roblox-prices.mjs <universeId> <salida.json>
// Fuente: APIs públicas de Roblox (apis.roblox.com). Solo lectura, sin credenciales.
import { writeFileSync } from "node:fs";

const [universeId, out] = process.argv.slice(2);
if (!/^\d+$/.test(universeId ?? "") || !out) {
  console.error("Uso: node scripts/fetch-roblox-prices.mjs <universeId> <salida.json>");
  process.exit(1);
}

async function get(url) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (res.status === 429) { await new Promise((r) => setTimeout(r, 2000 * (attempt + 1))); continue; }
    if (!res.ok) throw new Error(`${res.status} ${url}`);
    return res.json();
  }
  throw new Error(`429 persistente ${url}`);
}

const passes = [];
let token = "";
do {
  const d = await get(`https://apis.roblox.com/game-passes/v1/universes/${universeId}/game-passes?passView=Full&pageSize=100${token ? `&pageToken=${encodeURIComponent(token)}` : ""}`);
  for (const p of d.gamePasses ?? []) passes.push({ kind: "gamepass", id: p.id, name: p.name, priceInRobux: p.price ?? null, isForSale: !!p.isForSale, iconAssetId: p.displayIconImageAssetId ?? null });
  token = d.nextPageToken ?? "";
} while (token);

const products = [];
let cursor = "";
do {
  const d = await get(`https://apis.roblox.com/developer-products/v2/universes/${universeId}/developerproducts?limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
  for (const p of d.developerProducts ?? []) products.push({ kind: "developer-product", id: p.ProductId, name: p.Name, priceInRobux: p.PriceInRobux ?? null, isForSale: !!p.IsForSale, iconAssetId: p.IconImageAssetId ?? null });
  cursor = d.nextPageCursor ?? "";
} while (cursor);

writeFileSync(out, JSON.stringify({ universeId: Number(universeId), fetchedAt: new Date().toISOString(), source: "apis.roblox.com", passes, products }, null, 2));
console.log(`${passes.length} pases, ${products.length} productos -> ${out}`);
