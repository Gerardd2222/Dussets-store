import "server-only";
import type { CurrencyCode } from "../domain/money.ts";
import type { CountryCode, PaymentMethodId } from "../domain/catalogSeed.ts";

// Contrato con cada pasarela de pagos. El catálogo y los estados del pedido no conocen a la
// pasarela: solo hablan con esta interfaz. Adaptadores: prueba (demo), Wompi, Mercado Pago, dLocal Go.

export interface ProviderMethod {
  method: PaymentMethodId;
  name: string;
  available: boolean;
  /** Motivo visible cuando no está disponible (moneda, país, credenciales). */
  reason?: string;
}

export interface CreatePaymentInput {
  attemptId: string;
  orderCode: string;
  amountMinor: number;
  currency: CurrencyCode;
  country: CountryCode;
  method: PaymentMethodId;
  description: string;
  payerEmail: string | null;
  expiresAt: string;
  /** Página de Dussets a la que vuelve el navegador. Volver NO confirma el pago. */
  returnUrl: string;
  /** Origen de la petición, para construir las URL de notificación si no hay PUBLIC_URL. */
  origin: string;
}

export type ProviderPaymentStatus = "pending" | "succeeded" | "failed" | "expired";

export interface ProviderEvent {
  /** Id único del evento: deduplica reintentos de la pasarela. */
  id: string;
  type: "payment.succeeded" | "payment.failed" | "payment.expired" | "payment.pending" | "refund.succeeded" | "refund.failed";
  /** Referencia de Dussets enviada a la pasarela (id del intento). */
  providerRef: string;
  /** Id del pago en la pasarela, para consultarlo y reembolsarlo. */
  externalId?: string;
  amountMinor: number;
  currency: string;
  refundId?: string;
  createdAt: string;
}

export interface AttemptRef {
  providerRef: string;
  externalId: string | null;
  amountMinor: number;
  currency: CurrencyCode;
}

export interface PaymentProvider {
  readonly id: string;
  /** false en el adaptador de prueba: la interfaz lo muestra como simulación. */
  readonly live: boolean;
  /** Métodos de pago que atiende este adaptador. */
  readonly methods: readonly PaymentMethodId[];
  /** true si las credenciales necesarias están en el entorno del servidor. */
  configured(): boolean;
  /** true si las credenciales son de producción (cobran dinero real). Las de prueba/sandbox devuelven false. */
  chargesRealMoney(): boolean;
  listMethods(ctx: { country: CountryCode; currency: CurrencyCode; amountMinor: number }): Promise<ProviderMethod[]>;
  quoteFees(method: PaymentMethodId, amountMinor: number, currency: CurrencyCode): Promise<{ feeMinor: number }>;
  createPayment(input: CreatePaymentInput): Promise<{ providerRef: string; redirectUrl: string; externalId?: string }>;
  /**
   * Verifica la notificación (firma, tamaño, antigüedad) y CONSULTA de nuevo el pago en la pasarela.
   * Devuelve los eventos ya normalizados, o null si la notificación no es auténtica.
   */
  handleWebhook(rawBody: string, headers: Headers): Promise<ProviderEvent[] | null>;
  refund(attempt: AttemptRef, reason: string, origin: string): Promise<{ refundId: string; status: "pending" | "succeeded" | "failed" }>;
}
