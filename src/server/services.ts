import "server-only";
import type { ExternalSale } from "./externalSales.ts";
import { bogotaDate } from "./domain/finance.ts";
import { contactEmail } from "./guests.ts";
import { socialProviders } from "./social.ts";
import type { SocialProvider } from "./domain/social.ts";
import { basePer1000, quoteRobux } from "./domain/robux.ts";
import { usableMethodIds } from "./payments/registry.ts";
import { z } from "zod";
import { readDb, mutateDb, newId, audit, type Review, type Db } from "./store.ts";
import { VISIBLE_CURRENCIES, visibleCountries, type CountryCode, type DeliveryMethodId } from "./domain/catalogSeed.ts";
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
  settings: Pick<Db["settings"], "supportHours" | "supportTimezone" | "deliveredRobuxClaim" | "community"> & { paymentsPaused: string | null; turnstileSiteKey: string | null; socialLogin: SocialProvider[] };
  faqs: Db["faqs"];
  robuxLimits: Partial<Record<CurrencyCode, { min: number; max: number; perRobux: Record<DeliveryMethodId, number>; per1000: Record<DeliveryMethodId, number> }>>;
  games: Array<{ slug: string; name: string; icon: string | null }>;
}

export async function getCatalog(): Promise<PublicCatalog> {
  const db = await readDb();
  const amounts = [...new Set(db.prices.map((p) => p.amount))].sort((a, b) => a - b);
  const robuxLimits: PublicCatalog["robuxLimits"] = {};
  for (const [cur, p] of Object.entries(db.settings.robuxPricing)) {
    if (p && VISIBLE_CURRENCIES.includes(cur as CurrencyCode)) robuxLimits[cur as CurrencyCode] = { min: p.min, max: p.max, perRobux: p.minorPerRobux, per1000: { group: basePer1000("group", p), gamepass: basePer1000("gamepass", p) } };
  }
  const usable = usableMethodIds();
  return {
    countries: visibleCountries(db.countries),
    deliveryMethods: db.deliveryMethods.filter((m) => m.enabled),
    paymentMethods: db.paymentMethods.filter((m) => m.enabled && usable.has(m.id)),
    // Paquetes de la portada calculados con la misma regla que cobra el pago (una sola fuente de precios).
    packages: Object.entries(db.settings.robuxPricing).flatMap(([cur, pr]) =>
      pr && VISIBLE_CURRENCIES.includes(cur as CurrencyCode)
        ? amounts.flatMap((amount) =>
            (["group", "gamepass"] as const).map((method) => {
              const ok = amount >= pr.min && amount <= pr.max && basePer1000(method, pr) > 0;
              return { amount, method, currency: cur as CurrencyCode, priceMinor: ok ? quoteRobux(amount, method, pr).totalMinor : null, available: ok };
            }),
          )
        : [],
    ),
    amounts,
    commerceEnabled: commerceEnabled(),
    settings: { supportHours: db.settings.supportHours, supportTimezone: db.settings.supportTimezone, deliveredRobuxClaim: db.settings.deliveredRobuxClaim, community: db.settings.community, paymentsPaused: db.settings.payments?.paused ? (db.settings.payments.pausedReason || "Los pagos están en pausa por mantenimiento. Vuelve a intentarlo en un rato.") : null, turnstileSiteKey: process.env.TURNSTILE_SITE_KEY || null, socialLogin: socialProviders() },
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

export const externalMethod = (x: Pick<ExternalSale, "what">): DeliveryMethodId => (x.what.endsWith("Grupo") ? "group" : "gamepass");
export const externalAt = (x: Pick<ExternalSale, "at" | "date">) => (bogotaDate(new Date(x.at)) === x.date ? x.at : `${x.date}T17:00:00.000Z`);

export function maskUser(name: string): string {
  if (name.length <= 2) return `${name[0] ?? "*"}*****`;
  return `${name.slice(0, 2)}*****`;
}

export async function getActivity(limit = 8): Promise<ActivityItem[]> {
  const db = await readDb();
  const out: ActivityItem[] = [];
  for (const o of db.orders) {
    // Con ventas reales, lo de la demostración no se muestra al público.
    if (o.demo && commerceEnabled()) continue;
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
  // Ventas por fuera registradas por el equipo: ya entregadas y cobradas en pesos colombianos.
  for (const x of db.externalSales ?? []) {
    if (x.public === false) continue;
    out.push({
      user: maskUser(x.roblox.username),
      amount: x.robux || 1,
      label: x.robux ? "Robux" : x.what,
      country: "CO",
      method: x.robux ? externalMethod(x) : "item",
      status: "COMPLETED",
      at: externalAt(x),
      demo: false,
      image: null,
      game: null,
    });
  }
  return out.sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, limit);
}

// ---------- Reseñas ----------

export type PublicReview = Omit<Review, "orderCode" | "status" | "userId" | "externalSaleId">;

export async function getApprovedReviews(): Promise<PublicReview[]> {
  const db = await readDb();
  return db.reviews.filter((r) => r.status === "approved" && !(r.demo && commerceEnabled())).map(({ orderCode: _c, status: _s, userId: _u, externalSaleId: _x, ...r }) => r);
}

export const reviewSchema = z.object({
  /** Con pedido entregado, la reseña queda como compra verificada. Sin pedido, es una reseña general. */
  orderCode: z.string().trim().toUpperCase().regex(/^DS-[A-Z0-9]{6}$/).nullable().optional(),
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().min(10, "Escribe al menos 10 caracteres").max(280, "Máximo 280 caracteres"),
});

const maskName = (name: string) => `${name.slice(0, 2)}***${name.slice(-1)}`;

/**
 * Reseñas: quedan pendientes de moderación. Con un pedido entregado del autor, "compra verificada"
 * (una por pedido). Sin pedido, una reseña general cada 30 días por cuenta, marcada sin compra verificada.
 */
export async function submitReview(userId: string, input: z.infer<typeof reviewSchema>): Promise<{ verified: boolean }> {
  return mutateDb((db) => {
    const user = db.users.find((u) => u.id === userId);
    if (input.orderCode) {
      const o = db.orders.find((x) => x.code === input.orderCode);
      if (!o || o.userId !== userId) throw new DomainError("order", "Pedido no encontrado.", 404);
      if (overallStatus(o.payment, o.lines.map((l) => l.fulfillment)) !== "delivered") throw new DomainError("order", "Solo un pedido entregado puede dejar reseña.", 409);
      if (o.reviewed) throw new DomainError("order", "Este pedido ya tiene una reseña.", 409);
      o.reviewed = true;
      db.reviews.unshift({
        id: newId(),
        name: maskName(o.lines[0]?.recipient.username ?? user?.username ?? "Cliente"),
        rating: input.rating,
        comment: input.comment,
        createdAt: new Date().toISOString(),
        status: "pending",
        verified: !o.demo,
        demo: o.demo,
        orderCode: o.code,
        country: o.country,
        gameSlug: o.lines.find((l) => l.gameSlug)?.gameSlug,
        userId,
      });
      audit(db, userId, "review.submit", o.code);
      return { verified: !o.demo };
    }
    const recent = db.reviews.find((r) => r.userId === userId && !r.orderCode && Date.parse(r.createdAt) > Date.now() - 30 * 86_400_000);
    if (recent) throw new DomainError("review", "Ya enviaste una reseña general este mes. Puedes reseñar cada pedido entregado.", 409);
    db.reviews.unshift({
      id: newId(),
      name: maskName(user?.username ?? (user ? contactEmail(user) : undefined)?.split("@")[0] ?? "Cliente"),
      rating: input.rating,
      comment: input.comment,
      createdAt: new Date().toISOString(),
      status: "pending",
      verified: false,
      demo: !commerceEnabled(),
      userId,
    });
    audit(db, userId, "review.submit", "general");
    return { verified: false };
  });
}

/** Pedidos entregados del usuario que aún no tienen reseña (para elegir en el formulario). */
export async function reviewableOrders(userId: string) {
  const db = await readDb();
  return db.orders
    .filter((o) => o.userId === userId && !o.reviewed && overallStatus(o.payment, o.lines.map((l) => l.fulfillment)) === "delivered")
    .map((o) => ({ code: o.code, label: o.lines.length === 1 ? o.lines[0]!.name : `${o.lines.length} productos`, image: o.lines.find((l) => l.image)?.image ?? null, at: o.updatedAt }));
}
