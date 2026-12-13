// Estados separados de pago y de entrega. "Pagado" no significa "entregado".

export const PAYMENT_STATUSES = ["pending", "paid", "failed", "expired", "refund_pending", "refunded"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

const PAYMENT_NEXT: Record<PaymentStatus, readonly PaymentStatus[]> = {
  pending: ["paid", "failed", "expired"],
  // Un pago fallido o vencido puede volver a pendiente con un nuevo intento, sin crear otro pedido.
  failed: ["pending"],
  expired: ["pending"],
  paid: ["refund_pending"],
  refund_pending: ["refunded", "paid"],
  refunded: [],
};

export const FULFILLMENT_STATUSES = ["waiting_payment", "queued", "requires_action", "in_progress", "delivered", "failed", "cancelled"] as const;
export type FulfillmentStatus = (typeof FULFILLMENT_STATUSES)[number];

const FULFILLMENT_NEXT: Record<FulfillmentStatus, readonly FulfillmentStatus[]> = {
  waiting_payment: ["queued", "cancelled"],
  queued: ["in_progress", "requires_action", "cancelled"],
  requires_action: ["queued", "cancelled"],
  in_progress: ["delivered", "requires_action", "failed"],
  failed: ["queued", "cancelled"],
  delivered: [],
  cancelled: [],
};

export const ATTEMPT_STATUSES = ["created", "pending", "succeeded", "failed", "expired", "cancelled"] as const;
export type AttemptStatus = (typeof ATTEMPT_STATUSES)[number];

const ATTEMPT_NEXT: Record<AttemptStatus, readonly AttemptStatus[]> = {
  created: ["pending", "succeeded", "failed", "expired", "cancelled"],
  pending: ["succeeded", "failed", "expired", "cancelled"],
  succeeded: [],
  failed: [],
  expired: [],
  cancelled: [],
};

export const canPay = (from: PaymentStatus, to: PaymentStatus) => PAYMENT_NEXT[from].includes(to);
export const canFulfill = (from: FulfillmentStatus, to: FulfillmentStatus) => FULFILLMENT_NEXT[from].includes(to);
export const canAttempt = (from: AttemptStatus, to: AttemptStatus) => ATTEMPT_NEXT[from].includes(to);
export const nextFulfillment = (from: FulfillmentStatus) => FULFILLMENT_NEXT[from];

/** Orden de los eventos de un proveedor: un evento "más atrás" que el estado actual se ignora. */
const ATTEMPT_RANK: Record<AttemptStatus, number> = { created: 0, pending: 1, succeeded: 2, failed: 2, expired: 2, cancelled: 2 };
export const isStaleAttemptEvent = (current: AttemptStatus, incoming: AttemptStatus) =>
  ATTEMPT_RANK[incoming] < ATTEMPT_RANK[current] || (ATTEMPT_RANK[current] === 2 && current !== incoming);

export const PAYMENT_LABEL: Record<PaymentStatus, string> = {
  pending: "Pago pendiente",
  paid: "Pagado",
  failed: "Pago fallido",
  expired: "Pago vencido",
  refund_pending: "Reembolso en curso",
  refunded: "Reembolsado",
};

export const FULFILLMENT_LABEL: Record<FulfillmentStatus, string> = {
  waiting_payment: "Espera el pago",
  queued: "Entrega en cola",
  requires_action: "Requiere acción",
  in_progress: "En entrega",
  delivered: "Entregado",
  failed: "Entrega con problema",
  cancelled: "Cancelada",
};

export type OverallStatus =
  | "awaiting_payment"
  | "payment_failed"
  | "payment_expired"
  | "requires_action"
  | "queued"
  | "in_progress"
  | "delivered"
  | "partially_delivered"
  | "refund_pending"
  | "refunded"
  | "cancelled";

/** Estado que se muestra del pedido completo a partir del pago y de cada entrega. */
export function overallStatus(payment: PaymentStatus, lines: FulfillmentStatus[]): OverallStatus {
  if (payment === "refunded") return "refunded";
  if (payment === "refund_pending") return "refund_pending";
  if (payment === "failed") return "payment_failed";
  if (payment === "expired") return "payment_expired";
  if (payment === "pending") return lines.every((l) => l === "cancelled") ? "cancelled" : "awaiting_payment";
  const active = lines.filter((l) => l !== "cancelled");
  if (active.length === 0) return "cancelled";
  if (active.some((l) => l === "requires_action" || l === "failed")) return "requires_action";
  if (active.every((l) => l === "delivered")) return "delivered";
  if (active.some((l) => l === "delivered")) return "partially_delivered";
  if (active.some((l) => l === "in_progress")) return "in_progress";
  return "queued";
}

export const OVERALL_LABEL: Record<OverallStatus, string> = {
  awaiting_payment: "Falta tu pago",
  payment_failed: "El pago falló",
  payment_expired: "El pago venció",
  requires_action: "Requiere tu acción",
  queued: "Pagado · entrega en cola",
  in_progress: "En entrega",
  delivered: "Entregado",
  partially_delivered: "Entregado en parte",
  refund_pending: "Reembolso en curso",
  refunded: "Reembolsado",
  cancelled: "Cancelado",
};
