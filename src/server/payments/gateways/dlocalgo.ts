import "server-only";
import type { AttemptRef, CreatePaymentInput, PaymentProvider, ProviderEvent, ProviderMethod } from "../provider.ts";
import { dlocalgoVerify } from "./signatures.ts";
import { fromMajor, gatewayFetch, GatewayError, MAX_WEBHOOK_BYTES, publicUrl, toMajor } from "./common.ts";
import { quoteConfiguredFee } from "./fees.ts";
import type { CurrencyCode } from "../../domain/money.ts";

// dLocal Go: checkout alojado. Escrito a partir de la documentación oficial (revisada el 2026-12-13):
//   https://docs.dlocalgo.com/integration-api/get-started/environments-and-api-keys
//     Sandbox https://api-sbx.dlocalgo.com · Live https://api.dlocalgo.com
//     Authorization: Bearer <API_KEY>:<SECRET_KEY>
//   https://docs.dlocalgo.com/integration-api/api-reference/payments/create-a-payment
//     POST /v1/payments {amount (unidad mayor), currency, country, order_id, description, success_url,
//     back_url, notification_url, expiration_type, expiration_value} -> {id, redirect_url}
//   https://docs.dlocalgo.com/integration-api/api-reference/payments/payment-statuses
//     PENDING · PAID · REJECTED · CANCELLED · EXPIRED
//   https://docs.dlocalgo.com/integration-api/get-started/notifications
//     POST a notification_url con {"payment_id": "..."} (o el id de un reembolso);
//     cabecera Authorization: "V2-HMAC-SHA256, Signature: <hex>",
//     firma = HMAC-SHA256(clave = SECRET_KEY, mensaje = API_KEY + cuerpo crudo)
//   https://docs.dlocalgo.com/integration-api/api-reference/refunds/create-a-refund
//     POST /v1/refunds {payment_id, amount?, notification_url} -> {id, status: PENDING|SUCCESS|REJECTED|CANCELLED}
//
// Variables (servidor): DLOCALGO_API_KEY, DLOCALGO_SECRET_KEY, DLOCALGO_ENV=sandbox|live (por defecto sandbox).
// Las claves están ligadas al sitio web declarado en la cuenta: usarlas en otro dominio bloquea la cuenta.

const apiKey = () => process.env.DLOCALGO_API_KEY ?? "";
const secretKey = () => process.env.DLOCALGO_SECRET_KEY ?? "";
const base = () => (process.env.DLOCALGO_ENV === "live" ? "https://api.dlocalgo.com" : "https://api-sbx.dlocalgo.com");
const auth = () => ({ authorization: `Bearer ${apiKey()}:${secretKey()}`, "content-type": "application/json" });



interface DlgPayment {
  id: string;
  amount: number;
  currency: string;
  status: "PENDING" | "PAID" | "REJECTED" | "CANCELLED" | "EXPIRED" | string;
  order_id: string;
}

interface DlgRefund {
  id: string;
  payment_id: string;
  amount: number;
  currency?: string;
  status: "PENDING" | "SUCCESS" | "REJECTED" | "CANCELLED" | string;
}

function paymentEvent(p: DlgPayment): ProviderEvent | null {
  const currency = p.currency as CurrencyCode;
  const b = { providerRef: p.order_id, externalId: p.id, amountMinor: fromMajor(p.amount, currency), currency: p.currency, createdAt: new Date().toISOString() };
  switch (p.status) {
    case "PAID":
      return { ...b, id: `dlg:${p.id}:PAID`, type: "payment.succeeded" };
    case "REJECTED":
    case "CANCELLED":
      return { ...b, id: `dlg:${p.id}:${p.status}`, type: "payment.failed" };
    case "EXPIRED":
      return { ...b, id: `dlg:${p.id}:EXPIRED`, type: "payment.expired" };
    default:
      return null;
  }
}

export const dlocalGoProvider: PaymentProvider = {
  id: "dlocalgo",
  live: true,
  methods: ["dlocalgo"],
  configured: () => !!(apiKey() && secretKey()),
  chargesRealMoney: () => process.env.DLOCALGO_ENV === "live",

  async listMethods(): Promise<ProviderMethod[]> {
    const name = "dLocal Go · tarjeta o transferencia";
    if (!this.configured()) return [{ method: "dlocalgo", name, available: false, reason: "Pasarela sin credenciales configuradas" }];
    return [{ method: "dlocalgo", name, available: true }];
  },

  quoteFees: (method, amountMinor) => quoteConfiguredFee(method, amountMinor),

  async createPayment(input: CreatePaymentInput) {
    if (!this.configured()) throw new GatewayError("dlocalgo", "not_configured", "dLocal Go no está configurado");
    const minutes = Math.max(5, Math.round((Date.parse(input.expiresAt) - Date.now()) / 60_000));
    const p = await gatewayFetch<{ id: string; redirect_url: string }>("dlocalgo", `${base()}/v1/payments`, {
      method: "POST",
      headers: auth(),
      body: JSON.stringify({
        amount: toMajor(input.amountMinor, input.currency),
        currency: input.currency,
        country: input.country === "GL" ? undefined : input.country,
        order_id: input.attemptId, // un order_id repetido devuelve error 5009: evita pagos duplicados
        description: input.description.slice(0, 100),
        success_url: input.returnUrl,
        back_url: input.returnUrl,
        notification_url: `${publicUrl(input.origin)}/api/webhooks/dlocalgo`,
        expiration_type: "MINUTES",
        expiration_value: minutes,
        payer: input.payerEmail ? { email: input.payerEmail } : undefined,
      }),
    });
    return { providerRef: input.attemptId, redirectUrl: p.redirect_url, externalId: p.id };
  },

  async handleWebhook(rawBody: string, headers: Headers): Promise<ProviderEvent[] | null> {
    if (Buffer.byteLength(rawBody) > MAX_WEBHOOK_BYTES || !this.configured()) return null;
    if (!dlocalgoVerify(headers.get("authorization"), rawBody, apiKey(), secretKey())) return null;
    let body: { payment_id?: string };
    try {
      body = JSON.parse(rawBody);
    } catch {
      return null;
    }
    const id = body.payment_id;
    if (!id || !/^[A-Za-z0-9_-]{1,64}$/.test(id)) return [];
    // El cuerpo solo trae el id: se consulta el objeto para conocer su estado real.
    if (/^REF/i.test(id)) {
      const r = await gatewayFetch<DlgRefund>("dlocalgo", `${base()}/v1/refunds/${encodeURIComponent(id)}`, { headers: auth() });
      const p = await gatewayFetch<DlgPayment>("dlocalgo", `${base()}/v1/payments/${encodeURIComponent(r.payment_id)}`, { headers: auth() });
      if (r.status !== "SUCCESS" && r.status !== "REJECTED" && r.status !== "CANCELLED") return [];
      const currency = p.currency as CurrencyCode;
      return [
        {
          id: `dlg:${r.id}:${r.status}`,
          type: r.status === "SUCCESS" ? "refund.succeeded" : "refund.failed",
          providerRef: p.order_id,
          externalId: p.id,
          refundId: r.id,
          amountMinor: fromMajor(p.amount, currency),
          currency: p.currency,
          createdAt: new Date().toISOString(),
        },
      ];
    }
    const p = await gatewayFetch<DlgPayment>("dlocalgo", `${base()}/v1/payments/${encodeURIComponent(id)}`, { headers: auth() });
    const ev = paymentEvent(p);
    return ev ? [ev] : [];
  },

  async refund(attempt: AttemptRef, _reason: string, origin: string) {
    if (!attempt.externalId) throw new GatewayError("dlocalgo", "no_payment_id", "Falta el id del pago en dLocal Go");
    const r = await gatewayFetch<DlgRefund>("dlocalgo", `${base()}/v1/refunds`, {
      method: "POST",
      headers: auth(),
      body: JSON.stringify({ payment_id: attempt.externalId, notification_url: `${publicUrl(origin)}/api/webhooks/dlocalgo` }),
    });
    return { refundId: r.id, status: r.status === "SUCCESS" ? ("succeeded" as const) : r.status === "PENDING" ? ("pending" as const) : ("failed" as const) };
  },
};
