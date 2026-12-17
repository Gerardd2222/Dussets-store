import type { MetadataRoute } from "next";
import { readDb } from "@/server/store";

// Mapa del sitio para Google: páginas principales, cada juego publicado y cada producto visible.
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = (process.env.PUBLIC_URL || process.env.SITE_URL || "http://localhost:3000").replace(/\/+$/, "");
  const db = await readDb();
  const games = db.games.filter((g) => g.status === "published");
  const live = new Set(games.map((g) => g.slug));
  const main = ["", "/robux", "/juegos", "/plus", "/resenas", "/ayuda", "/soporte", "/terminos", "/privacidad", "/reembolsos"].map((p) => ({
    url: `${base}${p}`,
    changeFrequency: "weekly" as const,
    priority: p === "" ? 1 : p === "/robux" || p === "/juegos" ? 0.9 : 0.5,
  }));
  const gamePages = games.map((g) => ({ url: `${base}/juegos/${g.slug}`, changeFrequency: "weekly" as const, priority: 0.8 }));
  const products = db.products
    .filter((p) => p.published && live.has(p.gameSlug) && p.availability === "available" && p.delivery.giftingStatus !== "retired")
    .map((p) => ({ url: `${base}/juegos/${p.gameSlug}/${p.slug}`, changeFrequency: "weekly" as const, priority: 0.6 }));
  return [...main, ...gamePages, ...products];
}
