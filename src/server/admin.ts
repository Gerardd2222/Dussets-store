import "server-only";
import { contactEmail } from "./guests.ts";
import { gatewayStatus } from "./payments/registry.ts";
import { configProblems } from "./config.ts";
import { z } from "zod";
import { audit, mutateDb, readDb, type GiftingStatus, type Product } from "./store.ts";
import { visitReport } from "./visits.ts";
import { isCurrencyCode, type CurrencyCode } from "./domain/money.ts";
import { commerceEnabled, DomainError } from "./errors.ts";
import { openTransfers, publicOrder, sweepExpired } from "./checkout.ts";
import { itemPriceMinor } from "./domain/itemPricing.ts";
import { announceReview } from "./discord.ts";
import { costRobux } from "./catalog.ts";
import { financeData } from "./finance.ts";
import { crmData } from "./crm.ts";

export async function getAdminData() {
  await sweepExpired();
  const db = await readDb();
  const orders = db.orders.slice(0, 200).map((o) => ({ ...publicOrder(o, db), email: ((u) => (u ? contactEmail(u) : null))(db.users.find((u) => u.id === o.userId)), chargeback: o.chargeback ?? null }));
  const queue = db.fulfillments
    .filter((f) => f.status !== "delivered" && f.status !== "cancelled")
    .map((f) => {
      const o = db.orders.find((x) => x.id === f.orderId)!;
      const l = o.lines.find((x) => x.id === f.lineId)!;
      return { ...f, code: o.code, line: { name: l.name, kind: l.kind, recipient: l.recipient, robux: l.robux ?? null, quantity: l.quantity, photos: l.photos ?? [] }, payment: o.payment, chargeback: !!o.chargeback && o.chargeback.status !== "won" };
    })
    // Miembros primero; el resto en orden de llegada.
    .sort((a, b) => Number(!!b.priority) - Number(!!a.priority));
  return {
    orders,
    queue,
    prices: db.prices,
    countries: db.countries,
    deliveryMethods: db.deliveryMethods,
    paymentMethods: db.paymentMethods,
    reviews: db.reviews,
    externalSales: (db.externalSales ?? []).map((x) => ({ id: x.id, label: `@${x.roblox.username} · ${x.what} · ${x.date}` })),
    faqs: db.faqs,
    settings: db.settings,
    audit: db.audit.slice(0, 80),
    webhooks: db.webhooks.slice(0, 30),
    gateways: gatewayStatus(),
    configWarnings: configProblems(),
    finance: financeData(db),
    crm: crmData(db),
    visits: await visitReport(db),
    transfers: openTransfers(db),
    conversations: db.conversations.filter((c) => c.mode === "human").slice(0, 50),
    games: db.games.map((g) => ({ ...g, products: db.products.filter((p) => p.gameSlug === g.slug).length })),
    products: db.products.map((p) => ({
      key: p.key,
      gameSlug: p.gameSlug,
      name: p.name,
      image: p.images?.card ?? null,
      categoryLabel: p.categoryLabel,
      commercialCategory: p.commercialCategory,
      itemType: p.itemType,
      robloxKind: p.robloxKind,
      roblox: p.roblox,
      published: p.published,
      availability: p.availability,
      featured: p.featured,
      priceOverride: p.priceOverride,
      priceCOP: itemPriceMinor({ priceInRobux: costRobux(p), overrideMinor: p.priceOverride.COP ?? null }, "COP", db.settings.itemRates),
      giftRobux: p.gift?.robux ?? null,
      delivery: p.delivery,
      giftInName: p.reference.giftInName,
      source: p.reference.source,
      assetUse: p.reference.assetUse,
    })),
    stats: {
      orders: db.orders.length,
      awaiting: db.orders.filter((o) => o.payment === "pending").length,
      queue: queue.length,
      requiresAction: queue.filter((q) => q.status === "requires_action").length,
      pendingReviews: db.reviews.filter((r) => r.status === "pending").length,
      productsVerified: db.products.filter((p) => p.delivery.giftingStatus === "verified").length,
      productsTotal: db.products.length,
      waitingHuman: db.conversations.filter((c) => c.status === "waiting_human").length,
    },
  };
}

// ---------- Catálogo ----------

export const productUpdateSchema = z.object({
  key: z.string().min(3).max(200),
  published: z.boolean().optional(),
  availability: z.enum(["available", "unavailable"]).optional(),
  featured: z.boolean().optional(),
  itemType: z.enum(["gamepass", "consumable", "game_currency", "permanent_fruit", "bundle", "tradeable_item", "other", "unclassified"]).optional(),
  description: z.string().trim().max(1200).nullable().optional(),
  priceOverrideCOP: z.number().int().positive().max(100_000_000).nullable().optional(),
  robloxConfirmed: z.boolean().optional(),
  related: z.array(z.string().max(200)).max(12).optional(),
  delivery: z
    .object({
      kind: z.enum(["unset", "gift_in_game", "trade", "manual_in_game"]),
      requiresOnline: z.boolean(),
      recipientRequirements: z.string().trim().max(400).nullable(),
      giftingStatus: z.enum(["pending", "verified", "unavailable", "retired"]),
      source: z.string().trim().max(400).nullable(),
      evidenceNote: z.string().trim().max(500).optional(),
    })
    .optional(),
});

export async function updateProduct(input: z.infer<typeof productUpdateSchema>, actor: string) {
  return mutateDb((db) => {
    const p = db.products.find((x) => x.key === input.key);
    if (!p) throw new DomainError("not_found", "Producto no encontrado", 404);
    const changes: string[] = [];
    const set = <K extends keyof Product>(k: K, v: Product[K] | undefined) => {
      if (v === undefined || JSON.stringify(p[k]) === JSON.stringify(v)) return;
      changes.push(`${String(k)}: ${JSON.stringify(p[k])} -> ${JSON.stringify(v)}`);
      p[k] = v;
    };
    set("published", input.published);
    set("availability", input.availability);
    set("featured", input.featured);
    set("itemType", input.itemType);
    set("description", input.description);
    set("related", input.related);
    if (input.priceOverrideCOP !== undefined) {
      const next = { ...p.priceOverride };
      if (input.priceOverrideCOP === null) delete next.COP;
      else next.COP = input.priceOverrideCOP;
      set("priceOverride", next);
    }
    if (input.robloxConfirmed && p.roblox && p.roblox.status === "candidate") {
      p.roblox.status = "confirmed";
      changes.push("roblox: candidate -> confirmed");
    }
    if (input.delivery) {
      const d = input.delivery;
      // Un producto solo queda "verificado" con un método de entrega concreto y evidencia escrita.
      if (d.giftingStatus === "verified" && (d.kind === "unset" || !(d.evidenceNote || p.delivery.evidence.length))) {
        throw new DomainError("evidence", "Para marcar verificado, elige el método de entrega y describe la evidencia.", 422);
      }
      const prev = JSON.stringify(p.delivery);
      p.delivery.kind = d.kind;
      p.delivery.requiresOnline = d.requiresOnline;
      p.delivery.recipientRequirements = d.recipientRequirements;
      p.delivery.giftingStatus = d.giftingStatus as GiftingStatus;
      p.delivery.source = d.source;
      p.delivery.checkedAt = new Date().toISOString();
      if (d.evidenceNote) p.delivery.evidence.push({ at: new Date().toISOString(), by: actor, note: d.evidenceNote });
      if (prev !== JSON.stringify(p.delivery)) changes.push(`delivery -> ${d.giftingStatus}/${d.kind}`);
    }
    if (changes.length) audit(db, actor, "product.update", `${p.key}: ${changes.join("; ")}`);
    return { changes };
  });
}

export const gameUpdateSchema = z.object({ slug: z.string().min(2).max(80), status: z.enum(["draft", "published"]).optional(), robloxConfirmed: z.boolean().optional() });

export async function updateGame(input: z.infer<typeof gameUpdateSchema>, actor: string) {
  return mutateDb((db) => {
    const g = db.games.find((x) => x.slug === input.slug);
    if (!g) throw new DomainError("not_found", "Juego no encontrado", 404);
    if (input.status && input.status !== g.status) {
      if (input.status === "published" && !db.products.some((p) => p.gameSlug === g.slug && p.published)) {
        throw new DomainError("empty", "Un juego sin productos comprobados queda en borrador.", 409);
      }
      audit(db, actor, "game.status", `${g.slug}: ${g.status} -> ${input.status}`);
      g.status = input.status;
    }
    if (input.robloxConfirmed && g.roblox?.status === "candidate") {
      g.roblox.status = "confirmed";
      audit(db, actor, "game.roblox_confirm", `${g.slug} -> ${g.roblox.universeId}`);
    }
  });
}

export const ratesSchema = z.object({ currency: z.string().refine(isCurrencyCode), minorPerRobux: z.number().int().positive().max(100_000), roundToMinor: z.number().int().positive().max(100_000) });

export async function updateItemRate(input: z.infer<typeof ratesSchema>, actor: string) {
  return mutateDb((db) => {
    const cur = input.currency as CurrencyCode;
    audit(db, actor, "rates.update", `${cur}: ${JSON.stringify(db.settings.itemRates[cur] ?? null)} -> ${input.minorPerRobux}/${input.roundToMinor}`);
    db.settings.itemRates[cur] = { minorPerRobux: input.minorPerRobux, roundToMinor: input.roundToMinor };
  });
}

export const rewardsSchema = z.object({ cashbackBps: z.number().int().min(0).max(2_000), xpUnitMinor: z.number().int().positive(), xpPerUnit: z.number().int().min(0).max(1_000) });

export async function updateRewards(input: z.infer<typeof rewardsSchema>, actor: string) {
  return mutateDb((db) => {
    audit(db, actor, "rewards.update", `${JSON.stringify(db.settings.rewards)} -> ${JSON.stringify(input)}`);
    db.settings.rewards.cashbackBps = input.cashbackBps;
    db.settings.rewards.xpPerMajorUnits = { unitMinor: input.xpUnitMinor, xp: input.xpPerUnit };
  });
}

// ---------- Ajustes existentes ----------

export const priceSchema = z.object({
  amount: z.number().int().positive().max(1_000_000),
  method: z.enum(["group", "gamepass"]),
  currency: z.string().refine(isCurrencyCode),
  priceMinor: z.number().int().nonnegative().max(1_000_000_000_000),
  available: z.boolean(),
});

export async function upsertPrice(input: z.infer<typeof priceSchema>, actor: string) {
  return mutateDb((db) => {
    const currency = input.currency as CurrencyCode;
    const existing = db.prices.find((p) => p.amount === input.amount && p.method === input.method && p.currency === currency);
    if (existing) {
      audit(db, actor, "price.update", `${input.amount} ${input.method} ${input.currency}: ${existing.priceMinor} -> ${input.priceMinor}, disponible ${input.available}`);
      existing.priceMinor = input.priceMinor;
      existing.available = input.available;
    } else {
      db.prices.push({ ...input, currency });
      audit(db, actor, "price.create", `${input.amount} ${input.method} ${input.currency}: ${input.priceMinor}`);
    }
  });
}

export const reviewModerationSchema = z.object({ status: z.enum(["approved", "rejected"]) });

export async function moderateReview(id: string, status: "approved" | "rejected", actor: string) {
  const firstApproval = await mutateDb((db) => {
    const r = db.reviews.find((x) => x.id === id);
    if (!r) throw new DomainError("not_found", "Reseña no encontrada", 404);
    const was = r.status;
    r.status = status;
    audit(db, actor, "review.moderate", `${id} -> ${status}`);
    return status === "approved" && was !== "approved";
  });
  // Al canal de vouches solo la primera vez que se aprueba (sin esperar a Discord).
  if (firstApproval) void announceReview(id);
}

export const reviewPurchaseSchema = z.object({ saleId: z.string().max(60).nullable() });

/** «Compra verificada» para quien compró por fuera: solo uniendo la reseña a una venta registrada, y cada venta respalda una sola reseña. */
export async function linkReviewToSale(id: string, saleId: string | null, actor: string) {
  return mutateDb((db) => {
    const r = db.reviews.find((x) => x.id === id);
    if (!r) throw new DomainError("not_found", "Reseña no encontrada", 404);
    if ((r.demo && commerceEnabled()) || r.orderCode) throw new DomainError("review", "Esta reseña ya depende de su pedido en la página.", 409);
    if (saleId) {
      if (!db.externalSales?.some((x) => x.id === saleId)) throw new DomainError("not_found", "Esa venta ya no existe.", 404);
      if (db.reviews.some((x) => x !== r && x.externalSaleId === saleId)) throw new DomainError("review", "Esa venta ya respalda otra reseña.", 409);
      r.externalSaleId = saleId;
    } else delete r.externalSaleId;
    r.verified = !!saleId;
    audit(db, actor, "review.purchase", `${id} -> ${saleId ?? "sin compra"}`);
  });
}

export const settingsSchema = z.object({
  supportHours: z.string().trim().min(5).max(120),
  deliveredRobuxClaim: z.string().trim().max(20).nullable(),
  paymentMethods: z.record(z.string(), z.boolean()).optional(),
  deliveryMethods: z.record(z.string(), z.boolean()).optional(),
});

export async function updateSettings(input: z.infer<typeof settingsSchema>, actor: string) {
  return mutateDb((db) => {
    db.settings.supportHours = input.supportHours;
    db.settings.deliveredRobuxClaim = input.deliveredRobuxClaim || null;
    for (const p of db.paymentMethods) if (input.paymentMethods && p.id in input.paymentMethods) p.enabled = !!input.paymentMethods[p.id];
    for (const m of db.deliveryMethods) if (input.deliveryMethods && m.id in input.deliveryMethods) m.enabled = !!input.deliveryMethods[m.id];
    audit(db, actor, "settings.update", JSON.stringify(input));
  });
}

export const paymentSafetySchema = z.object({
  paused: z.boolean(),
  pausedReason: z.string().trim().max(160).nullable(),
  reviewAboveRobux: z.number().int().min(1_000).max(1_000_000),
  maxUnpaidPerDay: z.number().int().min(1).max(50),
  riskyNewMaxRobux: z.number().int().min(200).max(100_000).optional(),
  dlocalFxBps: z.number().int().min(0).max(1_500).optional(),
});

/** Pausa de emergencia y reglas antifraude de los pagos. */
export async function updatePaymentSafety(input: z.infer<typeof paymentSafetySchema>, actor: string) {
  return mutateDb((db) => {
    const was = db.settings.payments?.paused;
    // Lo que no venga en la petición conserva su valor.
    db.settings.payments = { ...db.settings.payments, ...input, pausedReason: input.pausedReason || null };
    audit(db, actor, input.paused !== was ? (input.paused ? "payments.paused" : "payments.resumed") : "payments.rules", JSON.stringify(input));
  });
}

export const transferAccountsSchema = z.object({
  accounts: z
    .array(
      z.object({
        bank: z.string().trim().min(2).max(30),
        kind: z.string().trim().min(2).max(30),
        number: z.string().trim().min(4).max(40),
        holder: z.string().trim().min(3).max(60),
      }),
    )
    .max(4),
  payHours: z.number().int().min(1).max(48),
});

/** Cuentas que ve el cliente al pagar por transferencia directa. */
export async function updateTransferAccounts(input: z.infer<typeof transferAccountsSchema>, actor: string) {
  return mutateDb((db) => {
    db.settings.manualTransfer = { accounts: input.accounts, payHours: input.payHours };
    audit(db, actor, "transfer.accounts", `${input.accounts.length} cuentas, ${input.payHours} h`);
  });
}

export const faqSchema = z.object({
  faqs: z.array(z.object({ id: z.string().min(1).max(40), q: z.string().trim().min(5).max(160), a: z.string().trim().min(10).max(800) })).max(20),
});

export async function updateFaqs(input: z.infer<typeof faqSchema>, actor: string) {
  return mutateDb((db) => {
    db.faqs = input.faqs;
    audit(db, actor, "faq.update", `${input.faqs.length} preguntas`);
  });
}
