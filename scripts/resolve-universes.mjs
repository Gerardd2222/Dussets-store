// Busca el universeId de cada juego del paquete de referencia con la búsqueda pública de Roblox.
// El resultado es una COINCIDENCIA CANDIDATA (primer resultado cuyo nombre contiene el del juego):
// queda marcada así hasta que alguien la confirme en /admin.
// Uso: NODE_USE_ENV_PROXY=1 node scripts/resolve-universes.mjs <carpeta-del-paquete> <salida.json>
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const [pkg, out] = process.argv.slice(2);
const rows = readFileSync(path.join(pkg, "prioridad-juegos.csv"), "utf8").replace(/^﻿/, "").trim().split("\n").slice(1);
const norm = (s) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9+]+/g, " ").trim();
const result = [];
for (const row of rows) {
  const name = row.split(",")[1];
  const q = name.replace(/^\[[^\]]*\]\s*/, "");
  const url = `https://apis.roblox.com/search-api/omni-search?searchQuery=${encodeURIComponent(q)}&sessionId=${crypto.randomUUID()}&pageType=all`;
  let match = null;
  try {
    const d = await (await fetch(url, { signal: AbortSignal.timeout(15000) })).json();
    const games = (d.searchResults ?? []).filter((g) => g.contentGroupType === "Game").flatMap((g) => g.contents ?? []);
    const hit = games.find((g) => norm(g.name).includes(norm(q))) ?? null;
    if (hit) match = { universeId: hit.universeId, rootPlaceId: hit.rootPlaceId ?? null, robloxName: hit.name, playerCount: hit.playerCount ?? null };
  } catch (e) {
    match = { error: String(e) };
  }
  result.push({ game: name, query: q, match, status: match && !match.error ? "candidate" : "not_found" });
  console.log(name, "->", match?.universeId ?? "sin coincidencia", match?.robloxName ?? "");
  await new Promise((r) => setTimeout(r, 400));
}
writeFileSync(out, JSON.stringify({ resolvedAt: new Date().toISOString(), method: "omni-search, primer resultado con el nombre incluido", games: result }, null, 2));
