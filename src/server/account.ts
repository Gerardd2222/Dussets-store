import "server-only";
import { contactEmail } from "./guests.ts";
import { z } from "zod";
import { mutateDb, readDb, type Db, type User } from "./store.ts";
import { balances, levelFor } from "./domain/ledger.ts";
import { overallStatus, OVERALL_LABEL, type OverallStatus } from "./domain/lifecycle.ts";
import { isCurrencyCode, type CurrencyCode } from "./domain/money.ts";
import { publicOrder, sweepExpired } from "./checkout.ts";
import { completedOrdersOf, outsideSalesOf } from "./robuxStore.ts";
import { externalAt } from "./services.ts";
import { isMember } from "./domain/perks.ts";

/** Compra por fuera tal como la ve el cliente: sin datos internos (quién cobró, costo ni reparto). */
export interface OutsidePurchase { id: string; what: string; robux: number; cop: number; method: string; recipient: string; at: string }
const outsideFor = (db: Db, userId: string): OutsidePurchase[] =>
  outsideSalesOf(db, userId).map((x) => ({ id: x.id, what: x.what, robux: x.robux, cop: x.cop, method: x.method, recipient: x.roblox.username, at: externalAt(x) }));
export const listOutsidePurchases = async (userId: string) => outsideFor(await readDb(), userId);

export async function walletFor(userId: string) {
  const db = await readDb();
  const all = balances(db.ledger, userId);
  const xp = all.find((b) => b.unit === "XP") ?? { unit: "XP" as const, available: 0, pending: 0 };
  const money = all.filter((b) => b.unit !== "XP");
  const completed = completedOrdersOf(db, userId);
  const lvl = levelFor(completed, db.settings.rewards);
  return {
    money,
    xp,
    level: {
      name: lvl.current.name,
      completed,
      next: lvl.next?.name ?? null,
      nextAt: lvl.next?.minOrders ?? null,
      ordersToNext: lvl.next ? lvl.next.minOrders - completed : 0,
      nextBonusBps: lvl.next?.cashbackBonusBps ?? null,
      progress: lvl.progress,
      bonusBps: lvl.current.cashbackBonusBps,
    },
    rules: db.settings.rewards,
    movements: db.ledger
      .filter((e) => e.userId === userId)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .map((e) => ({ id: e.id, kind: e.kind, unit: e.unit, amount: e.amount, status: e.status, note: e.note ?? null, at: e.createdAt, order: db.orders.find((o) => o.id === e.orderId)?.code ?? null })),
  };
}

export async function accountSummary(user: User) {
  await sweepExpired();
  const db = await readDb();
  const orders = db.orders.filter((o) => o.userId === user.id).map((o) => publicOrder(o, db));
  const outside = outsideFor(db, user.id);
  const count = (s: OverallStatus[]) => orders.filter((o) => s.includes(o.status)).length;
  return {
    email: contactEmail(user),
    since: user.createdAt,
    prefs: user.prefs,
    totals: {
      orders: orders.length + outside.length,
      awaitingPayment: count(["awaiting_payment", "payment_failed", "payment_expired"]),
      paid: count(["queued", "in_progress", "partially_delivered", "delivered", "requires_action"]) + outside.length,
      delivered: count(["delivered"]) + outside.length,
      requiresAction: count(["requires_action"]),
    },
    recent: orders.slice(0, 5),
    outside,
    // Por pagar: el más reciente que aún se puede pagar (24 h).
    toPay: orders.filter((o) => o.status === "awaiting_payment" && !o.transferInReview && Date.now() - Date.parse(o.createdAt) < 86_400_000).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null,
    stats: (() => {
      const done = orders.filter((o) => o.status === "delivered" || o.status === "partially_delivered");
      const robux = done.flatMap((o) => o.lines).filter((l) => l.kind === "robux" && l.fulfillment === "delivered").reduce((n, l) => n + (l.robux?.net ?? 0), 0) + outside.reduce((n, x) => n + x.robux, 0);
      const items = done.flatMap((o) => o.lines).filter((l) => l.kind === "item" && l.fulfillment === "delivered").reduce((n, l) => n + l.quantity, 0);
      // Gasto por moneda (pedidos pagados que no se reembolsaron).
      const spent = new Map<CurrencyCode, number>();
      for (const o of orders) if (o.payment === "paid") spent.set(o.currency, (spent.get(o.currency) ?? 0) + o.accepted.totalMinor);
      if (outside.length) spent.set("COP", (spent.get("COP") ?? 0) + outside.reduce((n, x) => n + x.cop, 0));
      const games = new Map<string, number>();
      for (const o of done) for (const l of o.lines) if (l.gameSlug) games.set(l.gameSlug, (games.get(l.gameSlug) ?? 0) + 1);
      const fav = [...games.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
      return {
        robux,
        items,
        spent: [...spent.entries()].map(([currency, minor]) => ({ currency, minor })).sort((a, b) => b.minor - a.minor),
        favoriteGame: fav ? { slug: fav, name: db.games.find((g) => g.slug === fav)?.name ?? fav } : null,
      };
    })(),
    member: isMember(db.users.find((u) => u.id === user.id)?.membership) && db.settings.membership.enabled,
    referral: { code: db.users.find((u) => u.id === user.id)?.referralCode ?? null, invited: db.users.filter((u) => u.referredBy === user.id).length },
    levels: db.settings.rewards.levels,
    community: db.settings.community,
    supportHours: db.settings.supportHours,
    wallet: await walletFor(user.id),
  };
}

export interface Notification {
  id: string;
  kind: "payment" | "action" | "delivered" | "message";
  title: string;
  body: string;
  at: string;
  href: string;
  cta: string | null;
  unread: boolean;
}

/** Avisos derivados de datos reales: pedidos del usuario y respuestas de soporte. Nada inventado. */
export async function notificationsFor(user: User): Promise<Notification[]> {
  await sweepExpired();
  const db = await readDb();
  const seen = user.notificationsSeenAt ? Date.parse(user.notificationsSeenAt) : 0;
  const out: Notification[] = [];
  for (const o of db.orders.filter((x) => x.userId === user.id)) {
    const st = overallStatus(o.payment, o.lines.map((l) => l.fulfillment));
    const what = o.lines.length === 1 ? o.lines[0]!.name : `${o.lines.length} productos`;
    const href = `/cuenta/pedidos/${o.code}`;
    const inReview = db.attempts.some((a) => a.orderId === o.id && a.provider === "manual" && a.status === "pending" && !!a.claim);
    if (inReview) {
      out.push({ id: `${o.code}:review`, kind: "payment", title: what, body: `Transferencia en revisión · ${o.code}`, at: o.updatedAt, href, cta: null, unread: false });
    } else if (st === "awaiting_payment" || st === "payment_failed" || st === "payment_expired") {
      out.push({ id: `${o.code}:pay`, kind: "payment", title: what, body: `${OVERALL_LABEL[st]} · ${o.code}`, at: o.updatedAt, href, cta: "Pagar", unread: Date.parse(o.updatedAt) > seen });
    } else if (st === "requires_action") {
      out.push({ id: `${o.code}:act`, kind: "action", title: what, body: `Requiere tu acción · ${o.code}`, at: o.updatedAt, href, cta: "Revisar", unread: Date.parse(o.updatedAt) > seen });
    } else if (st === "delivered") {
      out.push({ id: `${o.code}:ok`, kind: "delivered", title: what, body: `Entregado · ${o.code}`, at: o.updatedAt, href, cta: null, unread: Date.parse(o.updatedAt) > seen });
    }
  }
  for (const c of db.conversations.filter((x) => x.userId === user.id)) {
    const last = [...c.messages].reverse().find((m) => m.role === "agent");
    if (last) out.push({ id: `${c.id}:${last.id}`, kind: "message", title: "Respuesta de soporte", body: last.text.slice(0, 90), at: last.at, href: `/ayuda?conversacion=${c.id}`, cta: null, unread: Date.parse(last.at) > seen });
  }
  return out.sort((a, b) => Number(b.kind === "payment" || b.kind === "action") - Number(a.kind === "payment" || a.kind === "action") || Date.parse(b.at) - Date.parse(a.at)).slice(0, 30);
}

export async function markNotificationsSeen(userId: string) {
  await mutateDb((db) => {
    const u = db.users.find((x) => x.id === userId);
    if (u) u.notificationsSeenAt = new Date().toISOString();
  });
}

export const prefsSchema = z.object({ currency: z.string().refine(isCurrencyCode), language: z.literal("es") });

export async function updatePrefs(userId: string, input: z.infer<typeof prefsSchema>) {
  await mutateDb((db) => {
    const u = db.users.find((x) => x.id === userId);
    if (u) u.prefs = { currency: input.currency as User["prefs"]["currency"], language: input.language };
  });
}

// ---------- Transacciones: pagos, reembolsos y movimientos de saldo en una sola lista ----------

const GATEWAY_NAME: Record<string, string> = { wompi: "Wompi", mercadopago: "Mercado Pago", dlocalgo: "dLocal Go", test: "Pasarela de prueba" };
const LEDGER_LABEL: Record<string, string> = { cashback: "Cashback", balance_spend: "Saldo usado", refund_credit: "Devolución a tu saldo", adjustment: "Ajuste", reversal: "Reverso" };

export type TxStatus = "pending" | "ok" | "failed" | "expired" | "cancelled";
export interface Transaction {
  id: string;
  type: "payment" | "refund" | "balance";
  title: string;
  at: string;
  updatedAt: string;
  /** Con signo, desde tu punto de vista: un pago resta, un reembolso o cashback suma. */
  amountMinor: number;
  currency: CurrencyCode;
  status: TxStatus;
  statusLabel: string;
  demo: boolean;
  order: null | {
    code: string;
    items: Array<{ name: string; image: string | null; quantity: number; totalMinor: number; recipient: string; detail: string | null }>;
    subtotalMinor: number;
    discountMinor: number;
    feeMinor: number;
    balanceAppliedMinor: number;
    totalMinor: number;
  };
  method: string | null;
  gateway: string | null;
  reference: string;
  externalRef: string | null;
  note: string | null;
  timeline: Array<{ at: string; label: string }>;
}

const ATTEMPT_TX: Record<string, [TxStatus, string]> = {
  created: ["pending", "Esperando pago"],
  pending: ["pending", "Procesando"],
  succeeded: ["ok", "Aprobado"],
  failed: ["failed", "Rechazado"],
  expired: ["expired", "Vencido"],
  cancelled: ["cancelled", "Cancelado"],
};
const REFUND_TX: Record<string, [TxStatus, string]> = { pending: ["pending", "En proceso"], succeeded: ["ok", "Reembolsado"], failed: ["failed", "Falló"] };
const LEDGER_TX: Record<string, [TxStatus, string]> = { pending: ["pending", "Pendiente"], available: ["ok", "Disponible"], void: ["cancelled", "Anulado"] };

/** Oculta el id de la pasarela salvo los últimos 6 caracteres (basta para hablar con soporte). */
const mask = (s: string | null | undefined) => (s ? (s.length > 6 ? `…${s.slice(-6)}` : s) : null);

export async function transactionsFor(userId: string) {
  await sweepExpired();
  const db = await readDb();
  const orders = db.orders.filter((o) => o.userId === userId);
  const byId = new Map(orders.map((o) => [o.id, o]));
  const out: Transaction[] = [];

  const orderInfo = (o: (typeof orders)[number]): Transaction["order"] => ({
    code: o.code,
    items: o.accepted.lines.map((l) => ({
      name: l.name,
      image: l.image,
      quantity: l.quantity,
      totalMinor: l.totalMinor,
      recipient: l.recipient.username,
      detail: l.robux ? `${l.robux.net.toLocaleString("es-CO")} R$ por ${l.robux.method === "group" ? "grupo" : "gamepass"}${l.robux.passId ? ` · pase ${l.robux.passId}` : ""}` : null,
    })),
    subtotalMinor: o.accepted.subtotalMinor,
    discountMinor: o.accepted.discountMinor,
    feeMinor: o.accepted.feeMinor,
    balanceAppliedMinor: o.accepted.balanceAppliedMinor,
    totalMinor: o.accepted.totalMinor,
  });

  for (const a of db.attempts) {
    const o = byId.get(a.orderId);
    if (!o) continue;
    const [status, statusLabel] = ATTEMPT_TX[a.status] ?? ["pending", a.status];
    const timeline = [
      { at: o.createdAt, label: "Pedido creado" },
      { at: a.createdAt, label: `Pago iniciado con ${o.accepted.paymentMethodName}` },
      ...o.history.filter((h) => h.area === "payment" && Date.parse(h.at) >= Date.parse(a.createdAt) - 1000).map((h) => ({ at: h.at, label: h.note ?? `Pago: ${h.status}` })),
      ...o.history.filter((h) => h.area === "fulfillment" && h.status === "delivered").slice(0, 1).map((h) => ({ at: h.at, label: "Entregado" })),
    ];
    out.push({
      id: a.id,
      type: "payment",
      title: `Pago de ${o.accepted.lines.length === 1 ? o.accepted.lines[0]!.name : `${o.accepted.lines.length} productos`}`,
      at: a.createdAt,
      updatedAt: a.updatedAt,
      amountMinor: -a.amountMinor,
      currency: a.currency,
      status,
      statusLabel,
      demo: o.demo,
      order: orderInfo(o),
      method: o.accepted.paymentMethodName,
      gateway: GATEWAY_NAME[a.provider] ?? a.provider,
      reference: a.id,
      externalRef: mask(a.externalId ?? (a.provider === "test" ? a.providerRef : null)),
      note: null,
      timeline: timeline.sort((x, y) => Date.parse(x.at) - Date.parse(y.at)),
    });
    for (const r of a.refunds) {
      const [rs, rl] = REFUND_TX[r.status] ?? ["pending", r.status];
      out.push({
        id: r.id,
        type: "refund",
        title: `Reembolso del pedido ${o.code}`,
        at: r.at,
        updatedAt: r.at,
        amountMinor: r.amountMinor,
        currency: a.currency,
        status: rs,
        statusLabel: rl,
        demo: o.demo,
        order: orderInfo(o),
        method: o.accepted.paymentMethodName,
        gateway: GATEWAY_NAME[a.provider] ?? a.provider,
        reference: r.id,
        externalRef: mask(a.externalId),
        note: r.reason || null,
        timeline: [
          { at: a.createdAt, label: "Pago original" },
          { at: r.at, label: r.status === "succeeded" ? "Reembolso confirmado por la pasarela" : r.status === "failed" ? "La pasarela rechazó el reembolso" : "Reembolso solicitado" },
        ],
      });
    }
  }

  for (const e of db.ledger) {
    if (e.userId !== userId || e.unit === "XP") continue;
    const o = e.orderId ? byId.get(e.orderId) : undefined;
    const [status, statusLabel] = LEDGER_TX[e.status] ?? ["pending", e.status];
    out.push({
      id: e.id,
      type: "balance",
      title: LEDGER_LABEL[e.kind] ?? e.kind,
      at: e.createdAt,
      updatedAt: e.createdAt,
      amountMinor: e.amount,
      currency: e.unit as CurrencyCode,
      status,
      statusLabel,
      demo: o?.demo ?? false,
      order: o ? orderInfo(o) : null,
      method: null,
      gateway: null,
      reference: e.id,
      externalRef: null,
      note: e.note ?? (e.kind === "cashback" && e.status === "pending" ? "Queda disponible cuando el pedido se entrega por completo." : null),
      timeline: [{ at: e.createdAt, label: statusLabel }],
    });
  }

  out.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const sum = (f: (t: Transaction) => boolean) => out.filter(f).reduce((s, t) => s + Math.abs(t.amountMinor), 0);
  const cop = (t: Transaction) => t.currency === "COP";
  return {
    items: out,
    totals: {
      spentMinor: sum((t) => cop(t) && t.type === "payment" && t.status === "ok"),
      refundedMinor: sum((t) => cop(t) && t.type === "refund" && t.status === "ok"),
      cashbackMinor: sum((t) => cop(t) && t.type === "balance" && t.title === "Cashback" && t.status !== "cancelled"),
      pendingCount: out.filter((t) => t.type === "payment" && t.status === "pending").length,
    },
  };
}
