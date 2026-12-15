import "server-only";
import { usableMethodIds } from "./payments/registry.ts";
import { readDb, type Db, type Game, type Product } from "./store.ts";
import { effectiveItemRates, itemPriceMinor, type ItemRates } from "./domain/itemPricing.ts";
import { basePer1000 } from "./domain/robux.ts";
import { isCurrencyCode, type CurrencyCode } from "./domain/money.ts";
import { commerceEnabled } from "./errors.ts";

export interface PublicProduct {
  key: string;
  gameSlug: string;
  slug: string;
  name: string;
  description: string | null;
  category: string;
  categoryLabel: string;
  itemType: Product["itemType"];
  robloxKind: Product["robloxKind"];
  image: string | null;
  priceMinor: number | null;
  priceInRobux: number | null;
  /** Robux que cuesta entregarlo como regalo, si es mayor que el precio normal. */
  giftRobux: number | null;
  /** "available": se puede añadir; "no_price": sin precio en esta moneda; "unavailable": no disponible. */
  state: "available" | "no_price" | "unavailable";
  /** true solo con un método de entrega confirmado por Dussets. En demo se puede probar igual. */
  deliveryVerified: boolean;
  deliveryKind: Product["delivery"]["kind"];
  requiresOnline: boolean;
  recipientRequirements: string | null;
  repeatable: boolean;
  maxQuantity: number;
  featured: boolean;
  sold: number;
}

export interface PublicGame {
  slug: string;
  name: string;
  icon: string | null;
  banner: string | null;
  order: number;
  productCount: number;
  fromMinor: number | null;
  categories: Array<{ id: string; label: string; count: number }>;
  deliveryVerified: boolean;
}

/** Unidades entregadas por producto, contadas de pedidos reales con la línea entregada. */
function soldCounts(db: Db): Map<string, number> {
  const m = new Map<string, number>();
  for (const o of db.orders) {
    if (o.demo && commerceEnabled()) continue;
    for (const l of o.lines) if (l.kind === "item" && l.productKey && l.fulfillment === "delivered") m.set(l.productKey, (m.get(l.productKey) ?? 0) + l.quantity);
  }
  return m;
}

/** Tarifas de ítems por moneda: las de /admin y, si falta, la de 1.000 Robux por Grupo en esa moneda. */
export function itemRatesFor(db: Db): ItemRates {
  const group = Object.fromEntries(Object.entries(db.settings.robuxPricing).filter(([, p]) => p).map(([c, p]) => [c, basePer1000("group", p!)]));
  return effectiveItemRates(db.settings.itemRates, group);
}

export function toPublicProduct(p: Product, currency: CurrencyCode, db: Db, sold = soldCounts(db)): PublicProduct {
  const priceMinor = itemPriceMinor({ priceInRobux: costRobux(p), overrideMinor: p.priceOverride[currency] ?? null }, currency, itemRatesFor(db));
  const deliveryVerified = p.delivery.giftingStatus === "verified" && p.delivery.kind !== "unset";
  const sellable = p.availability === "available" && p.delivery.giftingStatus !== "unavailable" && p.delivery.giftingStatus !== "retired";
  return {
    key: p.key,
    gameSlug: p.gameSlug,
    slug: p.slug,
    name: p.name,
    description: p.description,
    category: p.category,
    categoryLabel: p.categoryLabel,
    itemType: p.itemType,
    robloxKind: p.robloxKind,
    image: p.images?.card ?? null,
    priceMinor,
    priceInRobux: p.roblox?.priceInRobux ?? null,
    giftRobux: p.gift && p.gift.robux > (p.roblox?.priceInRobux ?? 0) ? p.gift.robux : null,
    state: !sellable ? "unavailable" : priceMinor == null ? "no_price" : "available",
    deliveryVerified,
    deliveryKind: p.delivery.kind,
    requiresOnline: p.delivery.requiresOnline,
    recipientRequirements: p.delivery.recipientRequirements,
    repeatable: p.repeatable,
    maxQuantity: p.maxQuantity,
    featured: p.featured,
    sold: sold.get(p.key) ?? 0,
  };
}

/**
 * Robux en los que se basa el precio: el mayor entre el precio oficial en Roblox y el costo de
 * entregarlo como regalo. Así un producto que cuesta más al regalarse nunca se vende por debajo del costo.
 */
export function costRobux(p: Product): number | null {
  const official = p.roblox?.priceInRobux ?? null;
  const gift = p.gift?.robux ?? null;
  if (official == null) return gift;
  if (gift == null) return official;
  return Math.max(official, gift);
}

const visible = (p: Product) => p.published && p.delivery.giftingStatus !== "retired";

export function parseCurrency(v: string | undefined | null): CurrencyCode {
  return v && isCurrencyCode(v) ? v : "COP";
}

function summarize(g: Game, products: PublicProduct[]): PublicGame {
  const cats = new Map<string, { id: string; label: string; count: number }>();
  for (const p of products) {
    const c = cats.get(p.category) ?? { id: p.category, label: p.categoryLabel, count: 0 };
    c.count++;
    cats.set(p.category, c);
  }
  const prices = products.filter((p) => p.state === "available" && p.priceMinor != null).map((p) => p.priceMinor!);
  return {
    slug: g.slug,
    name: g.name,
    icon: g.icon,
    banner: g.banner,
    order: g.order,
    productCount: products.length,
    fromMinor: prices.length ? Math.min(...prices) : null,
    categories: [...cats.values()].sort((a, b) => b.count - a.count),
    deliveryVerified: products.length > 0 && products.every((p) => p.deliveryVerified),
  };
}

export async function listGames(currency: CurrencyCode): Promise<PublicGame[]> {
  const db = await readDb();
  const sold = soldCounts(db);
  return db.games
    .filter((g) => g.status === "published")
    .map((g) => summarize(g, db.products.filter((p) => p.gameSlug === g.slug && visible(p)).map((p) => toPublicProduct(p, currency, db, sold))));
}

export async function getGame(slug: string, currency: CurrencyCode) {
  const db = await readDb();
  const g = db.games.find((x) => x.slug === slug && x.status === "published");
  if (!g) return null;
  const sold = soldCounts(db);
  const products = db.products.filter((p) => p.gameSlug === slug && visible(p)).map((p) => toPublicProduct(p, currency, db, sold));
  const reviews = db.reviews.filter((r) => r.status === "approved" && r.verified && r.gameSlug === slug);
  return { game: summarize(g, products), products, reviews, commerceEnabled: commerceEnabled() };
}

/**
 * Recomendaciones para la ficha: mismo juego, otro producto, disponible y con precio.
 * Prioridad: productos complementarios (otra categoría o tipo), después los más entregados, después precio.
 * Un pase ya elegido no se recomienda dos veces; nada se añade solo.
 */
export function recommend(current: PublicProduct, all: PublicProduct[], manual: string[] = [], limit = 6): PublicProduct[] {
  const pool = all.filter((p) => p.key !== current.key && p.state === "available");
  const pinned = manual.map((k) => pool.find((p) => p.key === k)).filter((p): p is PublicProduct => !!p);
  const rest = pool
    .filter((p) => !pinned.includes(p))
    .sort((a, b) => {
      const comp = Number(b.category !== current.category) - Number(a.category !== current.category);
      return comp || b.sold - a.sold || Number(b.featured) - Number(a.featured) || (a.priceMinor ?? 0) - (b.priceMinor ?? 0);
    });
  return [...pinned, ...rest].slice(0, limit);
}

export async function getProduct(gameSlug: string, productSlug: string, currency: CurrencyCode) {
  const db = await readDb();
  const g = db.games.find((x) => x.slug === gameSlug && x.status === "published");
  if (!g) return null;
  const raw = db.products.find((p) => p.gameSlug === gameSlug && p.slug === productSlug && visible(p));
  if (!raw) return null;
  const sold = soldCounts(db);
  const all = db.products.filter((p) => p.gameSlug === gameSlug && visible(p)).map((p) => toPublicProduct(p, currency, db, sold));
  const product = all.find((p) => p.key === raw.key)!;
  const usable = usableMethodIds();
  return {
    game: summarize(g, all),
    product,
    detailImage: raw.images?.detail ?? null,
    recommendations: recommend(product, all, raw.related),
    paymentMethods: db.paymentMethods.filter((m) => m.enabled && usable.has(m.id)).map((m) => ({ id: m.id, name: m.name, currencies: m.currencies })),
    commerceEnabled: commerceEnabled(),
    supportHours: db.settings.supportHours,
  };
}

export interface SearchHit {
  type: "game" | "product";
  href: string;
  title: string;
  subtitle: string;
  image: string | null;
  priceMinor: number | null;
}

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").trim();

/** Búsqueda global de juegos y productos. Coincidencias por palabra, juegos primero. */
export async function search(q: string, currency: CurrencyCode, limit = 12): Promise<SearchHit[]> {
  const terms = norm(q).split(/\s+/).filter(Boolean).slice(0, 6);
  if (!terms.length) return [];
  const db = await readDb();
  const published = new Set(db.games.filter((g) => g.status === "published").map((g) => g.slug));
  const gameName = new Map(db.games.map((g) => [g.slug, g.name]));
  const score = (text: string) => {
    const t = norm(text);
    let s = 0;
    for (const term of terms) {
      if (!t.includes(term)) return 0;
      s += t.startsWith(term) ? 3 : t.includes(` ${term}`) ? 2 : 1;
    }
    return s;
  };
  const hits: Array<SearchHit & { score: number }> = [];
  for (const g of db.games) {
    if (!published.has(g.slug)) continue;
    const s = score(g.name);
    if (s) hits.push({ type: "game", href: `/juegos/${g.slug}`, title: g.name, subtitle: "Juego", image: g.icon, priceMinor: null, score: s + 10 });
  }
  for (const p of db.products) {
    if (!visible(p) || !published.has(p.gameSlug)) continue;
    const s = score(`${p.name} ${gameName.get(p.gameSlug)}`);
    if (!s) continue;
    const pub = toPublicProduct(p, currency, db, new Map());
    hits.push({ type: "product", href: `/juegos/${p.gameSlug}/${p.slug}`, title: p.name, subtitle: `${gameName.get(p.gameSlug)} · ${p.categoryLabel}`, image: pub.image, priceMinor: pub.priceMinor, score: s });
  }
  if ("robux".includes(terms[0]!) || terms.includes("robux")) {
    hits.push({ type: "product", href: "/robux", title: "Comprar Robux", subtitle: "Por Grupo o Gamepass", image: null, priceMinor: null, score: 50 });
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, limit).map(({ score: _s, ...h }) => h);
}

/** Productos para la portada: destacados y más vendidos, mezclando juegos (máximo 2 por juego). */
export async function popularProducts(currency: CurrencyCode, limit = 8): Promise<Array<PublicProduct & { gameName: string }>> {
  const db = await readDb();
  const sold = soldCounts(db);
  const games = db.games.filter((g) => g.status === "published");
  const name = new Map(games.map((g) => [g.slug, g.name]));
  const order = new Map(games.map((g, i) => [g.slug, i]));
  const all = db.products
    .filter((p) => name.has(p.gameSlug) && visible(p))
    .map((p) => ({ ...toPublicProduct(p, currency, db, sold), gameName: name.get(p.gameSlug)! }))
    .filter((p) => p.state === "available" && p.image)
    .sort((a, b) => Number(b.featured) - Number(a.featured) || b.sold - a.sold || (order.get(a.gameSlug)! - order.get(b.gameSlug)!) || (b.priceMinor ?? 0) - (a.priceMinor ?? 0));
  const perGame = new Map<string, number>();
  const out: Array<PublicProduct & { gameName: string }> = [];
  for (const p of all) {
    const n = perGame.get(p.gameSlug) ?? 0;
    if (n >= 2) continue;
    perGame.set(p.gameSlug, n + 1);
    out.push(p);
    if (out.length >= limit) break;
  }
  return out;
}
