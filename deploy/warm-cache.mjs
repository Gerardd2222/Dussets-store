// "Calienta" las imágenes de la tienda después de publicar: visita las páginas principales y pide cada
// imagen optimizada una vez, para que ningún visitante tenga que esperar a que se genere.
// Uso: node deploy/warm-cache.mjs [http://127.0.0.1:3000]
const BASE = (process.argv[2] ?? "http://127.0.0.1:3000").replace(/\/+$/, "");
const CONCURRENCY = 4;

async function text(url) {
  const r = await fetch(url, { headers: { "user-agent": "dussets-warm-cache" }, signal: AbortSignal.timeout(30000) });
  return r.ok ? r.text() : "";
}

const pages = new Set(["/", "/robux", "/juegos", "/plus", "/resenas", "/ayuda", "/soporte"]);
// Todas las páginas de juego, desde el mapa del sitio.
const sitemap = await text(`${BASE}/sitemap.xml`);
for (const m of sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)) {
  const p = new URL(m[1]).pathname;
  if (/^\/juegos\/[^/]+$/.test(p)) pages.add(p);
}

const images = new Set();
for (const p of pages) {
  const html = await text(BASE + p);
  for (const m of html.matchAll(/\/_next\/image\?url=[^"'\s,\\]+/g)) { const u = m[0].replace(/&amp;/g, "&"); if (/[?&]w=\d+/.test(u)) images.add(u); }
}

let done = 0, failed = 0;
const list = [...images];
async function worker() {
  while (list.length) {
    const u = list.pop();
    try {
      const r = await fetch(BASE + u, { headers: { accept: "image/webp,image/*" }, signal: AbortSignal.timeout(60000) });
      await r.arrayBuffer();
      if (!r.ok) failed++;
    } catch {
      failed++;
    }
    done++;
  }
}
const t0 = Date.now();
await Promise.all(Array.from({ length: CONCURRENCY }, worker));
console.log(`${pages.size} páginas · ${done} imágenes listas en ${((Date.now() - t0) / 1000).toFixed(0)} s${failed ? ` · ${failed} con error` : ""}`);
