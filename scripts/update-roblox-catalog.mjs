// Actualiza el catálogo con los datos oficiales de Roblox: precio en Robux, si sigue a la venta y pases nuevos.
//
// Uso:
//   1) Baja los datos de cada juego:   NODE_USE_ENV_PROXY=1 node scripts/update-roblox-catalog.mjs --fetch
//   2) (o usa lo ya bajado en .data/roblox-raw/<juego>.json) y aplica: node scripts/update-roblox-catalog.mjs
//
// Qué hace:
//   - Productos con id de Roblox: actualiza precio e isForSale (lo que Roblox ya no vende queda "no disponible").
//   - Productos sin id: los enlaza si ahora hay un único pase/producto con el mismo nombre.
//   - Pases nuevos a la venta que no están en el catálogo: los agrega con su ícono oficial (sin inventar precios).
//   - El costo de regalo (gift.robux) nunca baja del precio oficial.
// Juegos excluidos de pases nuevos: los que apuntan a una experiencia de práctica o cuyos pases son donaciones.

import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const ROOT = path.resolve(import.meta.dirname, "..");
const RAW = path.join(ROOT, ".data/roblox-raw");
const productsFile = path.join(ROOT, "data/catalog/products.json");
const games = JSON.parse(readFileSync(path.join(ROOT, "data/catalog/games.json"), "utf8"));
const products = JSON.parse(readFileSync(productsFile, "utf8"));
const now = new Date().toISOString();
const today = now.slice(0, 10);

// Juegos cuyo universo no es la experiencia principal: no se agregan pases nuevos desde ahí.
const NO_NEW_PASSES = new Set(["bite-by-night"]);
// Pases que no son productos para vender (donaciones, pruebas).
const JUNK = /^(gamepass|test|donat|\d+\s*k?\s*robux)\b/i;

const norm = (s) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, " ").trim();
const clean = (s) => s.replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, "").replace(/\s+/g, " ").replace(/\s+([!?.,])/g, "$1").trim();
const slugify = (s) => norm(s).replace(/\s+/g, "-").slice(0, 60) || "pase";

if (process.argv.includes("--fetch")) {
  mkdirSync(RAW, { recursive: true });
  for (const g of games) {
    execFileSync(process.execPath, [path.join(ROOT, "scripts/fetch-roblox-prices.mjs"), String(g.roblox.universeId), path.join(RAW, `${g.slug}.json`)], { stdio: "inherit" });
  }
}

async function icons(ids) {
  const out = new Map();
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50);
    const r = await fetch(`https://thumbnails.roblox.com/v1/game-passes?gamePassIds=${chunk.join(",")}&size=150x150&format=Png&isCircular=false`, { signal: AbortSignal.timeout(20000) });
    if (!r.ok) continue;
    for (const t of (await r.json()).data ?? []) if (t.state === "Completed" && t.imageUrl) out.set(t.targetId, t.imageUrl);
  }
  return out;
}

const report = { priceChanged: [], nowUnavailable: [], backForSale: [], linked: [], added: [], skippedGames: [] };
const newPasses = [];

for (const g of games) {
  const file = path.join(RAW, `${g.slug}.json`);
  if (!existsSync(file)) { report.skippedGames.push(g.slug); continue; }
  const live = JSON.parse(readFileSync(file, "utf8"));
  const all = [...live.passes, ...live.products];
  const byId = new Map(all.map((x) => [`${x.kind}:${x.id}`, x]));
  const mine = products.filter((p) => p.gameSlug === g.slug);

  for (const p of mine) {
    let cur = p.roblox?.id ? byId.get(`${p.roblox.kind}:${p.roblox.id}`) : null;
    if (!p.roblox?.id) {
      const hits = all.filter((x) => norm(x.name) === norm(p.name));
      if (hits.length !== 1) continue;
      cur = hits[0];
      p.roblox = { universeId: live.universeId, kind: cur.kind, id: cur.id, priceInRobux: cur.priceInRobux, isForSale: cur.isForSale, matchedBy: "nombre exacto", fetchedAt: live.fetchedAt, status: "candidate" };
      p.robloxKind = cur.kind;
      report.linked.push([p.key, cur.priceInRobux]);
    }
    if (!cur) {
      // Ya no existe en Roblox.
      if (p.roblox.isForSale !== false) report.nowUnavailable.push([p.key, "ya no existe"]);
      p.roblox.isForSale = false;
      continue;
    }
    if (cur.priceInRobux !== p.roblox.priceInRobux) report.priceChanged.push([p.key, p.roblox.priceInRobux, cur.priceInRobux]);
    if (!cur.isForSale && p.roblox.isForSale !== false) report.nowUnavailable.push([p.key, "no está a la venta"]);
    if (cur.isForSale && p.roblox.isForSale === false) report.backForSale.push(p.key);
    p.roblox.priceInRobux = cur.priceInRobux;
    p.roblox.isForSale = !!cur.isForSale;
    p.roblox.fetchedAt = live.fetchedAt;
    // Regalar nunca cuesta menos que el precio oficial.
    if (p.gift && cur.priceInRobux != null && p.gift.robux < cur.priceInRobux) p.gift = { robux: cur.priceInRobux, source: "Roblox (precio oficial)", fetchedAt: live.fetchedAt };
  }

  if (NO_NEW_PASSES.has(g.slug)) continue;
  const passCat = mine.find((p) => p.robloxKind === "gamepass" && /pass|pase/i.test(p.categoryLabel)) ?? null;
  for (const x of live.passes) {
    if (!x.isForSale || !(x.priceInRobux > 0) || JUNK.test(clean(x.name))) continue;
    if (products.some((p) => p.gameSlug === g.slug && ((p.roblox?.kind === "gamepass" && p.roblox.id === x.id) || norm(p.name) === norm(x.name)))) continue;
    const name = clean(x.name);
    let slug = slugify(name);
    while (products.some((p) => p.key === `${g.slug}/${slug}`)) slug += "-2";
    const prod = {
      key: `${g.slug}/${slug}`,
      gameSlug: g.slug,
      slug,
      name,
      commercialCategory: passCat?.commercialCategory ?? "Gamepasses",
      category: passCat?.category ?? "gamepasses",
      categoryLabel: passCat?.categoryLabel ?? "Gamepasses",
      robloxKind: "gamepass",
      images: { card: null, detail: null, original: "", sha256: "" },
      roblox: { universeId: live.universeId, kind: "gamepass", id: x.id, priceInRobux: x.priceInRobux, isForSale: true, matchedBy: "id oficial (API de Roblox)", fetchedAt: live.fetchedAt, status: "candidate" },
      gift: { robux: x.priceInRobux, source: "Roblox (precio oficial del pase)", fetchedAt: live.fetchedAt },
      repeatable: false,
      maxQuantity: 1,
      reference: { source: `https://www.roblox.com/game-pass/${x.id}`, imageSource: "thumbnails.roblox.com", featured: false, giftInName: false, assetUse: "Ícono oficial del pase en Roblox", provisionalClass: "gamepass-nuevo" },
      reviewedAt: today,
      addedAt: today,
    };
    products.push(prod);
    newPasses.push(prod);
    report.added.push([prod.key, x.priceInRobux]);
  }
}

// Íconos oficiales de los pases nuevos.
const urls = await icons(newPasses.map((p) => p.roblox.id));
for (const p of newPasses) {
  const url = urls.get(p.roblox.id);
  if (!url) continue;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
    if (!res.ok) continue;
    const dir = path.join(ROOT, "public/catalog", p.gameSlug);
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, `${p.slug}.png`), Buffer.from(await res.arrayBuffer()));
    p.images.card = p.images.detail = p.images.original = `/catalog/${p.gameSlug}/${p.slug}.png`;
  } catch { /* sin ícono: la tarjeta usa el del juego */ }
  if (!p.images.card) p.images = null;
}

writeFileSync(productsFile, JSON.stringify(products, null, 2) + "\n");
writeFileSync(path.join(ROOT, "data/catalog/roblox-update.json"), JSON.stringify({ updatedAt: now, ...report }, null, 1) + "\n");
console.log(`precio cambiado: ${report.priceChanged.length} · ya no a la venta: ${report.nowUnavailable.length} · de nuevo a la venta: ${report.backForSale.length} · enlazados: ${report.linked.length} · pases nuevos: ${report.added.length} (con ícono: ${newPasses.filter((p) => p.images.card).length})`);
