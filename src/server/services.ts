import "server-only";
import { usableMethodIds } from "./payments/registry.ts";
import { z } from "zod";
import { readDb, mutateDb, newId, audit, type Review, type Db } from "./store.ts";
import type { CountryCode, DeliveryMethodId } from "./domain/catalogSeed.ts";
import type { CurrencyCode } from "./domain/money.ts";
import { overallStatus } from "./domain/lifecycle.ts";
import { DomainError, commerceEnabled } from "./errors.ts";

export { DomainError, commerceEnabled };

// ---------- Catálogo público de Robux ----------

export interface PublicPackage {
  amount: number;
  method: DeliveryMethodId;
  currency: CurrencyCode;
  priceMinor: number | null;
  available: boolean;
}

export interface PublicCatalog {
  countries: Db["countries"];
  deliveryMethods: Db["deliveryMethods"];
  paymentMethods: Db["paymentMethods"];
  packages: PublicPackage[];
  amounts: number[];
  commerceEnabled: boolean;
  settings: Pick<Db["settings"], "supportHours" | "supportTimezone" | "deliveredRobuxClaim">;
  faqs: Db["faqs"];
  robuxLimits: Partial<Record<CurrencyCode, { min: number; max: number; perRobux: Record<DeliveryMethodId, number> }>>;
  games: Array<{ slug: string; name: string; icon: string | null }>;
}

export async function getCatalog(): Promise<PublicCatalog> {
  const db = await readDb();
  const amounts = [...new Set(db.prices.map((p) => p.amount))].sort((a, b) => a - b);
  const robuxLimits: PublicCatalog["robuxLimits"] = {};
  for (const [cur, p] of Object.entries(db.settings.robuxPricing)) {
    if (p) robuxLimits[cur as CurrencyCode] = { min: p.min, max: p.max, perRobux: p.minorPerRobux };
  }
  const usable = usableMethodIds();
  return {
    countries: db.countries,
    deliveryMethods: db.deliveryMethods.filter((m) => m.enabled),
    paymentMethods: db.paymentMethods.filter((m) => m.enabled && usable.has(m.id)),
    packages: db.prices.map((p) => ({ amount: p.amount, method: p.method, currency: p.currency, priceMinor: p.available ? p.priceMinor : null, available: p.available })),
    amounts,
    commerceEnabled: commerceEnabled(),
    settings: { supportHours: db.settings.supportHours, supportTimezone: db.settings.supportTimezone, deliveredRobuxClaim: db.settings.deliveredRobuxClaim },
    faqs: db.faqs,
    robuxLimits,
    games: db.games.filter((g) => g.status === "published").map((g) => ({ slug: g.slug, name: g.name, icon: g.icon })),
  };
}

// ---------- Actividad (solo entregas reales, anonimizadas) ----------

export interface ActivityItem {
  user: string;
  amount: number;
  label: string;
  country: CountryCode;
  method: DeliveryMethodId | "item";
  status: "COMPLETED";
  at: string;
  demo: boolean;
  /** Imagen del producto (o null para Robux) y juego al que pertenece. */
  image?: string | null;
  game?: string | null;
}

export function maskUser(name: string): string {
  if (name.length <= 2) return `${name[0] ?? "*"}*****`;
  return `${name.slice(0, 2)}*****`;
}

export async function getActivity(limit = 8): Promise<ActivityItem[]> {
  const db = await readDb();
  const out: ActivityItem[] = [];
  for (const o of db.orders) {
    if (overallStatus(o.payment, o.lines.map((l) => l.fulfillment)) !== "delivered") continue;
    for (const l of o.lines) {
      out.push({
        user: maskUser(l.recipient.username),
        amount: l.robux?.net ?? l.quantity,
        label: l.robux ? "Robux" : l.name,
        country: o.country,
        method: l.robux?.method ?? "item",
        status: "COMPLETED",
        at: o.updatedAt,
        demo: o.demo,
        image: l.image ?? null,
        game: l.gameSlug ? (db.games.find((g) => g.slug === l.gameSlug)?.name ?? null) : null,
      });
    }
  }
  return out.sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, limit);
}

// ---------- Reseñas ----------

export type PublicReview = Omit<Review, "orderCode" | "status">;

export async function getApprovedReviews(): Promise<PublicReview[]> {
  const db = await readDb();
  return db.reviews.filter((r) => r.status === "approved").map(({ orderCode: _c, status: _s, ...r }) => r);
}

export const reviewSchema = z.object({
  orderCode: z.string().trim().toUpperCase().regex(/^DS-[A-Z0-9]{6}$/),
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().min(10, "Escribe al menos 10 caracteres").max(280, "Máximo 280 caracteres"),
});

/** Solo el dueño de un pedido entregado puede reseñarlo; queda pendiente de moderación y enlazado al pedido. */
export async function submitReview(userId: string, input: z.infer<typeof reviewSchema>): Promise<void> {
  await mutateDb((db) => {
    const o = db.orders.find((x) => x.code === input.orderCode);
    if (!o || o.userId !== userId) throw new DomainError("order", "Pedido no encontrado.", 404);
    if (overallStatus(o.payment, o.lines.map((l) => l.fulfillment)) !== "delivered") throw new DomainError("order", "Solo un pedido entregado puede dejar reseña.", 409);
    if (o.reviewed) throw new DomainError("order", "Este pedido ya tiene una reseña.", 409);
    o.reviewed = true;
    const name = o.lines[0]?.recipient.username ?? "Cliente";
    db.reviews.unshift({
      id: newId(),
      name: `${name.slice(0, 2)}***${name.slice(-1)}`,
      rating: input.rating,
      comment: input.comment,
      createdAt: new Date().toISOString(),
      status: "pending",
      verified: !o.demo,
      demo: o.demo,
      orderCode: o.code,
      country: o.country,
      gameSlug: o.lines.find((l) => l.gameSlug)?.gameSlug,
    });
    audit(db, userId, "review.submit", o.code);
  });
}
