import Link from "next/link";
import { OVERALL_LABEL, type OverallStatus } from "@/server/domain/lifecycle";
import type { PublicOrderV2 } from "@/server/checkout";
import { Money } from "@/components/ui/Money";

const TONE: Record<OverallStatus, "ok" | "warn" | "bad" | "info"> = {
  awaiting_payment: "warn",
  payment_failed: "bad",
  payment_expired: "bad",
  requires_action: "warn",
  queued: "info",
  in_progress: "info",
  delivered: "ok",
  partially_delivered: "info",
  refund_pending: "info",
  refunded: "info",
  cancelled: "bad",
};

export function StatusBadge({ status, review = false }: { status: OverallStatus; review?: boolean }) {
  // Transferencia directa avisada por el cliente: ya no "falta su pago", está en revisión.
  if (review && status === "awaiting_payment") return <span className="sbadge sbadge--info">Pago en revisión</span>;
  return <span className={`sbadge sbadge--${TONE[status]}`}>{OVERALL_LABEL[status]}</span>;
}

export function nextAction(o: PublicOrderV2): string {
  switch (o.status) {
    case "awaiting_payment": return o.transferInReview ? "Transferencia en revisión" : "Completa el pago";
    case "payment_failed":
    case "payment_expired": return "Reintenta el pago (mismo pedido)";
    case "requires_action": return "Revisa lo que falta";
    case "queued": return "Esperando entrega";
    case "in_progress": return "En entrega";
    case "partially_delivered": return "Falta parte de la entrega";
    case "delivered": return o.reviewed ? "Entregado" : "Deja tu reseña";
    case "refund_pending": return "Reembolso en curso";
    default: return "—";
  }
}

export function OrderRow({ o }: { o: PublicOrderV2 }) {
  return (
    <Link href={`/cuenta/pedidos/${o.code}`} className="orow">
      <span className="orow__main">
        <strong>{o.code}</strong>
        <small className="muted">{new Date(o.createdAt).toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric" })} · {o.lines.length === 1 ? o.lines[0]!.name : `${o.lines.length} productos`}</small>
      </span>
      <StatusBadge status={o.status} review={o.transferInReview} />
      <span className="orow__next muted">{nextAction(o)}</span>
      <strong className="orow__total"><Money minor={o.accepted.totalMinor} currency={o.currency} /></strong>
    </Link>
  );
}
