import "server-only";
import { readDb } from "../../store.ts";
import type { PaymentMethodId } from "../../domain/catalogSeed.ts";

/**
 * Cargo que Dussets traslada al comprador por usar un método. Configurable en /admin (por defecto 0:
 * Dussets asume la comisión). La comisión real la cobra la pasarela al comercio, aparte.
 */
export async function quoteConfiguredFee(method: PaymentMethodId, amountMinor: number): Promise<{ feeMinor: number }> {
  const db = await readDb();
  const f = db.settings.paymentFees[method] ?? { bps: 0, fixedMinor: 0 };
  return { feeMinor: Math.ceil((amountMinor * f.bps) / 10_000) + f.fixedMinor };
}
