// Lee, ficha por ficha, el costo en Robux que publica la tienda de referencia (campo priceRobux)
// para cada producto del catálogo. Sirve para detectar productos que cuestan más al regalarse
// que su precio normal en Roblox. Solo lectura, con pausas entre peticiones.
// Uso: NODE_USE_ENV_PROXY=1 node scripts/fetch-reference-robux.mjs
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const products = JSON.parse(readFileSync(path.join(ROOT, "data/catalog/products.json"), "utf8"));
const out = {};
let ok = 0;
for (const p of products) {
  const url = p.reference.source;
  try {
    const res = await fetch(url, { headers: { "user-agent": "Mozilla/5.0", "accept-language": "es" }, signal: AbortSignal.timeout(20000) });
    const html = (await res.text()).replace(/\\"/g, '"');
    const esc = p.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const m = html.match(new RegExp(`"kind":"ingame","id":"[^"]+","name":"${esc}","priceRobux":(\\d+)`)) ?? html.match(/"priceRobux":(\d+)/);
    out[p.key] = m ? Number(m[1]) : null;
    if (m) ok++;
  } catch (e) {
    out[p.key] = null;
  }
  await new Promise((r) => setTimeout(r, 250));
}
writeFileSync(path.join(ROOT, "data/catalog/reference-robux.json"), JSON.stringify({ fetchedAt: new Date().toISOString(), source: "peekstore.com (priceRobux de cada ficha)", prices: out }, null, 1) + "\n");
console.log(`${ok} de ${products.length} con costo en Robux`);
