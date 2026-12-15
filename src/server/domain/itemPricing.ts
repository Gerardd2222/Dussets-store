// Precio de un ítem de juego en la moneda elegida, con la tarifa propia de Dussets.
// Base: el precio oficial del producto en Robux (Roblox) × el valor que Dussets cobra por Robux en esa moneda.
// Sin tarifa configurada para una moneda, no hay precio: no se inventa un tipo de cambio.

import type { CurrencyCode } from "./money.ts";

export interface ItemRate {
  /** Unidades mínimas por Robux (COP 25 = $25 por Robux). */
  minorPerRobux: number;
  /** Unidades mínimas por 1.000 Robux; tiene prioridad (permite 141,67 MXN por 1.000 sin decimales en el dinero). */
  minorPer1000?: number;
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
  const raw = rate.minorPer1000 ? (p.priceInRobux * rate.minorPer1000) / 1000 : p.priceInRobux * rate.minorPerRobux;
  if (!(raw > 0)) return null;
  const step = Math.max(1, rate.roundToMinor);
  return Math.ceil(raw / step) * step;
}

/** Redondeo hacia arriba por moneda para los ítems: COP a $50, CLP a $10, ARS a $1, MXN/PEN a 0,10, USD/USDT al centavo. */
export const ITEM_ROUNDING: Partial<Record<CurrencyCode, number>> = { COP: 50, CLP: 10, ARS: 100, MXN: 10, PEN: 10, BRL: 10, USD: 1, USDT: 1 };

/**
 * Tarifas efectivas: las fijadas en /admin y, para cada moneda sin tarifa propia, la misma que 1.000 Robux por
 * Grupo en esa moneda (en COP, 25.000 por 1.000 Robux). Así un ítem cuesta lo mismo en todas las monedas.
 */
export function effectiveItemRates(rates: ItemRates, groupPer1000: Partial<Record<CurrencyCode, number>>): ItemRates {
  const out: ItemRates = { ...rates };
  for (const [c, per1000] of Object.entries(groupPer1000) as Array<[CurrencyCode, number]>) {
    if (!out[c] && per1000 > 0) out[c] = { minorPerRobux: 0, minorPer1000: per1000, roundToMinor: ITEM_ROUNDING[c] ?? 1 };
  }
  return out;
}
