import "server-only";
import { readDb, type Db } from "./store.ts";
import { basePer1000, PASS_POLICY_2026, quoteRobux, tiersOf, type QuoteOptions, type RobuxMethod } from "./domain/robux.ts";
import { isMember } from "./domain/perks.ts";
import type { CurrencyCode } from "./domain/money.ts";
import { balances, levelFor } from "./domain/ledger.ts";
import { overallStatus } from "./domain/lifecycle.ts";
import { externalAt, externalMethod, maskUser } from "./services.ts";
import { commerceEnabled } from "./errors.ts";

/** Paquetes que se muestran en la página de Robux (además de la cantidad personalizada). */
export const ROBUX_PACKS = [200, 400, 500, 1_000, 2_000, 4_000, 10_000];

const avatarPath = (userId: number) => `/api/roblox/avatar/${userId}`;

/** Opciones de precio de una persona: los miembros Plus tienen el precio por volumen desde menos Robux. */
export function quoteOptionsFor(db: Db, userId: string | null | undefined): QuoteOptions {
  const u = userId ? db.users.find((x) => x.id === userId) : undefined;
  return isMember(u?.membership) && db.settings.membership.enabled ? { tierFromOverride: db.settings.membership.wholesaleFromRobux } : {};
}

/** Ventas por fuera de una persona: solo las que el equipo unió a su reseña. Por la cuenta de Roblox no basta: pudo comprarla otra persona. */
export function outsideSalesOf(db: Db, userId: string) {
  const ids = new Set(db.reviews.filter((r) => r.userId === userId && r.externalSaleId).map((r) => r.externalSaleId));
  return (db.externalSales ?? []).filter((x) => ids.has(x.id));
}

/** Pedidos completados de una persona: pagados y entregados por completo, sin reembolso ni cancelación, más sus compras por fuera y los pedidos anteriores anotados a mano. Suben el nivel. */
export function completedOrdersOf(db: Db, userId: string): number {
  return (db.users.find((u) => u.id === userId)?.priorOrders ?? 0) + outsideSalesOf(db, userId).length + db.orders.filter((o) => o.userId === userId && !o.cancelledAt && o.payment === "paid" && overallStatus(o.payment, o.lines.map((l) => l.fulfillment)) === "delivered").length;
}

/**
 * Datos de la página de Robux, calculados en el servidor:
 *  - precio de cada paquete por método (con el descuento por volumen que haya configurado);
 *  - "Popular" solo si los pedidos muestran el paquete más pedido; "Mejor valor" solo si un paquete tiene descuento;
 *  - pedidos entregados y reseñas reales (sin cifras inventadas);
 *  - cashback de la persona según su nivel.
 */
export async function robuxStorefront(currency: CurrencyCode, userId: string | null) {
  const db = await readDb();
  const pricing = db.settings.robuxPricing[currency];
  const opts = quoteOptionsFor(db, userId);
  const methods: RobuxMethod[] = ["group", "gamepass"];
  const packs = pricing
    ? Object.fromEntries(
        methods.map((m) => [
          m,
          ROBUX_PACKS.filter((n) => n >= pricing.min && n <= pricing.max).map((n) => {
            const q = quoteRobux(n, m, pricing, PASS_POLICY_2026, opts);
            return { net: n, totalMinor: q.totalMinor, discountMinor: q.discountMinor, gross: q.gross };
          }),
        ]),
      ) as Record<RobuxMethod, Array<{ net: number; totalMinor: number; discountMinor: number; gross: number | null }>>
    : null;

  // Pedidos de Robux entregados (los de demostración cuentan solo mientras la tienda está en demo).
  const delivered = db.orders.filter((o) => !(o.demo && commerceEnabled()) && overallStatus(o.payment, o.lines.map((l) => l.fulfillment)) === "delivered");
  const robuxLines = delivered.flatMap((o) => o.lines.filter((l) => l.kind === "robux" && l.robux).map((l) => ({ o, l })));
  const counts = new Map<number, number>();
  for (const { l } of robuxLines) counts.set(l.robux!.net, (counts.get(l.robux!.net) ?? 0) + 1);
  const popular = [...counts.entries()].filter(([n]) => ROBUX_PACKS.includes(n)).sort((a, b) => b[1] - a[1])[0];
  // Igual que la portada: pedidos entregados y ventas por fuera marcadas para mostrarse.
  const outside = (db.externalSales ?? []).filter((x) => x.public !== false && x.robux > 0);
  const recent = robuxLines
    .map(({ o, l }) => ({ name: maskUser(l.recipient.username), avatar: avatarPath(l.recipient.userId), net: l.robux!.net, method: l.robux!.method, at: o.updatedAt, demo: o.demo }))
    .concat(outside.map((x) => ({ name: maskUser(x.roblox.username), avatar: avatarPath(x.roblox.userId), net: x.robux, method: externalMethod(x), at: externalAt(x), demo: false })))
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .slice(0, 6);

  const reviews = db.reviews.filter((r) => r.status === "approved" && !(r.demo && commerceEnabled()));
  const avg = reviews.length ? reviews.reduce((s, r) => s + r.rating, 0) / reviews.length : null;

  let cashbackBps = db.settings.rewards.cashbackBps;
  if (userId && cashbackBps > 0) {
    cashbackBps += levelFor(completedOrdersOf(db, userId), db.settings.rewards).current.cashbackBonusBps;
  }

  return {
    packs,
    limits: pricing ? { min: pricing.min, max: pricing.max } : null,
    perThousand: pricing ? { group: basePer1000("group", pricing), gamepass: basePer1000("gamepass", pricing) } : null,
    // Tramos de precio por método, ya con el inicio anticipado de los miembros Plus.
    tiers: pricing
      ? (Object.fromEntries(
          methods.map((m) => [m, tiersOf(m, pricing, opts).map((t) => ({ fromRobux: t.fromRobux, perThousand: t.per1000 }))]),
        ) as Record<RobuxMethod, Array<{ fromRobux: number; perThousand: number }>>)
      : null,
    member: !!opts.tierFromOverride,
    popular: popular && popular[1] >= 3 ? popular[0] : null,
    deliveredCount: robuxLines.length + outside.length,
    recent,
    reviews: { count: reviews.length, avg: avg ? Math.round(avg * 10) / 10 : null, demo: reviews.some((r) => r.demo) },
    cashbackBps,
  };
}

/** Cuentas de Roblox que la persona ya usó (pedidos y verificaciones), las más recientes primero. */
export async function savedRecipients(userId: string) {
  const db = await readDb();
  const seen = new Map<number, { userId: number; username: string; displayName: string; avatarUrl: string; lastUsed: string }>();
  const add = (u: { userId: number; username: string; displayName: string }, at: string) => {
    const prev = seen.get(u.userId);
    if (!prev || Date.parse(at) > Date.parse(prev.lastUsed)) seen.set(u.userId, { ...u, avatarUrl: avatarPath(u.userId), lastUsed: at });
  };
  for (const o of db.orders) if (o.userId === userId) for (const l of o.lines) add(l.recipient, o.createdAt);
  return [...seen.values()].sort((a, b) => Date.parse(b.lastUsed) - Date.parse(a.lastUsed)).slice(0, 5);
}
