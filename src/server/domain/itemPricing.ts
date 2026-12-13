// Precio de un ítem de juego en la moneda elegida, con la tarifa propia de Dussets.
// Base: el precio oficial del producto en Robux (Roblox) × el valor que Dussets cobra por Robux en esa moneda.
// Sin tarifa configurada para una moneda, no hay precio: no se inventa un tipo de cambio.

import type { CurrencyCode } from "./money.ts";

export interface ItemRate {
  /** Unidades mínimas por Robux (COP 25 = $25 por Robux). */
  minorPerRobux: number;
  /** Redondeo hacia arriba al múltiplo indicado (p. ej. 50 COP). 1 = sin redondeo. */
  roundToMinor: number;
}

export type ItemRates = Partial<Record<CurrencyCode, ItemRate>>;

export interface PriceInputs {
  priceInRobux: number | null;
  /** Precio fijado a mano en /admin para una moneda; tiene prioridad. */
  overrideMinor?: number | null;
}

export function itemPriceMinor(p: PriceInputs, currency: CurrencyCode, rates: ItemRates): number | null {
  if (p.overrideMinor != null) return Number.isSafeInteger(p.overrideMinor) && p.overrideMinor > 0 ? p.overrideMinor : null;
  const rate = rates[currency];
  if (!rate || p.priceInRobux == null || p.priceInRobux <= 0) return null;
  const raw = p.priceInRobux * rate.minorPerRobux;
  const step = Math.max(1, rate.roundToMinor);
  return Math.ceil(raw / step) * step;
}
