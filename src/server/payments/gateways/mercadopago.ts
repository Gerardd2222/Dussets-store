import "server-only";
import type { AttemptRef, CreatePaymentInput, PaymentProvider, ProviderEvent, ProviderMethod } from "../provider.ts";
import { mpVerifySignature } from "./signatures.ts";
import { fromMajor, gatewayFetch, GatewayError, MAX_WEBHOOK_BYTES, publicUrl, toMajor } from "./common.ts";
import { quoteConfiguredFee } from "./fees.ts";
import type { CurrencyCode } from "../../domain/money.ts";

// Mercado Pago Colombia (COP): tarjeta, PSE, Efecty. Patrón de PagoKit (templates/mercadopago):
// Checkout Pro (página alojada) con external_reference = id del intento; webhook con x-signature
// HMAC-SHA256 sobre "id:<data.id>;request-id:<x-request-id>;ts:<ts>;" y consulta del pago por API.
//
// Variables (servidor):
//   MP_ACCESS_TOKEN     TEST-… / APP_USR-…   (solo servidor)
//   MP_WEBHOOK_SECRET   Tus integraciones → Webhooks → Clave secreta
// URL de notificaciones a registrar: <PUBLIC_URL>/api/webhooks/mercadopago (evento: Pagos)

const API = "https://api.mercadopago.com";
const token = () => process.env.MP_ACCESS_TOKEN ?? "";
const secret = () => process.env.MP_WEBHOOK_SECRET ?? "";
const auth = () => ({ authorization: `Bearer ${token()}`, "content-type": "application/json" });



interface MpPayment {
  id: number;
  status: "approved" | "pending" | "in_process" | "authorized" | "in_mediation" | "rejected" | "cancelled" | "refunded" | "charged_back" | string;
  transaction_amount: number;
  currency_id: string;
  external_reference: string | null;
}

function toEvent(p: MpPayment): ProviderEvent | null {
  if (!p.external_reference) return null;
  const currency = p.currency_id as CurrencyCode;
  const base = { providerRef: p.external_reference, externalId: String(p.id), amountMinor: fromMajor(p.transaction_amount, currency), currency: p.currency_id, createdAt: new Date().toISOString() };
  switch (p.status) {
    case "approved":
      return { ...base, id: `mp:${p.id}:approved`, type: "payment.succeeded" };
    case "rejected":
    case "cancelled":
      return { ...base, id: `mp:${p.id}:${p.status}`, type: "payment.failed" };
    case "refunded":
    case "charged_back":
      return { ...base, id: `mp:${p.id}:${p.status}`, type: "refund.succeeded", refundId: `mp-refund:${p.id}` };
    default:
      return null; // pending / in_process: sin resultado todavía
  }
}

export const mercadoPagoProvider: PaymentProvider = {
  id: "mercadopago",
  live: true,
  methods: ["mercadopago"],
  configured: () => !!(token() && secret()),
  // Las credenciales de prueba de MP empiezan por TEST-; las de producción por APP_USR-.
  chargesRealMoney: () => !token().startsWith("TEST-"),

  async listMethods({ currency }): Promise<ProviderMethod[]> {
    const name = "Mercado Pago · PSE, tarjeta o Efecty";
    if (!this.configured()) return [{ method: "mercadopago", name, available: false, reason: "Pasarela sin credenciales configuradas" }];
    if (currency !== "COP") return [{ method: "mercadopago", name, available: false, reason: "La cuenta de Colombia cobra en COP" }];
    return [{ method: "mercadopago", name, available: true }];
  },

  quoteFees: (method, amountMinor) => quoteConfiguredFee(method, amountMinor),

  async createPayment(input: CreatePaymentInput) {
    if (!this.configured()) throw new GatewayError("mercadopago", "not_configured", "Mercado Pago no está configurado");
    const base = publicUrl(input.origin);
    const pref = await gatewayFetch<{ id: string; init_point: string; sandbox_init_point?: string }>("mercadopago", `${API}/checkout/preferences`, {
      method: "POST",
      headers: { ...auth(), "x-idempotency-key": input.attemptId },
      body: JSON.stringify({
        items: [{ id: input.orderCode, title: input.description.slice(0, 250), quantity: 1, unit_price: toMajor(input.amountMinor, input.currency), currency_id: input.currency }],
        external_reference: input.attemptId,
        notification_url: `${base}/api/webhooks/mercadopago`,
        back_urls: { success: input.returnUrl, pending: input.returnUrl, failure: input.returnUrl },
        auto_return: "approved",
        expires: true,
        expiration_date_to: new Date(input.expiresAt).toISOString(),
        payer: input.payerEmail ? { email: input.payerEmail } : undefined,
        statement_descriptor: "DUSSETS",
      }),
    });
    const sandbox = token().startsWith("TEST-");
    return { providerRef: input.attemptId, redirectUrl: (sandbox && pref.sandbox_init_point) || pref.init_point };
  },

  async handleWebhook(rawBody: string, headers: Headers): Promise<ProviderEvent[] | null> {
    if (Buffer.byteLength(rawBody) > MAX_WEBHOOK_BYTES || !this.configured()) return null;
    let body: { type?: string; topic?: string; data?: { id?: string | number } };
    try {
      body = JSON.parse(rawBody);
    } catch {
      return null;
    }
    // El id firmado es el de la consulta (?data.id=) cuando existe; si no, el del cuerpo.
    const dataId = headers.get("x-ds-query-data-id") || (body.data?.id != null ? String(body.data.id) : null);
    if (!mpVerifySignature(headers.get("x-signature"), headers.get("x-request-id"), dataId, secret())) return null;
    if ((body.type ?? body.topic) !== "payment" || !dataId) return [];
    // Fuente de verdad: el pago consultado con el token del comercio, nunca el cuerpo de la notificación.
    const payment = await gatewayFetch<MpPayment>("mercadopago", `${API}/v1/payments/${encodeURIComponent(dataId)}`, { headers: auth() });
    const ev = toEvent(payment);
    return ev ? [ev] : [];
  },

  async refund(attempt: AttemptRef, _reason: string) {
    if (!attempt.externalId) throw new GatewayError("mercadopago", "no_payment_id", "Falta el id del pago en Mercado Pago");
    const r = await gatewayFetch<{ id: number; status: string }>("mercadopago", `${API}/v1/payments/${encodeURIComponent(attempt.externalId)}/refunds`, {
      method: "POST",
      headers: { ...auth(), "x-idempotency-key": `refund:${attempt.providerRef}` },
      body: JSON.stringify({}),
    });
    return { refundId: `mp-refund:${attempt.externalId}`, status: r.status === "approved" ? ("succeeded" as const) : ("pending" as const) };
  },
};
