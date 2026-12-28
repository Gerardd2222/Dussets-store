// Comisión de dLocal Go por país y medio, y cuánto cobrar para que a Dussets le llegue el precio completo.
// Fuente: lista oficial de tarifas (dlocalgo.com/wp-content/uploads/2024/09/pricinglist.pdf, leída el 2026-12-22).
// El impuesto local se aplica solo sobre la comisión. dLocal no publica su costo de cambio de moneda:
// se cubre con un colchón configurable en /admin → Ajustes.

import type { CountryCode } from "./catalogSeed.ts";
import type { CurrencyCode } from "./money.ts";

export type DlocalMethodId = "dlocalgo" | "dlocalgo_cash" | "dlocalgo_card";
export const DLOCAL_METHOD_IDS = ["dlocalgo", "dlocalgo_cash", "dlocalgo_card"] as const;

interface Rate {
  /** Nombre que ve el cliente. */
  name: string;
  bps: number;
  /** Parte fija en centavos de dólar. */
  usdCents: number;
}
interface CountryRates {
  currency: CurrencyCode;
  taxBps: number;
  /** El total se sube al siguiente múltiplo de este valor (unidades mínimas): precios limpios y nunca de menos. */
  step: number;
  rates: Record<DlocalMethodId, Rate>;
}

const card = (bps: number, usdCents = 0): Rate => ({ name: "Tarjeta de crédito o débito", bps, usdCents });

export const DLOCAL_RATES: Partial<Record<CountryCode, CountryRates>> = {
  CO: { currency: "COP", taxBps: 1900, step: 100, rates: { dlocalgo: { name: "PSE · transferencia bancaria", bps: 199, usdCents: 20 }, dlocalgo_cash: { name: "Efectivo · Efecty", bps: 199, usdCents: 20 }, dlocalgo_card: card(199, 20) } },
  MX: { currency: "MXN", taxBps: 1600, step: 100, rates: { dlocalgo: { name: "SPEI · transferencia bancaria", bps: 249, usdCents: 20 }, dlocalgo_cash: { name: "Efectivo · OXXO", bps: 299, usdCents: 20 }, dlocalgo_card: card(249, 20) } },
  PE: { currency: "PEN", taxBps: 1800, step: 50, rates: { dlocalgo: { name: "Transferencia bancaria", bps: 299, usdCents: 0 }, dlocalgo_cash: { name: "Efectivo · PagoEfectivo", bps: 299, usdCents: 99 }, dlocalgo_card: card(299) } },
  AR: { currency: "ARS", taxBps: 2100, step: 10_000, rates: { dlocalgo: { name: "Transferencia bancaria", bps: 199, usdCents: 0 }, dlocalgo_cash: { name: "Efectivo · Pago Fácil o Rapipago", bps: 299, usdCents: 0 }, dlocalgo_card: card(349) } },
  CL: { currency: "CLP", taxBps: 1900, step: 100, rates: { dlocalgo: { name: "Webpay", bps: 299, usdCents: 0 }, dlocalgo_cash: { name: "Efectivo · Servipag o Sencillito", bps: 299, usdCents: 0 }, dlocalgo_card: card(299) } },
  BR: { currency: "BRL", taxBps: 1800, step: 50, rates: { dlocalgo: { name: "Pix", bps: 99, usdCents: 0 }, dlocalgo_cash: { name: "Boleto Bancário", bps: 0, usdCents: 50 }, dlocalgo_card: card(299) } },
};

export const isDlocalMethod = (m: string): m is DlocalMethodId => (DLOCAL_METHOD_IDS as readonly string[]).includes(m);

/** Valor de `payment_type` en la API. PSE, Pix, SPEI y Webpay figuran como transferencia; OXXO, Efecty… como voucher. */
export const DLOCAL_PAYMENT_TYPE: Record<DlocalMethodId, string> = {
  dlocalgo: "BANK_TRANSFER",
  dlocalgo_cash: "VOUCHER",
  dlocalgo_card: "CREDIT_CARD, DEBIT_CARD",
};

/** País que cobra en esa moneda (los seis usan monedas distintas). */
export function dlocalCountryOf(currency: CurrencyCode): CountryCode | null {
  return (Object.entries(DLOCAL_RATES).find(([, r]) => r.currency === currency)?.[0] as CountryCode | undefined) ?? null;
}

/** Nombre del medio en el país de esa moneda («PSE» en Colombia, «Pix» en Brasil); si no es de dLocal Go, el general. */
export function localMethodName(id: string, name: string, currency: CurrencyCode): string {
  const country = isDlocalMethod(id) ? dlocalCountryOf(currency) : null;
  return country ? DLOCAL_RATES[country]!.rates[id as DlocalMethodId].name : name;
}

export interface DlocalFeeOptions {
  /** Unidades mínimas de la moneda que vale 1 dólar. */
  minorPerUsd: number;
  /** Colchón por cambio de moneda, en puntos básicos. No aplica en Colombia (se cobra y se recibe en pesos). */
  fxBps?: number;
}

/** Lo que se queda dLocal Go de un cobro de `totalMinor` (comisión + impuesto + colchón de cambio). */
export function dlocalCost(method: DlocalMethodId, totalMinor: number, currency: CurrencyCode, o: DlocalFeeOptions): number {
  const c = DLOCAL_RATES[dlocalCountryOf(currency)!];
  if (!c) throw new RangeError(`dLocal Go no cobra en ${currency}`);
  const r = c.rates[method];
  const fee = (totalMinor * r.bps) / 10_000 + (r.usdCents / 100) * o.minorPerUsd;
  const fx = currency === "COP" ? 0 : (totalMinor * (o.fxBps ?? 0)) / 10_000;
  return Math.ceil(fee * (1 + c.taxBps / 10_000) + fx);
}

/** Cargo que hay que sumar para recibir `baseMinor` completo, con el total redondeado hacia arriba a un número limpio. */
export function dlocalCharge(method: DlocalMethodId, baseMinor: number, currency: CurrencyCode, o: DlocalFeeOptions): number {
  if (baseMinor <= 0) return 0;
  const c = DLOCAL_RATES[dlocalCountryOf(currency)!];
  if (!c) throw new RangeError(`dLocal Go no cobra en ${currency}`);
  const r = c.rates[method];
  const tax = 1 + c.taxBps / 10_000;
  const share = (r.bps / 10_000) * tax + (currency === "COP" ? 0 : (o.fxBps ?? 0) / 10_000);
  const total = (baseMinor + (r.usdCents / 100) * o.minorPerUsd * tax) / (1 - share);
  let rounded = Math.ceil(total / c.step) * c.step;
  // La comisión se redondea a la unidad: si por eso faltara algo, sube un escalón más.
  if (rounded - dlocalCost(method, rounded, currency, o) < baseMinor) rounded += c.step;
  return rounded - baseMinor;
}
