import { completedOrdersOf, quoteOptionsFor } from "./robuxStore.ts";
import { notifyOrder } from "./notify.ts";
import { announcePurchase } from "./discord.ts";
import { alertAdmins } from "./alerts.ts";
import { basePer1000 } from "./domain/robux.ts";
import "server-only";
import { z } from "zod";
import {
  audit,
  onCommit,
  mutateDb,
  newId,
  newOrderCode,
  readDb,
  type Db,
  type FeeOption,
  type Fulfillment,
  type Order,
  type OrderEvent,
  type PaymentAttempt,
  type Quote,
  type QuoteLine,
  type RobloxRecipient,
} from "./store.ts";
import { DomainError, commerceEnabled } from "./errors.ts";
import { toPublicProduct } from "./catalog.ts";
import { assertVerificationUsable, lookupRecipient, recheckPass } from "./robux.ts";
import { assertGroupReady } from "./groups.ts";
import { listAllMethods, providerById, providerForMethod, canCharge } from "./payments/registry.ts";
import { GatewayError } from "./payments/gateways/common.ts";
import type { ProviderEvent } from "./payments/provider.ts";
import { isCurrencyCode, type CurrencyCode } from "./domain/money.ts";
import { PASS_POLICY_2026, quoteRobux } from "./domain/robux.ts";
import { PROBLEM_TEXT } from "./domain/passRules.ts";
import { availableIn, cashbackFor, xpFor, balances } from "./domain/ledger.ts";
import { referralNow, bpsOf, checkPromo, extendUntil, isMember, membershipPrice, membershipPricesIn, normalizePromo, purchaseDiscount } from "./domain/perks.ts";
import {
  canAttempt,
  canFulfill,
  canPay,
  isStaleAttemptEvent,
  overallStatus,
  type AttemptStatus,
  type FulfillmentStatus,
} from "./domain/lifecycle.ts";
import { countryOfTimeZone } from "./domain/geo.ts";
import { PAYMENT_METHOD_IDS, type CountryCode, type PaymentMethodId } from "./domain/catalogSeed.ts";

import { contactEmail } from "./guests.ts";
import { assertNotBlocked, chargebackRecipients } from "./chargebacks.ts";
import { LEGAL_UPDATED } from "./legal.ts";
import { DEFAULT_RISKY_NEW_MAX } from "./store.ts";
import { isFullName, isRiskyMethod, newCustomerBlock, SIGNATURE_STATEMENTS, SIGNATURE_VERSION } from "./domain/paymentRisk.ts";

const now = () => new Date().toISOString();

function event(o: Order, e: Omit<OrderEvent, "at">) {
  o.history.push({ at: now(), ...e });
  o.updatedAt = now();
}

// ---------- Cotización ----------

const lineSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("item"), productKey: z.string().min(3).max(200), quantity: z.number().int().min(1).max(99) }),
  z.object({
    kind: z.literal("robux"),
    net: z.number().int().positive(),
    method: z.enum(["group", "gamepass"]),
    recipientUsername: z.string().trim().min(3).max(20),
    passId: z.number().int().positive().nullable().optional(),
    verificationId: z.string().max(80).nullable().optional(),
  }),
  z.object({ kind: z.literal("membership"), plan: z.enum(["monthly", "annual"]) }),
]);

export const quoteSchema = z.object({
  currency: z.string().refine(isCurrencyCode, "Moneda no válida"),
  country: z.enum(["CO", "MX", "PE", "AR", "CL", "BR", "GL"]),
  /** Destinatario de Roblox para los ítems de juego (los Robux llevan el suyo en cada línea). */
  itemRecipient: z.string().trim().min(3).max(20).nullable().optional(),
  lines: z.array(lineSchema).min(1).max(30),
  /** Código promocional que escribió el cliente (opcional). */
  promoCode: z.string().trim().max(30).nullable().optional(),
});

export type QuoteInput = z.infer<typeof quoteSchema>;

/**
 * Por qué este cliente no puede usar un medio que permite contracargos, o null si puede:
 * los clientes nuevos tienen un máximo diario y una cuenta de Roblox con un contracargo previo no se acepta.
 */
function riskBlock(db: Db, userId: string, p: { method: PaymentMethodId; country: CountryCode; currency: CurrencyCode; amountMinor: number; recipients: number[] }): string | null {
  if (!isRiskyMethod(p.method, p.country)) return null;
  const flagged = chargebackRecipients(db);
  if (p.recipients.some((id) => flagged.has(id))) return "No disponible para este pedido. Usa otro medio de pago.";
  // Un invitado no reinicia el límite con otra compra: cuentan también las de su mismo correo y las que reciben las mismas cuentas de Roblox.
  const me = db.users.find((u) => u.id === userId);
  const mail = me?.guest?.email;
  const same = new Set(mail ? db.users.filter((u) => contactEmail(u) === mail).map((u) => u.id) : []);
  const mine = db.orders.filter((o) => o.userId === userId);
  const near = db.orders.filter((o) => o.userId === userId || same.has(o.userId) || (!!mail && o.lines.some((l) => l.kind !== "membership" && p.recipients.includes(l.recipient.userId))));
  const recent = near.filter((o) => isRiskyMethod(o.accepted.paymentMethod, o.country) && !o.cancelledAt && (o.payment === "paid" || o.payment === "pending") && Date.now() - Date.parse(o.createdAt) < 86_400_000);
  return newCustomerBlock({
    completed: mine.filter((o) => o.payment === "paid" && !o.chargeback && overallStatus(o.payment, o.lines.map((l) => l.fulfillment)) === "delivered").length,
    used: recent.reduce((s, o) => s + robuxValue(db, o), 0),
    value: robuxValueOf(db, p.currency, p.amountMinor),
    max: db.settings.payments?.riskyNewMaxRobux ?? DEFAULT_RISKY_NEW_MAX,
  });
}

async function feeOptions(db: Db, userId: string, country: CountryCode, currency: CurrencyCode, base: number, recipients: number[]): Promise<FeeOption[]> {
  const methods = await listAllMethods({ country, currency, amountMinor: base });
  const out: FeeOption[] = [];
  for (const m of methods) {
    if (!m.available) {
      out.push({ method: m.method, name: m.name, available: false, reason: m.reason, feeMinor: 0, totalMinor: base });
      continue;
    }
    const blocked = riskBlock(db, userId, { method: m.method, country, currency, amountMinor: base, recipients });
    if (blocked) {
      out.push({ method: m.method, name: m.name, available: false, reason: blocked, feeMinor: 0, totalMinor: base });
      continue;
    }
    const { feeMinor } = await providerForMethod(m.method).quoteFees(m.method, base, currency);
    out.push({ method: m.method, name: m.name, available: true, feeMinor, totalMinor: base + feeMinor, needsSignature: isRiskyMethod(m.method, country) });
  }
  // Los medios sin contracargos van primero: el primero disponible queda elegido por defecto.
  const rank = (f: FeeOption) => (f.available ? (f.needsSignature ? 1 : 0) : 2);
  return out.sort((a, b) => rank(a) - rank(b));
}

/** Calcula todo en el servidor. El navegador solo manda qué quiere; nunca precios ni totales. */
export async function createQuote(userId: string, input: QuoteInput): Promise<Quote> {
  const currency = input.currency as CurrencyCode;
  const db = await readDb();
  assertNotBlocked(db, userId);
  const lines: QuoteLine[] = [];
  const hasItems = input.lines.some((l) => l.kind === "item");
  let itemRecipient: RobloxRecipient | null = null;
  if (hasItems) {
    if (!input.itemRecipient) throw new DomainError("itemRecipient", "Escribe el usuario de Roblox que recibirá los ítems.", 422);
    const r = await lookupRecipient(input.itemRecipient);
    itemRecipient = { userId: r.userId, username: r.username, displayName: r.displayName, avatarUrl: r.avatarUrl };
  }
  const buyer = db.users.find((u) => u.id === userId);
  if (input.lines.some((l) => l.kind === "membership") && input.lines.length > 1) {
    throw new DomainError("membership", "La membresía se compra sola, sin otros productos en el mismo pedido.", 422);
  }
  for (const l of input.lines) {
    if (l.kind === "membership") {
      const r = db.settings.membership;
      if (!r.enabled) throw new DomainError("membership", "La membresía no está disponible ahora.", 409);
      if (buyer?.guest) throw new DomainError("guest", "Dussets Plus necesita una cuenta. Créala con tu correo: tu carrito se conserva.", 409);
      const prices = membershipPricesIn(r, currency);
      if (!prices) throw new DomainError("currency", `La membresía aún no tiene precio en ${currency}. Elige otra moneda.`, 409);
      const price = membershipPrice(l.plan, !!buyer?.everMember, prices);
      lines.push({
        id: newId("ql_"),
        kind: "membership",
        name: `${r.name} · ${l.plan === "annual" ? "12 meses" : buyer?.everMember ? "1 mes" : "primer mes"}`,
        image: "/img/plus-badge.svg",
        quantity: 1,
        unitPriceMinor: price,
        totalMinor: price,
        recipient: { userId: 0, username: buyer?.username ?? (buyer ? contactEmail(buyer) : undefined)?.split("@")[0] ?? "tu-cuenta", displayName: "Tu cuenta de Dussets", avatarUrl: null },
        membership: { plan: l.plan },
      });
      continue;
    }
    if (l.kind === "item") {
      const p = db.products.find((x) => x.key === l.productKey && x.published);
      if (!p) throw new DomainError("product", "Un producto del carrito ya no está disponible.", 409, { productKey: l.productKey });
      const pub = toPublicProduct(p, currency, db, new Map());
      if (pub.state !== "available" || pub.priceMinor == null) {
        throw new DomainError("product", `${p.name} no tiene precio o no está disponible en ${currency}.`, 409, { productKey: l.productKey });
      }
      // Fuera de la demo solo se vende con un método de entrega confirmado.
      if (commerceEnabled() && !pub.deliveryVerified) throw new DomainError("product", `${p.name} todavía no tiene entrega verificada.`, 409);
      if (l.quantity > p.maxQuantity) throw new DomainError("quantity", `${p.name}: máximo ${p.maxQuantity} por pedido.`, 422);
      lines.push({
        id: newId("ql_"),
        kind: "item",
        productKey: p.key,
        gameSlug: p.gameSlug,
        name: p.name,
        image: pub.image,
        quantity: l.quantity,
        unitPriceMinor: pub.priceMinor,
        totalMinor: pub.priceMinor * l.quantity,
        recipient: itemRecipient!,
      });
    } else {
      const pricing = db.settings.robuxPricing[currency];
      if (!pricing) throw new DomainError("currency", `Aún no hay precio de Robux en ${currency}.`, 409);
      let q;
      try {
        q = quoteRobux(l.net, l.method, pricing, PASS_POLICY_2026, quoteOptionsFor(db, userId));
      } catch (e) {
        throw new DomainError("amount", (e as Error).message, 422);
      }
      const r = await lookupRecipient(l.recipientUsername);
      let passId: number | null = null;
      let verificationId: string | null = null;
      if (l.method === "gamepass") {
        const v = assertVerificationUsable(
          db.verifications.find((x) => x.id === l.verificationId),
          { userId, recipientUserId: r.userId, passId: l.passId ?? -1, net: l.net, method: l.method },
        );
        passId = v.passId;
        verificationId = v.id;
      } else {
        // Por Grupo: sin los 14 días dentro, Roblox no deja entregar. Se corta antes de cobrar.
        await assertGroupReady(r.userId, r.username);
      }
      lines.push({
        id: newId("ql_"),
        kind: "robux",
        name: `${l.net.toLocaleString("es-CO")} Robux por ${l.method === "group" ? "Grupo" : "Gamepass"}`,
        image: null,
        quantity: 1,
        unitPriceMinor: q.totalMinor,
        totalMinor: q.totalMinor,
        recipient: { userId: r.userId, username: r.username, displayName: r.displayName, avatarUrl: r.avatarUrl },
        robux: { net: q.net, method: l.method, gross: q.gross, policyId: q.policyId, passId, verificationId },
      });
    }
  }
  const subtotal = lines.reduce((s, l) => s + l.totalMinor, 0);
  // Descuentos: primera compra por referido o cupón de bienvenida de la membresía (el mayor, no se suman).
  const goods = lines.filter((l) => l.kind !== "membership").reduce((s, l) => s + l.totalMinor, 0);
  const hasPaidBefore = db.orders.some((o) => o.userId === userId && (o.payment === "paid" || o.payment === "refund_pending" || o.payment === "refunded"));
  let promo: { code: string; bps: number } | null = null;
  if (input.promoCode && normalizePromo(input.promoCode)) {
    if (buyer?.guest) throw new DomainError("promoCode", "Los códigos son uno por cliente: entra con tu cuenta para usarlo. Tu carrito se conserva.", 422);
    const r = checkPromo(db.settings.promos ?? [], input.promoCode, buyer?.promosUsed ?? []);
    if (!r.ok) throw new DomainError("promoCode", r.message, 422);
    if (goods <= 0) throw new DomainError("promoCode", "El código aplica a Robux e ítems, no a la membresía.", 422);
    promo = { code: r.promo.code, bps: r.promo.bps };
  }
  const { discountMinor: discount, reason: discountReason } = purchaseDiscount(
    goods,
    { referralFirstPurchase: !!buyer?.referredBy && !hasPaidBefore, memberWelcome: isMember(buyer?.membership) && !buyer?.membership?.welcomeUsed, promoBps: promo?.bps },
    referralNow(db.settings.referral),
    db.settings.membership,
  );
  const quote: Quote = {
    id: newId("q_"),
    userId,
    createdAt: now(),
    expiresAt: new Date(Date.now() + db.settings.quoteTtlMinutes * 60_000).toISOString(),
    currency,
    country: input.country,
    lines,
    subtotalMinor: subtotal,
    discountMinor: discount,
    discountReason,
    promoCode: discountReason === "promo" ? promo!.code : null,
    balanceAvailableMinor: availableIn(db.ledger, userId, currency),
    methods: await feeOptions(db, userId, input.country, currency, subtotal - discount, lines.filter((l) => l.kind !== "membership").map((l) => l.recipient.userId)),
  };
  await mutateDb((d) => {
    d.quotes.unshift(quote);
    d.quotes = d.quotes.filter((x) => Date.parse(x.expiresAt) > Date.now() - 86_400_000).slice(0, 5000);
  });
  return quote;
}

// ---------- Pedido ----------

export const placeOrderSchema = z.object({
  quoteId: z.string().min(3).max(80),
  paymentMethod: z.enum(PAYMENT_METHOD_IDS),
  useBalance: z.boolean(),
  acceptTerms: z.literal(true, { message: "Acepta las condiciones para continuar" }),
  idempotencyKey: z.string().uuid(),
  /** Zona horaria del navegador: solo para saber de qué país llegan los pedidos. */
  tz: z.string().max(64).optional(),
  /** Titular y aceptación: obligatorio con los medios que permiten contracargos. */
  signature: z
    .object({
      name: z.string().trim().min(5, "Escribe tu nombre y apellido.").max(80).refine(isFullName, "Escribe tu nombre y apellido."),
      accept: z.literal(true, { message: "Marca la casilla para continuar." }),
    })
    .nullable()
    .optional(),
});

/** Vuelve a leer en Roblox cada pase de las líneas Gamepass. Si algo cambió, no se cobra. */
async function recheckRobuxLines(lines: QuoteLine[]): Promise<void> {
  for (const l of lines) {
    // Pudo salir del grupo desde la cotización.
    if (l.kind === "robux" && l.robux?.method === "group") await assertGroupReady(l.recipient.userId, l.recipient.username);
    if (l.kind !== "robux" || l.robux?.method !== "gamepass" || !l.robux.passId) continue;
    const r = await recheckPass(l.recipient.userId, l.robux.passId, l.robux.net);
    if (!r.ok) {
      throw new DomainError("pass_changed", `El pase cambió desde la verificación: ${r.problems.map((p) => PROBLEM_TEXT[p]).join(" ")} Vuelve a verificarlo.`, 409, { lineId: l.id });
    }
  }
}

export async function placeOrder(userId: string, input: z.infer<typeof placeOrderSchema>, origin: string, client: Order["client"] = null): Promise<{ code: string; redirectUrl: string }> {
  // Idempotencia: la misma clave devuelve el mismo pedido sin cobrar otra vez.
  const db0 = await readDb();
  const existing = db0.orders.find((o) => o.idempotencyKey === input.idempotencyKey);
  if (existing) {
    if (existing.userId !== userId) throw new DomainError("forbidden", "No autorizado.", 403);
    return resumePayment(userId, existing.code, origin);
  }
  assertPaymentsOpen(db0);
  assertNotBlocked(db0, userId);
  const unpaid = db0.orders.filter((o) => o.userId === userId && o.payment === "pending" && !o.cancelledAt && Date.now() - Date.parse(o.createdAt) < 86_400_000).length;
  if (unpaid >= (db0.settings.payments?.maxUnpaidPerDay ?? 5)) {
    throw new DomainError("too_many_unpaid", "Tienes varios pedidos sin pagar. Paga o cancela alguno en Mis pedidos antes de hacer otro.", 429);
  }
  const quote = db0.quotes.find((q) => q.id === input.quoteId);
  if (!quote || quote.userId !== userId) throw new DomainError("quote", "La cotización no existe.", 404);
  if (Date.parse(quote.expiresAt) < Date.now()) throw new DomainError("quote_expired", "La cotización venció. Revisamos los precios de nuevo.", 409);
  const fee = quote.methods.find((m) => m.method === input.paymentMethod);
  if (!fee || !fee.available) throw new DomainError("paymentMethod", fee?.reason ?? "Ese método no está disponible.", 409);
  const risky = isRiskyMethod(fee.method, quote.country);
  // Con saldo suficiente para todo no hay cobro ni contracargo posible, pero la aceptación se pide igual: el total final se sabe al crear el pedido.
  if (risky && !input.signature) throw new DomainError("signature", "Escribe el nombre del titular y marca la casilla para pagar con este medio.", 422);
  // El código se revisa otra vez al pedir: pudo vencer o usarse en otra compra desde la cotización.
  if (quote.promoCode) {
    const r = checkPromo(db0.settings.promos ?? [], quote.promoCode, db0.users.find((u) => u.id === userId)?.promosUsed ?? []);
    if (!r.ok) throw new DomainError("promoCode", r.message, 409);
  }

  await recheckRobuxLines(quote.lines);

  const result = await mutateDb((db) => {
    if (db.orders.some((o) => o.idempotencyKey === input.idempotencyKey)) return { retry: true as const };
    assertNotBlocked(db, userId);
    // El límite se revisa otra vez aquí: varias cotizaciones abiertas no pueden saltárselo.
    const blocked = riskBlock(db, userId, { method: fee.method, country: quote.country, currency: quote.currency, amountMinor: quote.subtotalMinor - quote.discountMinor, recipients: quote.lines.filter((l) => l.kind !== "membership").map((l) => l.recipient.userId) });
    if (blocked) throw new DomainError("paymentMethod", blocked, 409);
    // Las verificaciones se consumen aquí, dentro de la misma escritura: dos pedidos no pueden usar la misma.
    for (const l of quote.lines) {
      if (l.robux?.verificationId) {
        assertVerificationUsable(db.verifications.find((v) => v.id === l.robux!.verificationId), {
          userId,
          recipientUserId: l.recipient.userId,
          passId: l.robux.passId!,
          net: l.robux.net,
          method: l.robux.method,
        });
      }
    }
    const base = quote.subtotalMinor - quote.discountMinor;
    const available = availableIn(db.ledger, userId, quote.currency);
    const balanceApplied = input.useBalance ? Math.max(0, Math.min(available, base + fee.feeMinor)) : 0;
    const total = base + fee.feeMinor - balanceApplied;
    let code = newOrderCode();
    while (db.orders.some((o) => o.code === code)) code = newOrderCode();
    const t = now();
    const order: Order = {
      id: newId("o_"),
      code,
      userId,
      createdAt: t,
      updatedAt: t,
      demo: !commerceEnabled(),
      country: quote.country,
      currency: quote.currency,
      quoteId: quote.id,
      accepted: {
        at: t,
        lines: structuredClone(quote.lines),
        subtotalMinor: quote.subtotalMinor,
        discountMinor: quote.discountMinor,
        discountReason: quote.discountReason ?? null,
        promoCode: quote.promoCode ?? null,
        feeMinor: fee.feeMinor,
        balanceAppliedMinor: balanceApplied,
        totalMinor: total,
        paymentMethod: fee.method,
        paymentMethodName: fee.name,
        termsVersion: LEGAL_UPDATED,
      },
      signature: risky && input.signature ? { at: t, name: input.signature.name, version: SIGNATURE_VERSION, statements: [...SIGNATURE_STATEMENTS] } : null,
      client: client ? { ip: client.ip, userAgent: client.userAgent.slice(0, 300), ...(input.tz ? { country: countryOfTimeZone(input.tz) } : {}) } : null,
      lines: quote.lines.map((l) => ({ ...structuredClone(l), fulfillment: "waiting_payment" as FulfillmentStatus })),
      payment: "pending",
      paymentExpiresAt: new Date(Date.now() + db.settings.paymentTtlMinutes * 60_000).toISOString(),
      idempotencyKey: input.idempotencyKey,
      history: [{ at: t, area: "order", status: "created", actor: "customer" }],
      reviewed: false,
    };
    for (const l of quote.lines) {
      const v = l.robux?.verificationId ? db.verifications.find((x) => x.id === l.robux!.verificationId) : null;
      if (v) v.consumedByOrderId = order.id;
    }
    if (balanceApplied > 0) {
      db.ledger.push({ id: newId("le_"), userId, unit: quote.currency, kind: "balance_spend", amount: -balanceApplied, status: "pending", orderId: order.id, uniqueKey: `spend:${order.id}`, createdAt: t, note: `Saldo aplicado a ${code}` });
    }
    db.orders.unshift(order);
    audit(db, userId, "order.create", `${code} ${quote.currency} ${total}`);
    if (total === 0) {
      markPaid(db, order, "system", "Pagado por completo con saldo");
      return { retry: false as const, order, paidWithBalance: true };
    }
    return { retry: false as const, order, paidWithBalance: false };
  });
  if (result.retry) return placeOrder(userId, input, origin, client);
  // Sin cuenta: el enlace para seguir el pedido llega por correo (sin esperar al envío).
  if (db0.users.find((u) => u.id === userId)?.guest) void notifyOrder(result.order.code, "created");
  if (result.paidWithBalance) return { code: result.order.code, redirectUrl: `/cuenta/pedidos/${result.order.code}` };
  return startAttempt(result.order.id, origin);
}

/** Pausa de emergencia (panel → Ajustes): no se aceptan pedidos ni pagos nuevos. */
function assertPaymentsOpen(db: Db) {
  if (db.settings.payments?.paused) {
    throw new DomainError("payments_paused", db.settings.payments.pausedReason || "Los pagos están en pausa por mantenimiento. Vuelve a intentarlo en un rato.", 503);
  }
}

async function startAttempt(orderId: string, origin: string) {
  const db = await readDb();
  const order = db.orders.find((o) => o.id === orderId)!;
  const provider = providerForMethod(order.accepted.paymentMethod);
  if (!canCharge(provider)) throw new DomainError("paymentMethod", "Ese método de pago no está disponible ahora. Elige otro.", 409);
  const attemptId = newId("pa_");
  // Transferencia directa: el cliente necesita más tiempo (abrir su app, transferir y avisar).
  const manual = provider.id === "manual";
  // Efectivo: hay que ir a pagar a un punto (Efecty, OXXO…).
  const cash = order.accepted.paymentMethod === "dlocalgo_cash";
  const long = manual || cash;
  const ttlMs = manual ? (db.settings.manualTransfer?.payHours ?? 6) * 3_600_000 : cash ? 48 * 3_600_000 : db.settings.paymentTtlMinutes * 60_000;
  if (long) {
    await mutateDb((d) => {
      const o = d.orders.find((x) => x.id === orderId)!;
      o.paymentExpiresAt = new Date(Date.now() + ttlMs).toISOString();
    });
  }
  const expiresAt = new Date(long ? Date.now() + ttlMs : Math.min(Date.parse(order.paymentExpiresAt), Date.now() + ttlMs)).toISOString();
  const user = db.users.find((u) => u.id === order.userId);
  let created;
  try {
    created = await provider.createPayment({
      attemptId,
      orderCode: order.code,
      amountMinor: order.accepted.totalMinor,
      currency: order.currency,
      country: order.country,
      method: order.accepted.paymentMethod,
      description: `Dussets ${order.code}: ${order.lines.length === 1 ? order.lines[0]!.name : `${order.lines.length} productos`}`,
      payerEmail: user ? contactEmail(user) : null,
      expiresAt,
      returnUrl: `${process.env.PUBLIC_URL?.replace(/\/+$/, "") || origin}/cuenta/pedidos/${order.code}`,
      origin,
    });
  } catch (e) {
    if (e instanceof GatewayError) {
      console.error("[payments] createPayment", { gateway: e.gateway, code: e.code });
      throw new DomainError("gateway", "La pasarela de pago no respondió. Tu pedido quedó guardado: vuelve a intentar el pago en un momento.", 502);
    }
    throw e;
  }
  const { providerRef, redirectUrl } = created;
  await mutateDb((d) => {
    const attempt: PaymentAttempt = {
      id: attemptId,
      orderId,
      provider: provider.id,
      providerRef,
      externalId: created.externalId ?? null,
      redirectUrl,
      method: order.accepted.paymentMethod,
      amountMinor: order.accepted.totalMinor,
      currency: order.currency,
      status: "pending",
      createdAt: now(),
      updatedAt: now(),
      expiresAt,
      idempotencyKey: `${orderId}:${d.attempts.filter((a) => a.orderId === orderId).length + 1}`,
      refunds: [],
    };
    d.attempts.unshift(attempt);
    const o = d.orders.find((x) => x.id === orderId)!;
    event(o, { area: "payment", status: "attempt_created", actor: "system", note: `${provider.id}:${providerRef}` });
  });
  return { code: order.code, redirectUrl };
}

/** Retomar un pago pendiente, vencido o fallido del MISMO pedido. No crea otro pedido ni otro cobro activo. */
export async function resumePayment(userId: string, code: string, origin: string) {
  await sweepExpired();
  const db = await readDb();
  const o = db.orders.find((x) => x.code === code);
  if (!o || o.userId !== userId) throw new DomainError("not_found", "Pedido no encontrado.", 404);
  if (o.payment === "paid" || o.payment === "refund_pending" || o.payment === "refunded") return { code, redirectUrl: `/cuenta/pedidos/${code}` };
  if (o.cancelledAt) throw new DomainError("cancelled", "Cancelaste este pedido. Haz uno nuevo para comprar.", 409);
  assertPaymentsOpen(db);
  assertNotBlocked(db, userId);
  const active = db.attempts.find((a) => a.orderId === o.id && (a.status === "pending" || a.status === "created") && Date.parse(a.expiresAt) > Date.now());
  if (active) {
    // Mismo intento activo: se vuelve a la misma página de pago, sin crear otro cobro.
    return { code, redirectUrl: active.redirectUrl ?? `/cuenta/pedidos/${code}` };
  }
  if (Date.now() - Date.parse(o.createdAt) > 24 * 3_600_000) throw new DomainError("too_old", "Este pedido ya no se puede pagar. Haz uno nuevo para cotizar de nuevo.", 409);
  await recheckRobuxLines(o.lines);
  await mutateDb((d) => {
    const x = d.orders.find((y) => y.id === o.id)!;
    if (x.payment !== "pending") {
      if (!canPay(x.payment, "pending")) throw new DomainError("payment", "Este pedido no admite otro intento.", 409);
      x.payment = "pending";
      x.lines.forEach((l) => (l.fulfillment = "waiting_payment"));
      event(x, { area: "payment", status: "pending", actor: "customer", note: "Nuevo intento de pago" });
    }
    x.paymentExpiresAt = new Date(Date.now() + d.settings.paymentTtlMinutes * 60_000).toISOString();
  });
  return startAttempt(o.id, origin);
}

// ---------- Resultado del pago (webhook firmado o consulta al proveedor) ----------

/** Valor del pedido en Robux a precio de Grupo (igual para todas las monedas). */
function robuxValueOf(db: Db, currency: CurrencyCode, minor: number): number {
  const p = db.settings.robuxPricing[currency];
  const per1000 = p ? basePer1000("group", p) : 0;
  return per1000 > 0 ? Math.round((minor * 1000) / per1000) : 0;
}
const robuxValue = (db: Db, o: Order): number => robuxValueOf(db, o.currency, o.accepted.totalMinor + o.accepted.balanceAppliedMinor);

function reviewReason(db: Db, o: Order, buyer: Db["users"][number] | undefined): string | null {
  const flagged = chargebackRecipients(db);
  const recipient = o.lines.find((l) => l.kind !== "membership" && flagged.has(l.recipient.userId))?.recipient.username;
  if (recipient) return `@${recipient} recibió antes un pedido con contracargo`;
  const rules = db.settings.payments;
  const value = robuxValue(db, o);
  if (rules?.reviewAboveRobux && value >= rules.reviewAboveRobux) return `Monto alto (equivale a ${value.toLocaleString("es-CO")} Robux)`;
  if (buyer && Date.now() - Date.parse(buyer.createdAt) < 86_400_000 && value >= Math.min(5_000, rules?.reviewAboveRobux ?? 5_000)) return `Cuenta creada hace menos de 24 horas y pedido de ${value.toLocaleString("es-CO")} Robux`;
  // Aunque sea pequeño: con estos medios el dinero se puede devolver después de entregar.
  if (isRiskyMethod(o.accepted.paymentMethod, o.country)) return `Pago con un medio que permite contracargos (${o.accepted.paymentMethodName})`;
  return null;
}

function markPaid(db: Db, o: Order, actor: OrderEvent["actor"], note?: string) {
  if (!canPay(o.payment, "paid")) return;
  o.payment = "paid";
  event(o, { area: "payment", status: "paid", actor, note });
  const buyer = db.users.find((u) => u.id === o.userId);
  const plus = isMember(buyer?.membership);
  for (const l of o.lines) {
    if (l.fulfillment !== "waiting_payment") continue;
    if (l.kind === "membership" && l.membership && buyer) {
      // La membresía se activa al confirmarse el pago: no pasa por la cola de entregas.
      const prev = buyer.membership;
      buyer.membership = {
        plan: l.membership.plan,
        since: isMember(prev) ? prev!.since : now(),
        until: extendUntil(prev?.until, l.membership.plan),
        welcomeUsed: buyer.everMember ? (prev?.welcomeUsed ?? true) : false,
      };
      buyer.everMember = true;
      l.fulfillment = "delivered";
      event(o, { area: "fulfillment", status: "delivered", actor: "system", lineId: l.id, note: `${db.settings.membership.name} activa hasta ${buyer.membership.until.slice(0, 10)}` });
      audit(db, "system", "membership.activate", `${buyer.id} ${l.membership.plan} ${buyer.membership.until}`);
      continue;
    }
    l.fulfillment = "queued";
    const key = `${o.id}:${l.id}`;
    if (!db.fulfillments.some((f) => f.uniqueKey === key)) {
      const f: Fulfillment = {
        id: newId("f_"),
        uniqueKey: key,
        orderId: o.id,
        lineId: l.id,
        status: "queued",
        instructions:
          l.kind === "robux"
            ? l.robux?.method === "gamepass"
              ? `Volver a verificar y comprar el pase ${l.robux.passId} de ${l.recipient.username} a ${l.robux.gross} R$ exactos. Si la cuenta compradora ve otro precio (Managed Pricing), no comprar: pasar a "requiere acción".`
              : `Pagar ${l.robux?.net} Robux desde el grupo a ${l.recipient.username} (id ${l.recipient.userId}) cuando cumpla el tiempo de Roblox.`
            : `Entregar ${l.quantity} × ${l.name} a ${l.recipient.username} (id ${l.recipient.userId}) dentro del juego. Método de entrega por confirmar por producto.`,
        priority: plus,
        attempts: 0,
        evidence: [],
        updatedAt: now(),
      };
      db.fulfillments.push(f);
    }
    event(o, { area: "fulfillment", status: "queued", actor: "system", lineId: l.id });
  }
  // Revisión antes de entregar: pedidos grandes, o grandes en una cuenta recién creada (fraude típico).
  const review = reviewReason(db, o, buyer);
  if (review) {
    for (const f of db.fulfillments) if (f.orderId === o.id && f.status === "queued") f.review = review;
    event(o, { area: "fulfillment", status: "review", actor: "system", note: review });
    const code = o.code;
    onCommit(() => alertAdmins(`review:${code}`, "Pedido para revisar antes de entregar", [`Pedido: ${code}`, `Motivo: ${review}`, "Revísalo en el panel (Cola de entrega) antes de entregar."], { throttleMs: 0 }));
  }
  {
    const code = o.code;
    onCommit(() => notifyOrder(code, "paid"));
    onCommit(() => announcePurchase(code));
  }
  // Saldo usado: confirmado. Beneficios: quedan pendientes hasta la entrega completa.
  for (const e of db.ledger) if (e.orderId === o.id && e.kind === "balance_spend" && e.status === "pending") e.status = "available";
  if (o.accepted.discountReason === "member_welcome" && buyer?.membership) buyer.membership.welcomeUsed = true;
  // El código promocional queda usado con el primer pago (una vez por cliente).
  if (o.accepted.promoCode && buyer) buyer.promosUsed = [...new Set([...(buyer.promosUsed ?? []), o.accepted.promoCode])];
  // Beneficios sobre lo pagado por productos (la membresía no genera cashback ni comisión).
  const membershipPart = o.lines.filter((l) => l.kind === "membership").reduce((s, l) => s + l.totalMinor, 0);
  const paid = Math.max(0, o.accepted.totalMinor - membershipPart);
  // El nivel se mide con los pedidos ya completados (este todavía no cuenta).
  const cb = cashbackFor(paid, completedOrdersOf(db, o.userId), db.settings.rewards) + (plus ? bpsOf(paid, db.settings.membership.cashbackBonusBps) : 0);
  // Comisión de quien invitó: pendiente hasta que el pedido se entregue por completo.
  const referrer = buyer?.referredBy ? db.users.find((u) => u.id === buyer.referredBy) : undefined;
  const commission = referrer && db.settings.referral.enabled ? bpsOf(paid, db.settings.referral.commissionBps) : 0;
  if (referrer && commission > 0 && !db.ledger.some((e) => e.uniqueKey === `referral:${o.id}`)) {
    db.ledger.push({ id: newId("le_"), userId: referrer.id, unit: o.currency, kind: "referral", amount: commission, status: "pending", orderId: o.id, uniqueKey: `referral:${o.id}`, createdAt: now(), note: `Comisión por la compra de un amigo (${o.code})` });
  }
  const xp = xpFor(paid, db.settings.rewards);
  if (cb > 0 && !db.ledger.some((e) => e.uniqueKey === `cashback:${o.id}`)) {
    db.ledger.push({ id: newId("le_"), userId: o.userId, unit: o.currency, kind: "cashback", amount: cb, status: "pending", orderId: o.id, uniqueKey: `cashback:${o.id}`, createdAt: now(), note: `Cashback de ${o.code}` });
  }
  if (xp > 0 && !db.ledger.some((e) => e.uniqueKey === `xp:${o.id}`)) {
    db.ledger.push({ id: newId("le_"), userId: o.userId, unit: "XP", kind: "xp", amount: xp, status: "pending", orderId: o.id, uniqueKey: `xp:${o.id}`, createdAt: now(), note: `XP de ${o.code}` });
  }
  // Un pedido que ya quedó entregado al pagar (solo membresía) libera sus beneficios de inmediato.
  if (o.lines.every((l) => l.fulfillment === "delivered")) settleRewards(db, o);
  audit(db, actor, "order.paid", o.code);
}

function markUnpaid(db: Db, o: Order, to: "failed" | "expired", actor: OrderEvent["actor"]) {
  if (!canPay(o.payment, to)) return;
  o.payment = to;
  event(o, { area: "payment", status: to, actor });
  // Saldo reservado: se libera.
  for (const e of db.ledger) if (e.orderId === o.id && e.kind === "balance_spend" && e.status === "pending") e.status = "void";
}

export async function processProviderEvent(ev: ProviderEvent, provider: string): Promise<{ outcome: "applied" | "ignored_stale" | "rejected" | "duplicate"; detail: string }> {
  return mutateDb((db) => {
    if (db.webhooks.some((w) => w.id === ev.id)) return { outcome: "duplicate" as const, detail: "Evento ya procesado" };
    const attempt = db.attempts.find((a) => a.providerRef === ev.providerRef);
    const record = (outcome: "applied" | "ignored_stale" | "rejected", detail: string) => {
      db.webhooks.unshift({ id: ev.id, provider: attempt?.provider ?? "desconocido", receivedAt: now(), type: ev.type, providerRef: ev.providerRef, outcome, detail });
      if (db.webhooks.length > 5000) db.webhooks.length = 5000;
      return { outcome, detail };
    };
    if (!attempt) return record("rejected", "Referencia desconocida");
    // Un evento solo vale para pagos creados con la misma pasarela que lo envía y verificó su firma:
    // un aviso del proveedor de prueba (u otra pasarela) nunca puede marcar como pagado otro pago.
    if (attempt.provider !== provider) return record("rejected", `Pasarela distinta (${provider} ≠ ${attempt.provider})`);
    const order = db.orders.find((o) => o.id === attempt.orderId)!;
    // Id del pago en la pasarela: se guarda la primera vez para consultarlo y reembolsarlo.
    if (ev.externalId && !attempt.externalId) attempt.externalId = ev.externalId;
    if (ev.type === "payment.pending") return record("applied", "Pago aún pendiente en la pasarela");
    if (ev.type.startsWith("refund.")) {
      let r = attempt.refunds.find((x) => x.id === ev.refundId);
      if (!r && ev.type === "refund.succeeded" && attempt.status === "succeeded" && (order.payment === "paid" || order.payment === "refund_pending")) {
        // Reembolso o anulación hecho directamente en el panel de la pasarela: se registra igual.
        r = { id: ev.refundId ?? `externo:${ev.id}`, amountMinor: ev.amountMinor, status: "pending", at: now(), reason: "Hecho desde el panel de la pasarela" };
        attempt.refunds.push(r);
        if (order.payment === "paid") {
          order.payment = "refund_pending";
          event(order, { area: "refund", status: "requested", actor: "provider", note: r.reason });
        }
      }
      if (!r) return record("rejected", "Reembolso desconocido");
      if (r.status !== "pending") return record("ignored_stale", "Reembolso ya resuelto");
      r.status = ev.type === "refund.succeeded" ? "succeeded" : "failed";
      if (r.status === "succeeded") finishRefund(db, order, "provider");
      else if (canPay(order.payment, "paid")) {
        order.payment = "paid";
        event(order, { area: "refund", status: "failed", actor: "provider" });
      }
      return record("applied", ev.type);
    }
    // El importe y la moneda deben coincidir con el intento; si no, no se acepta como pagado.
    if (ev.amountMinor !== attempt.amountMinor || ev.currency !== attempt.currency) {
      event(order, { area: "payment", status: "amount_mismatch", actor: "provider", note: `${ev.amountMinor} ${ev.currency}` });
      audit(db, "provider", "payment.mismatch", `${order.code} esperado ${attempt.amountMinor} ${attempt.currency}, recibido ${ev.amountMinor} ${ev.currency}`);
      {
        const code = order.code, want = `${attempt.amountMinor} ${attempt.currency}`, got = `${ev.amountMinor} ${ev.currency}`;
        onCommit(() => alertAdmins(`mismatch:${code}`, "Pago con importe o moneda distintos", [`Pedido: ${code}`, `Esperado: ${want}`, `Recibido: ${got}`, "No se marcó como pagado. Revísalo en la pasarela."]));
      }
      return record("rejected", "Importe o moneda no coinciden");
    }
    const to: AttemptStatus = ev.type === "payment.succeeded" ? "succeeded" : ev.type === "payment.failed" ? "failed" : "expired";
    if (isStaleAttemptEvent(attempt.status, to) || !canAttempt(attempt.status, to)) return record("ignored_stale", `Intento en ${attempt.status}`);
    attempt.status = to;
    attempt.updatedAt = now();
    if (to === "succeeded") {
      // Un pago que llega después de otro intento ya pagado no paga dos veces: queda para reembolso manual.
      if (order.payment === "paid") {
        audit(db, "provider", "payment.double", `${order.code}: segundo intento pagado ${attempt.id}; requiere reembolso`);
        {
          const code = order.code;
          onCommit(() => alertAdmins(`double:${code}`, "Pago doble: hay que reembolsar uno", [`Pedido: ${code}`, "Llegó un segundo pago para un pedido ya pagado. Reembólsalo desde la pasarela."]));
        }
        event(order, { area: "payment", status: "duplicate_payment", actor: "provider", note: "Segundo pago recibido: se reembolsa" });
      } else markPaid(db, order, "provider");
    } else {
      // Solo marca el pedido si no hay otro intento activo.
      const others = db.attempts.some((a) => a.orderId === order.id && a.id !== attempt.id && (a.status === "pending" || a.status === "succeeded"));
      if (!others) markUnpaid(db, order, to === "failed" ? "failed" : "expired", "provider");
    }
    return record("applied", ev.type);
  });
}

/** Vence intentos y pedidos sin pago pasado su plazo (se llama al leer). */
export async function sweepExpired(): Promise<void> {
  const db = await readDb();
  const t = Date.now();
  const due = db.attempts.some((a) => (a.status === "pending" || a.status === "created") && Date.parse(a.expiresAt) < t);
  const dueOrders = db.orders.some((o) => o.payment === "pending" && Date.parse(o.paymentExpiresAt) < t);
  if (!due && !dueOrders) return;
  await mutateDb((d) => {
    for (const a of d.attempts) {
      if ((a.status === "pending" || a.status === "created") && Date.parse(a.expiresAt) < t) {
        a.status = "expired";
        a.updatedAt = now();
      }
    }
    for (const o of d.orders) {
      if (o.payment !== "pending" || Date.parse(o.paymentExpiresAt) > t) continue;
      const active = d.attempts.some((a) => a.orderId === o.id && (a.status === "pending" || a.status === "created"));
      if (!active) markUnpaid(d, o, "expired", "system");
    }
  });
}

// ---------- Entrega ----------

export const fulfillmentActionSchema = z.object({
  action: z.enum(["start", "deliver", "requires_action", "requeue", "fail", "cancel"]),
  note: z.string().trim().max(500).optional(),
});

function setLine(db: Db, o: Order, lineId: string, to: FulfillmentStatus, actor: OrderEvent["actor"], note?: string) {
  const l = o.lines.find((x) => x.id === lineId);
  if (!l) throw new DomainError("not_found", "Línea no encontrada.", 404);
  if (!canFulfill(l.fulfillment, to)) throw new DomainError("transition", `No se puede pasar de ${l.fulfillment} a ${to}.`, 409);
  l.fulfillment = to;
  const f = db.fulfillments.find((x) => x.uniqueKey === `${o.id}:${lineId}`);
  if (f) {
    f.status = to;
    f.updatedAt = now();
    if (to === "in_progress") f.attempts += 1;
    if (note) f.evidence.push({ at: now(), by: actor, note });
  }
  event(o, { area: "fulfillment", status: to, actor, note, lineId });
  if (o.lines.filter((x) => x.fulfillment !== "cancelled").every((x) => x.fulfillment === "delivered")) settleRewards(db, o);
}

/** Beneficios: pasan a disponibles una sola vez, cuando todo el pedido está entregado. */
function settleRewards(db: Db, o: Order) {
  for (const e of db.ledger) {
    if (e.orderId === o.id && (e.kind === "cashback" || e.kind === "xp" || e.kind === "referral") && e.status === "pending") {
      e.status = "available";
      event(o, { area: "reward", status: `${e.kind}_available`, actor: "system", note: `${e.amount} ${e.unit}` });
    }
  }
}

export async function fulfillmentAction(actor: string, code: string, lineId: string, input: z.infer<typeof fulfillmentActionSchema>) {
  const db0 = await readDb();
  const o0 = db0.orders.find((o) => o.code === code);
  if (!o0) throw new DomainError("not_found", "Pedido no encontrado.", 404);
  const line = o0.lines.find((l) => l.id === lineId);
  if (!line) throw new DomainError("not_found", "Línea no encontrada.", 404);
  if (o0.payment !== "paid") throw new DomainError("payment", "Solo se entrega un pedido pagado.", 409);
  if (o0.chargeback && o0.chargeback.status !== "won" && (input.action === "start" || input.action === "deliver")) {
    throw new DomainError("chargeback", "Este pedido tiene un contracargo: no lo entregues hasta que se resuelva.", 409);
  }
  // Antes de ejecutar una entrega por Gamepass se vuelve a leer el pase en Roblox.
  let recheckNote: string | undefined;
  if (input.action === "start" && line.robux?.method === "gamepass" && line.robux.passId) {
    const r = await recheckPass(line.recipient.userId, line.robux.passId, line.robux.net);
    if (!r.ok) recheckNote = `Pase cambió: ${r.problems.map((p) => PROBLEM_TEXT[p]).join(" ")} (precio actual ${r.observed ?? "?"})`;
  }
  return mutateDb((db) => {
    const o = db.orders.find((x) => x.code === code)!;
    if (recheckNote) {
      setLine(db, o, lineId, "requires_action", "system", recheckNote);
      audit(db, actor, "fulfillment.blocked", `${code}/${lineId}: ${recheckNote}`);
      return { status: "requires_action" as const, note: recheckNote };
    }
    const map: Record<typeof input.action, FulfillmentStatus> = {
      start: "in_progress",
      deliver: "delivered",
      requires_action: "requires_action",
      requeue: "queued",
      fail: "failed",
      cancel: "cancelled",
    };
    // Para entregar hace falta una nota o al menos una foto.
    const photos = o.lines.find((l) => l.id === lineId)?.photos?.length ?? 0;
    if (input.action === "deliver" && !input.note && !photos) throw new DomainError("evidence", "Agrega una foto o escribe una nota de la entrega.", 422);
    setLine(db, o, lineId, map[input.action], "admin", input.note);
    audit(db, actor, "fulfillment." + input.action, `${code}/${lineId}${input.note ? `: ${input.note}` : ""}`);
    if (input.action === "deliver") {
      for (const f of db.fulfillments) if (f.orderId === o.id && f.lineId === lineId) f.review = null;
      if (o.lines.every((l) => l.fulfillment === "delivered")) onCommit(() => notifyOrder(code, "delivered"));
    }
    return { status: map[input.action] };
  });
}

/** El cliente corrige un pase después de pagar (requiere acción): nueva verificación, mismo pedido, sin cobrar otra vez. */
export const fixPassSchema = z.object({ lineId: z.string().min(3).max(80), verificationId: z.string().min(3).max(80) });

export async function customerFixPass(userId: string, code: string, input: z.infer<typeof fixPassSchema>) {
  return mutateDb((db) => {
    const o = db.orders.find((x) => x.code === code);
    if (!o || o.userId !== userId) throw new DomainError("not_found", "Pedido no encontrado.", 404);
    const l = o.lines.find((x) => x.id === input.lineId);
    if (!l?.robux || l.robux.method !== "gamepass" || l.fulfillment !== "requires_action") throw new DomainError("line", "Esta línea no necesita un pase nuevo.", 409);
    const v = assertVerificationUsable(db.verifications.find((x) => x.id === input.verificationId), {
      userId,
      recipientUserId: l.recipient.userId,
      passId: db.verifications.find((x) => x.id === input.verificationId)?.passId ?? -1,
      net: l.robux.net,
      method: "gamepass",
    });
    v.consumedByOrderId = o.id;
    l.robux.passId = v.passId;
    l.robux.verificationId = v.id;
    setLine(db, o, l.id, "queued", "customer", `Pase nuevo verificado: ${v.passId}`);
    audit(db, userId, "fulfillment.fix_pass", `${code}/${l.id} -> ${v.passId}`);
    return { ok: true };
  });
}

// ---------- Reembolso ----------

export const refundSchema = z.object({ reason: z.string().trim().min(5).max(300) });

function finishRefund(db: Db, o: Order, actor: OrderEvent["actor"]) {
  if (!canPay(o.payment, "refunded")) return;
  o.payment = "refunded";
  for (const l of o.lines) if (l.fulfillment !== "delivered" && canFulfill(l.fulfillment, "cancelled")) l.fulfillment = "cancelled";
  event(o, { area: "refund", status: "refunded", actor });
  {
    const code = o.code;
    onCommit(() => notifyOrder(code, "refunded"));
  }
  // Reverso auditable de beneficios y del saldo usado.
  for (const e of db.ledger.filter((x) => x.orderId === o.id && x.status !== "void" && !x.reversalOf && x.kind !== "reversal")) {
    const key = `reversal:${e.id}`;
    if (db.ledger.some((x) => x.uniqueKey === key)) continue;
    if (e.status === "pending") {
      e.status = "void";
      continue;
    }
    db.ledger.push({
      id: newId("le_"),
      userId: e.userId,
      unit: e.unit,
      kind: e.kind === "balance_spend" ? "refund_credit" : "reversal",
      amount: -e.amount,
      status: "available",
      orderId: o.id,
      reversalOf: e.id,
      uniqueKey: key,
      createdAt: now(),
      note: e.kind === "balance_spend" ? `Devolución del saldo usado en ${o.code}` : `Reverso de ${e.kind} por reembolso de ${o.code}`,
    });
  }
  audit(db, actor, "order.refunded", o.code);
}

export async function refundOrder(actor: string, code: string, reason: string, origin = "http://localhost:3000") {
  const db = await readDb();
  const o = db.orders.find((x) => x.code === code);
  if (!o) throw new DomainError("not_found", "Pedido no encontrado.", 404);
  if (o.payment !== "paid") throw new DomainError("payment", "Solo se reembolsa un pedido pagado.", 409);
  if (o.chargeback && o.chargeback.status !== "won") throw new DomainError("chargeback", "Este pedido tiene un contracargo: el banco ya está devolviendo el dinero. Si lo reembolsas, lo pagas dos veces.", 409);
  const attempt = db.attempts.find((a) => a.orderId === o.id && a.status === "succeeded");
  await mutateDb((d) => {
    const x = d.orders.find((y) => y.id === o.id)!;
    if (!canPay(x.payment, "refund_pending")) throw new DomainError("payment", "Ya hay un reembolso en curso.", 409);
    x.payment = "refund_pending";
    event(x, { area: "refund", status: "requested", actor: "admin", note: reason });
    audit(d, actor, "refund.request", `${code}: ${reason}`);
  });
  if (!attempt) {
    // Pagado solo con saldo: se devuelve el saldo, sin proveedor.
    await mutateDb((d) => finishRefund(d, d.orders.find((y) => y.id === o.id)!, "admin"));
    return { status: "refunded" };
  }
  const provider = providerById(attempt.provider);
  if (!provider) throw new DomainError("gateway", "La pasarela de este pago ya no está disponible.", 409);
  let r;
  try {
    r = await provider.refund({ providerRef: attempt.providerRef, externalId: attempt.externalId ?? null, amountMinor: attempt.amountMinor, currency: attempt.currency }, reason, origin);
  } catch (e) {
    // El reembolso no salió: el pedido vuelve a "pagado" y queda registrado.
    await mutateDb((d) => {
      const x = d.orders.find((y) => y.id === o.id)!;
      if (canPay(x.payment, "paid")) x.payment = "paid";
      event(x, { area: "refund", status: "failed", actor: "system", note: e instanceof GatewayError ? `${e.gateway}: ${e.code}` : "error" });
    });
    throw new DomainError("gateway", "La pasarela no aceptó el reembolso. Revisa el pago en su panel.", 502);
  }
  await mutateDb((d) => {
    const a = d.attempts.find((y) => y.id === attempt.id)!;
    a.refunds.push({ id: r.refundId, amountMinor: attempt.amountMinor, status: "pending", at: now(), reason });
  });
  // El adaptador de prueba confirma al instante; uno real lo confirma por webhook.
  if (r.status !== "pending") {
    await processProviderEvent({ id: `ev_refund_${r.refundId}`, type: r.status === "succeeded" ? "refund.succeeded" : "refund.failed", providerRef: attempt.providerRef, amountMinor: attempt.amountMinor, currency: attempt.currency, refundId: r.refundId, createdAt: now() }, attempt.provider);
  }
  return { status: r.status === "succeeded" ? "refunded" : r.status };
}

// ---------- Lectura ----------

/**
 * El cliente cancela un pedido que aún no pagó. Nunca si hay un cobro abierto en una pasarela real
 * (el pago podría completarse después); los intentos del proveedor de prueba se cierran con el pedido.
 */
export async function cancelOrder(userId: string, code: string) {
  return mutateDb((db) => {
    const o = db.orders.find((x) => x.code === code.toUpperCase());
    if (!o || o.userId !== userId) throw new DomainError("not_found", "Pedido no encontrado.", 404);
    if (o.cancelledAt) return { code: o.code, cancelled: true };
    if (!["pending", "failed", "expired"].includes(o.payment)) throw new DomainError("payment", "Este pedido ya está pagado: no se puede cancelar desde aquí. Escríbenos si necesitas un reembolso.", 409);
    const open = db.attempts.filter((a) => a.orderId === o.id && (a.status === "pending" || a.status === "created") && Date.parse(a.expiresAt) > Date.now());
    // Una transferencia directa que el cliente aún no avisó se puede cancelar; una avisada la revisa el equipo.
    if (open.some((a) => a.provider === "manual" && a.claim)) {
      throw new DomainError("open_payment", "Ya avisaste que transferiste: el equipo lo está revisando. Si te equivocaste, escríbenos en soporte.", 409);
    }
    if (open.some((a) => a.provider !== "test" && a.provider !== "manual")) {
      throw new DomainError("open_payment", "Tu pago sigue abierto en la pasarela. Si no lo completas, vence solo en unos minutos y entonces podrás cancelarlo.", 409);
    }
    for (const a of open) if (canAttempt(a.status, "cancelled")) a.status = "cancelled";
    for (const l of o.lines) if (canFulfill(l.fulfillment, "cancelled")) l.fulfillment = "cancelled";
    // Saldo reservado para este pedido: se libera.
    for (const e of db.ledger) if (e.orderId === o.id && e.kind === "balance_spend" && e.status === "pending") e.status = "void";
    o.cancelledAt = now();
    event(o, { area: "order", status: "cancelled", actor: "customer" });
    audit(db, userId, "order.cancel", o.code);
    return { code: o.code, cancelled: true };
  });
}

export function publicOrder(o: Order, db: Db) {
  const attempts = db.attempts.filter((a) => a.orderId === o.id).map((a) => ({ id: a.id, status: a.status, createdAt: a.createdAt, expiresAt: a.expiresAt, amountMinor: a.amountMinor, method: a.method, claimedAt: a.claim?.at ?? null, rejection: a.rejection ?? null }));
  // Transferencia avisada por el cliente y aún sin revisar: el pedido no se muestra como "falta tu pago".
  const transferInReview = db.attempts.some((a) => a.orderId === o.id && a.provider === "manual" && a.status === "pending" && !!a.claim);
  return {
    code: o.code,
    createdAt: o.createdAt,
    updatedAt: o.updatedAt,
    demo: o.demo,
    currency: o.currency,
    accepted: o.accepted,
    lines: o.lines,
    payment: o.payment,
    paymentExpiresAt: o.paymentExpiresAt,
    status: o.cancelledAt ? ("cancelled" as const) : overallStatus(o.payment, o.lines.map((l) => l.fulfillment)),
    cancelledAt: o.cancelledAt ?? null,
    transferInReview,
    history: o.history,
    attempts,
    rewards: db.ledger.filter((e) => e.orderId === o.id).map((e) => ({ kind: e.kind, unit: e.unit, amount: e.amount, status: e.status, note: e.note })),
    reviewed: o.reviewed,
    signed: o.signature ? { name: o.signature.name, at: o.signature.at } : null,
  };
}
export type PublicOrderV2 = ReturnType<typeof publicOrder>;

export async function getOrderForUser(userId: string, code: string) {
  await sweepExpired();
  const db = await readDb();
  const o = db.orders.find((x) => x.code === code.toUpperCase());
  // Cada cliente ve solo sus pedidos: otro código responde igual que uno inexistente.
  if (!o || o.userId !== userId) return null;
  return publicOrder(o, db);
}

export async function listOrdersForUser(userId: string) {
  await sweepExpired();
  const db = await readDb();
  return db.orders.filter((o) => o.userId === userId).map((o) => publicOrder(o, db));
}

// ---------- Transferencia directa ----------

export const transferClaimSchema = z.object({
  reference: z.string().trim().min(3, "Escribe la referencia o el número de comprobante.").max(60),
  payer: z.string().trim().min(2, "Escribe el nombre o el número desde el que transferiste.").max(80),
  bank: z.string().trim().min(2).max(40),
});

/** Datos de una transferencia directa para la página de pago del cliente (solo su propio pedido). */
export async function transferForUser(userId: string, ref: string) {
  await sweepExpired();
  const db = await readDb();
  const a = db.attempts.find((x) => x.providerRef === ref && x.provider === "manual");
  const o = a ? db.orders.find((x) => x.id === a.orderId) : undefined;
  if (!a || !o || o.userId !== userId) return null;
  return {
    ref,
    code: o.code,
    demo: o.demo,
    method: (o.accepted.paymentMethod === "binance" ? "binance" : "transferencia") as "binance" | "transferencia",
    amountMinor: a.amountMinor,
    currency: a.currency,
    status: a.status,
    expiresAt: a.expiresAt,
    claim: a.claim ?? null,
    rejection: a.rejection ?? null,
    lines: o.lines.map((l) => ({ name: l.name, quantity: l.quantity, recipient: l.recipient.username })),
    payment: o.payment,
  };
}

/** El cliente avisa que ya transfirió. Queda en revisión (con más plazo) hasta que una persona lo apruebe. */
export async function claimTransfer(userId: string, ref: string, input: z.infer<typeof transferClaimSchema>) {
  return mutateDb((db) => {
    const a = db.attempts.find((x) => x.providerRef === ref && x.provider === "manual");
    const o = a ? db.orders.find((x) => x.id === a.orderId) : undefined;
    if (!a || !o || o.userId !== userId) throw new DomainError("not_found", "Pago no encontrado.", 404);
    if (a.status !== "pending") throw new DomainError("attempt", "Este pago ya no está abierto. Revisa tu pedido.", 409);
    if (a.claim) return { ref, claimedAt: a.claim.at };
    a.claim = { at: now(), reference: input.reference, payer: input.payer, bank: input.bank };
    a.rejection = null;
    // Plazo para que el equipo lo revise: 72 horas desde el aviso.
    const until = new Date(Date.now() + 72 * 3_600_000).toISOString();
    a.expiresAt = until;
    o.paymentExpiresAt = until;
    a.updatedAt = now();
    event(o, { area: "payment", status: "transfer_claimed", actor: "customer", note: `${input.bank} · ref. ${input.reference}` });
    audit(db, userId, "transfer.claim", `${o.code} ${a.amountMinor} ${a.currency} ref ${input.reference}`);
    return { ref, claimedAt: a.claim.at };
  });
}

export const transferReviewSchema = z.object({
  ref: z.string().min(3).max(80),
  decision: z.enum(["approve", "reject"]),
  reason: z.string().trim().max(200).optional(),
});

/**
 * Una persona del equipo aprueba o rechaza una transferencia después de verla en su app del banco.
 * Usa el mismo camino que los avisos de una pasarela (importe, idempotencia, cola de entrega).
 */
export async function reviewTransfer(actor: string, input: z.infer<typeof transferReviewSchema>) {
  const db = await readDb();
  const a = db.attempts.find((x) => x.providerRef === input.ref && x.provider === "manual");
  if (!a) throw new DomainError("not_found", "Transferencia no encontrada.", 404);
  if (a.status !== "pending") throw new DomainError("attempt", "Esta transferencia ya se revisó.", 409);
  if (input.decision === "reject" && !input.reason) throw new DomainError("reason", "Escribe el motivo del rechazo (lo verá el cliente).", 422);
  await mutateDb((d) => {
    const x = d.attempts.find((y) => y.id === a.id)!;
    if (input.decision === "reject") x.rejection = input.reason!;
    audit(d, actor, `transfer.${input.decision}`, `${input.ref}${input.reason ? `: ${input.reason}` : ""}`);
  });
  const r = await processProviderEvent(
    { id: `manual:${input.ref}:${input.decision}`, type: input.decision === "approve" ? "payment.succeeded" : "payment.failed", providerRef: input.ref, amountMinor: a.amountMinor, currency: a.currency, createdAt: now() },
    "manual",
  );
  if (r.outcome !== "applied" && r.outcome !== "duplicate") throw new DomainError("attempt", r.detail, 409);
  return { ref: input.ref, decision: input.decision };
}

/** Transferencias abiertas para /admin: primero las que el cliente ya avisó. */
export function openTransfers(db: Db) {
  return db.attempts
    .filter((a) => a.provider === "manual" && a.status === "pending")
    .map((a) => {
      const o = db.orders.find((x) => x.id === a.orderId)!;
      const u = db.users.find((x) => x.id === o.userId);
      return { ref: a.providerRef, code: o.code, demo: o.demo, amountMinor: a.amountMinor, currency: a.currency, createdAt: a.createdAt, expiresAt: a.expiresAt, claim: a.claim ?? null, customer: u?.username ? `@${u.username}` : (u?.email ?? "—") };
    })
    .sort((x, y) => Number(!!y.claim) - Number(!!x.claim) || y.createdAt.localeCompare(x.createdAt));
}
