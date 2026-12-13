import "server-only";
import type { AttemptRef, CreatePaymentInput, PaymentProvider, ProviderEvent, ProviderMethod } from "../provider.ts";
import { wompiEventChecksum, wompiIntegritySignature, type WompiEvent } from "./signatures.ts";
import { fromCentavos, gatewayFetch, GatewayError, MAX_WEBHOOK_BYTES, publicUrl, safeEqualHex, toCentavos } from "./common.ts";
import { quoteConfiguredFee } from "./fees.ts";
import type { CurrencyCode } from "../../domain/money.ts";

// Wompi (Bancolombia), Colombia, solo COP: tarjeta, PSE, Nequi, botón y transferencia Bancolombia, Efecty.
// Patrón de PagoKit (templates/wompi): Web Checkout alojado, firma de integridad calculada en el servidor,
// eventos con checksum SHA-256 dentro del cuerpo (properties + timestamp + secreto de eventos).
//
// Variables (servidor):
//   WOMPI_PUBLIC_KEY        pub_test_… / pub_prod_…
//   WOMPI_PRIVATE_KEY       prv_test_… / prv_prod_…   (solo servidor)
//   WOMPI_INTEGRITY_SECRET  Configuración → Secreto de integridad
//   WOMPI_EVENTS_SECRET     Eventos → Secreto de eventos
// URL de eventos a registrar en el panel: <PUBLIC_URL>/api/webhooks/wompi

const env = () => ({
  pub: process.env.WOMPI_PUBLIC_KEY ?? "",
  prv: process.env.WOMPI_PRIVATE_KEY ?? "",
  integrity: process.env.WOMPI_INTEGRITY_SECRET ?? "",
  events: process.env.WOMPI_EVENTS_SECRET ?? "",
});

const apiBase = () => (env().prv.startsWith("prv_prod_") ? "https://production.wompi.co/v1" : "https://sandbox.wompi.co/v1");
const TOLERANCE_SEC = 600;


interface WompiTransaction {
  id: string;
  status: "APPROVED" | "PENDING" | "DECLINED" | "VOIDED" | "ERROR" | string;
  amount_in_cents: number;
  currency: string;
  reference: string;
  payment_method_type?: string;
}



function toEvent(tx: WompiTransaction): ProviderEvent | null {
  const currency = tx.currency as CurrencyCode;
  const base = { providerRef: tx.reference, externalId: tx.id, amountMinor: fromCentavos(tx.amount_in_cents, currency), currency: tx.currency, createdAt: new Date().toISOString() };
  switch (tx.status) {
    case "APPROVED":
      return { ...base, id: `wompi:${tx.id}:APPROVED`, type: "payment.succeeded" };
    case "DECLINED":
    case "ERROR":
      return { ...base, id: `wompi:${tx.id}:${tx.status}`, type: "payment.failed" };
    case "VOIDED":
      // Anulación hecha desde el panel de Wompi: es el reembolso de ese pago.
      return { ...base, id: `wompi:${tx.id}:VOIDED`, type: "refund.succeeded", refundId: `wompi-void:${tx.id}` };
    default:
      return null; // PENDING: aún sin resultado (Nequi, PSE y efectivo pueden tardar)
  }
}

export const wompiProvider: PaymentProvider = {
  id: "wompi",
  live: true,
  methods: ["wompi"],
  chargesRealMoney: () => env().prv.startsWith("prv_prod_") || env().pub.startsWith("pub_prod_"),

  configured() {
    const e = env();
    return !!(e.pub && e.prv && e.integrity && e.events);
  },

  async listMethods({ currency }): Promise<ProviderMethod[]> {
    const name = "Wompi · Nequi, PSE, Bancolombia o tarjeta";
    if (!this.configured()) return [{ method: "wompi", name, available: false, reason: "Pasarela sin credenciales configuradas" }];
    if (currency !== "COP") return [{ method: "wompi", name, available: false, reason: "Wompi solo cobra en pesos colombianos (COP)" }];
    return [{ method: "wompi", name, available: true }];
  },

  quoteFees: (method, amountMinor) => quoteConfiguredFee(method, amountMinor),

  async createPayment(input: CreatePaymentInput) {
    if (!this.configured()) throw new GatewayError("wompi", "not_configured", "Wompi no está configurado");
    if (input.currency !== "COP") throw new GatewayError("wompi", "currency", "Wompi solo cobra en COP");
    const e = env();
    const reference = input.attemptId; // único por intento: Wompi lo usa como token de idempotencia
    const amountInCents = toCentavos(input.amountMinor, input.currency);
    const expirationTime = new Date(input.expiresAt).toISOString();
    const url = new URL("https://checkout.wompi.co/p/");
    url.searchParams.set("public-key", e.pub);
    url.searchParams.set("currency", "COP");
    url.searchParams.set("amount-in-cents", String(amountInCents));
    url.searchParams.set("reference", reference);
    url.searchParams.set("expiration-time", expirationTime);
    url.searchParams.set("signature:integrity", wompiIntegritySignature(reference, amountInCents, "COP", e.integrity, expirationTime));
    url.searchParams.set("redirect-url", input.returnUrl);
    if (input.payerEmail) url.searchParams.set("customer-data:email", input.payerEmail);
    return { providerRef: reference, redirectUrl: url.toString() };
  },

  async handleWebhook(rawBody: string): Promise<ProviderEvent[] | null> {
    if (Buffer.byteLength(rawBody) > MAX_WEBHOOK_BYTES || !this.configured()) return null;
    let event: WompiEvent;
    try {
      event = JSON.parse(rawBody) as WompiEvent;
    } catch {
      return null;
    }
    const expected = wompiEventChecksum(event, env().events);
    if (!expected || !event.signature?.checksum || !safeEqualHex(expected, event.signature.checksum)) return null;
    if (Math.abs(Date.now() / 1000 - Number(event.timestamp)) > TOLERANCE_SEC) return null;
    if (event.event !== "transaction.updated" || !event.data.transaction?.id) return [];
    // Fuente de verdad: se vuelve a consultar la transacción con la llave privada.
    const fresh = await gatewayFetch<{ data: WompiTransaction }>("wompi", `${apiBase()}/transactions/${encodeURIComponent(event.data.transaction.id)}`, {
      headers: { authorization: `Bearer ${env().prv}` },
    });
    const ev = toEvent(fresh.data);
    return ev ? [ev] : [];
  },

  async refund(attempt: AttemptRef) {
    // Wompi gestiona las devoluciones desde su panel (anulación). Al anularse llega transaction.updated con
    // VOIDED y el pedido pasa a reembolsado. Aquí solo se deja el reembolso pendiente de esa confirmación.
    return { refundId: `wompi-void:${attempt.externalId ?? attempt.providerRef}`, status: "pending" as const };
  },
};
