// CRM de clientes: resumen de cada cliente a partir de sus pedidos, conversaciones y las notas del equipo.
// Módulo puro (sin "server-only") para probarlo con node --test. Importes en unidades mínimas; el total en COP
// incluye USD y USDT pasados con el dólar del panel de finanzas.

import type { CurrencyCode } from "./money.ts";
import { CURRENCY_EXPONENT } from "./money.ts";

export interface CrmNote {
  note: string;
  tags: string[];
  updatedAt: string;
  by: string;
}

/** Etiquetas sugeridas (se pueden crear otras). */
export const CRM_TAGS = ["VIP", "Revendedor", "Pidió reembolso", "Sospechoso", "Recomendado", "Mayorista"] as const;

export interface CrmOrderIn {
  code: string;
  createdAt: string;
  currency: CurrencyCode;
  totalMinor: number;
  payment: string;
  status: string;
  demo: boolean;
  robux: number;
  what: string;
  recipients: string[];
  /** Id de la venta por fuera (para poder quitarla). */
  externalId?: string;
  /** A quién le llegó la plata, y la ganancia si ya se anotó el costo. */
  external?: { partner: "gerard" | "gabo"; profit: number | null };
}

export interface CrmUserIn {
  id: string;
  email: string;
  username: string | null;
  createdAt: string;
  deleted: boolean;
  plus: boolean;
  level: string;
}

export interface CrmConversationIn {
  id: string;
  status: string;
  updatedAt: string;
  messages: Array<{ role: string; text: string; at: string }>;
}

export interface Customer {
  id: string;
  name: string;
  email: string;
  createdAt: string;
  deleted: boolean;
  plus: boolean;
  level: string;
  roblox: string[];
  paidOrders: number;
  /** COP + USD/USDT convertidos. */
  spentCop: number;
  /** Gastado en monedas que no se pasan a COP (MXN, PEN…), por moneda, en unidades mínimas. */
  spentOther: Partial<Record<CurrencyCode, number>>;
  robuxBought: number;
  avgTicketCop: number;
  firstPurchaseAt: string | null;
  lastPurchaseAt: string | null;
  daysSinceLast: number | null;
  /** Pedidos esperando pago ahora mismo. */
  unpaid: number;
  /** Pedidos que vencieron o fallaron sin pagar en los últimos 14 días. */
  abandoned: number;
  spentThisMonthCop: number;
  segments: Array<"comprador" | "recurrente" | "sin_compra" | "pago_pendiente" | "inactivo" | "nuevo">;
  note: string;
  tags: string[];
  noteUpdatedAt: string | null;
  /** Foto de su cuenta de Roblox (servida por la tienda). */
  avatar?: string | null;
  /** true: compró por fuera y no tiene cuenta en la página. */
  external?: boolean;
  /** Motivo del bloqueo (no puede comprar), o null. */
  blocked?: string | null;
  /** Pedidos de antes de la página, anotados a mano: solo suben el nivel. */
  priorOrders?: number;
  orders: Array<Omit<CrmOrderIn, "recipients" | "demo">>;
  conversations: CrmConversationIn[];
}

const DAY = 86_400_000;
const PAID = new Set(["paid", "refund_pending"]);

export function toCopMinor(minor: number, currency: CurrencyCode, usdCop: number): number | null {
  if (currency === "COP") return minor;
  if (currency === "USD" || currency === "USDT") return Math.round((minor / 10 ** CURRENCY_EXPONENT[currency]) * usdCop);
  return null;
}

export function buildCustomer(
  u: CrmUserIn,
  ordersIn: CrmOrderIn[],
  conversations: CrmConversationIn[],
  note: CrmNote | undefined,
  opts: { now: Date; usdCop: number; includeDemo: boolean },
): Customer {
  const now = opts.now.getTime();
  const orders = ordersIn.filter((o) => opts.includeDemo || !o.demo).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const paid = orders.filter((o) => PAID.has(o.payment));
  let spentCop = 0;
  let spentThisMonthCop = 0;
  const spentOther: Partial<Record<CurrencyCode, number>> = {};
  const month = opts.now.toISOString().slice(0, 7);
  for (const o of paid) {
    const c = toCopMinor(o.totalMinor, o.currency, opts.usdCop);
    if (c == null) spentOther[o.currency] = (spentOther[o.currency] ?? 0) + o.totalMinor;
    else {
      spentCop += c;
      if (o.createdAt.slice(0, 7) === month) spentThisMonthCop += c;
    }
  }
  const lastPurchaseAt = paid[0]?.createdAt ?? null;
  const daysSinceLast = lastPurchaseAt ? Math.floor((now - Date.parse(lastPurchaseAt)) / DAY) : null;
  const unpaid = orders.filter((o) => o.payment === "pending" && o.status !== "cancelled").length;
  const abandoned = orders.filter((o) => (o.payment === "expired" || o.payment === "failed") && now - Date.parse(o.createdAt) <= 14 * DAY).length;
  const segments: Customer["segments"] = [];
  if (paid.length) segments.push("comprador");
  if (paid.length >= 2) segments.push("recurrente");
  if (!paid.length) segments.push("sin_compra");
  if (unpaid || abandoned) segments.push("pago_pendiente");
  if (daysSinceLast != null && daysSinceLast > 30) segments.push("inactivo");
  if (now - Date.parse(u.createdAt) <= 7 * DAY) segments.push("nuevo");
  const roblox = [...new Set(orders.flatMap((o) => o.recipients))];
  return {
    id: u.id,
    name: u.deleted ? "Cuenta eliminada" : (u.username ?? u.email.split("@")[0]!),
    email: u.deleted ? "" : u.email,
    createdAt: u.createdAt,
    deleted: u.deleted,
    plus: u.plus,
    level: u.level,
    roblox,
    paidOrders: paid.length,
    spentCop,
    spentOther,
    robuxBought: paid.reduce((s, o) => s + o.robux, 0),
    avgTicketCop: paid.length ? Math.round(spentCop / paid.length) : 0,
    firstPurchaseAt: paid.at(-1)?.createdAt ?? null,
    lastPurchaseAt,
    daysSinceLast,
    unpaid,
    abandoned,
    spentThisMonthCop,
    segments,
    note: note?.note ?? "",
    tags: note?.tags ?? [],
    noteUpdatedAt: note?.updatedAt ?? null,
    orders: orders.slice(0, 20).map(({ recipients: _r, demo: _d, ...o }) => o),
    conversations: conversations.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 5),
  };
}

/** Listas de seguimiento: a quién escribirle hoy. */
export function followUps(customers: Customer[]) {
  const active = customers.filter((c) => !c.deleted);
  return {
    unpaid: active.filter((c) => c.segments.includes("pago_pendiente")).sort((a, b) => b.unpaid + b.abandoned - (a.unpaid + a.abandoned)).slice(0, 8),
    inactive: active.filter((c) => c.segments.includes("inactivo")).sort((a, b) => b.spentCop - a.spentCop).slice(0, 8),
    topMonth: active.filter((c) => c.spentThisMonthCop > 0).sort((a, b) => b.spentThisMonthCop - a.spentThisMonthCop).slice(0, 5),
  };
}

export function crmTotals(customers: Customer[]) {
  const buyers = customers.filter((c) => c.paidOrders > 0);
  const revenue = buyers.reduce((s, c) => s + c.spentCop, 0);
  const orders = buyers.reduce((s, c) => s + c.paidOrders, 0);
  return {
    customers: customers.filter((c) => !c.deleted).length,
    buyers: buyers.length,
    repeat: buyers.filter((c) => c.paidOrders >= 2).length,
    revenueCop: revenue,
    avgTicketCop: orders ? Math.round(revenue / orders) : 0,
    repeatRatePct: buyers.length ? Math.round((buyers.filter((c) => c.paidOrders >= 2).length / buyers.length) * 100) : 0,
  };
}
