import "server-only";
import type { PaymentProvider, ProviderMethod } from "./provider.ts";
import { testProvider } from "./testProvider.ts";
import { wompiProvider } from "./gateways/wompi.ts";
import { mercadoPagoProvider } from "./gateways/mercadopago.ts";
import { dlocalGoProvider } from "./gateways/dlocalgo.ts";
import { manualTransferProvider } from "./manualTransfer.ts";
import type { CountryCode, PaymentMethodId } from "../domain/catalogSeed.ts";
import type { CurrencyCode } from "../domain/money.ts";
import { readDb } from "../store.ts";
import { commerceEnabled } from "../errors.ts";

/**
 * Las credenciales deben corresponder al modo de la tienda:
 * - demostración: solo de prueba, para no cobrar dinero real por un pedido que no se va a entregar;
 * - ventas reales: solo de producción, para que una tarjeta de prueba nunca pague un pedido que sí se entrega.
 */
export function canCharge(p: PaymentProvider): boolean {
  return p.configured() && commerceEnabled() === p.chargesRealMoney();
}

// Pasarelas disponibles. Cada método de pago lo atiende exactamente una.
export const PROVIDERS: PaymentProvider[] = [wompiProvider, mercadoPagoProvider, manualTransferProvider, dlocalGoProvider, testProvider];

export function providerById(id: string): PaymentProvider | null {
  return PROVIDERS.find((p) => p.id === id) ?? null;
}

export function providerForMethod(method: PaymentMethodId): PaymentProvider {
  const p = PROVIDERS.find((x) => x.methods.includes(method));
  if (!p) throw new Error(`Sin pasarela para ${method}`);
  return p;
}

/** Métodos que se ofrecen en una cotización: los de cada pasarela habilitada en /admin y válidos para el país. */
export async function listAllMethods(ctx: { country: CountryCode; currency: CurrencyCode; amountMinor: number }): Promise<ProviderMethod[]> {
  const db = await readDb();
  const out: ProviderMethod[] = [];
  for (const p of PROVIDERS) {
    // La pasarela de prueba solo aparece si no hay ninguna real configurada o en modo demostración.
    if (p.id === "test" && !p.configured()) continue;
    const blocked = p.configured() && !canCharge(p);
    for (const m of await p.listMethods(ctx)) {
      if (blocked) {
        out.push({ ...m, available: false, reason: commerceEnabled() ? "Este medio aún no está activo" : "Credenciales de producción bloqueadas en modo demostración" });
        continue;
      }
      const cfg = db.paymentMethods.find((x) => x.id === m.method);
      if (!cfg || !cfg.enabled) continue;
      if (!cfg.countries.includes(ctx.country)) {
        out.push({ ...m, available: false, reason: "No disponible en tu país" });
        continue;
      }
      out.push(m);
    }
  }
  // Primero los disponibles, y las pasarelas reales antes que las simuladas.
  return out.sort((a, b) => Number(b.available) - Number(a.available));
}

export function gatewayStatus() {
  return PROVIDERS.filter((p) => p.live).map((p) => ({ id: p.id, configured: p.configured(), realMoney: p.chargesRealMoney(), canCharge: canCharge(p) }));
}

/** Métodos que pueden cobrar ahora: los de pasarelas con credenciales (o los simulados en modo demostración). */
export function usableMethodIds(): Set<string> {
  return new Set(PROVIDERS.filter(canCharge).flatMap((p) => p.methods));
}
