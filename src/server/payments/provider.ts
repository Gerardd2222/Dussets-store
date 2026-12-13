import "server-only";
import type { CurrencyCode } from "../domain/money.ts";
import type { CountryCode, PaymentMethodId } from "../domain/catalogSeed.ts";

// Contrato con el proveedor de pagos. La pasarela real se elige en la siguiente fase:
// se implementa esta interfaz en un adaptador nuevo y se selecciona con PAYMENT_PROVIDER.
// El catálogo y los estados del pedido no conocen al proveedor: solo hablan con esta interfaz.

export interface ProviderMethod {
  method: PaymentMethodId;
  name: string;
  available: boolean;
  /** Motivo visible cuando no está disponible (moneda, país, monto). */
  reason?: string;
}

export interface CreatePaymentInput {
  attemptId: string;
  orderCode: string;
  amountMinor: number;
  currency: CurrencyCode;
  method: PaymentMethodId;
  expiresAt: string;
  /** Página de Dussets a la que vuelve el navegador. Volver NO confirma el pago. */
  returnUrl: string;
}

export type ProviderPaymentStatus = "pending" | "succeeded" | "failed" | "expired";

export interface ProviderEvent {
  id: string;
  type: "payment.succeeded" | "payment.failed" | "payment.expired" | "refund.succeeded" | "refund.failed";
  providerRef: string;
  amountMinor: number;
  currency: string;
  refundId?: string;
  createdAt: string;
}

export interface PaymentProvider {
  readonly id: string;
  /** false en el adaptador de prueba: la interfaz lo muestra como simulación. */
  readonly live: boolean;
  listMethods(ctx: { country: CountryCode; currency: CurrencyCode; amountMinor: number }): Promise<ProviderMethod[]>;
  quoteFees(method: PaymentMethodId, amountMinor: number, currency: CurrencyCode): Promise<{ feeMinor: number }>;
  createPayment(input: CreatePaymentInput): Promise<{ providerRef: string; redirectUrl: string }>;
  getPaymentStatus(providerRef: string): Promise<{ status: ProviderPaymentStatus; amountMinor: number; currency: string } | null>;
  /** Verifica firma y antigüedad. Devuelve el evento solo si es auténtico. */
  verifyWebhook(rawBody: string, headers: Headers): Promise<ProviderEvent | null>;
  refund(providerRef: string, amountMinor: number, reason: string): Promise<{ refundId: string; status: "pending" | "succeeded" | "failed" }>;
}
