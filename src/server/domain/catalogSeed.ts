// Datos iniciales del catálogo. Los precios de Colombia son los que entregó Dussets Store,
// sin descuentos. El resto de países no tiene precio hasta que Dussets lo publique desde /admin:
// no se inventan tasas de cambio.

import type { CurrencyCode } from "./money.ts";

export type CountryCode = "CO" | "MX" | "PE" | "AR" | "CL" | "BR" | "GL";
export type DeliveryMethodId = "group" | "gamepass";
/** Pasarelas reales (Wompi, Mercado Pago, dLocal Go) y métodos de la demostración (proveedor de prueba). */
export type PaymentMethodId = "wompi" | "mercadopago" | "dlocalgo" | "dlocalgo_cash" | "dlocalgo_card" | "transferencia" | "nequi" | "bancolombia" | "binance" | "paypal";
export const PAYMENT_METHOD_IDS = ["wompi", "mercadopago", "dlocalgo", "dlocalgo_cash", "dlocalgo_card", "transferencia", "nequi", "bancolombia", "binance", "paypal"] as const;
/** Métodos que solo existen en la demostración: los atiende el proveedor de prueba. Binance lo atiende el pago manual. */
export const DEMO_METHOD_IDS: readonly PaymentMethodId[] = ["nequi", "bancolombia", "paypal"];

export interface Country {
  code: CountryCode;
  name: string;
  /** Monedas aceptadas; la primera es la que se muestra por defecto. */
  currencies: CurrencyCode[];
  flag: string;
}

export interface DeliveryMethod {
  id: DeliveryMethodId;
  name: string;
  short: string;
  /** Texto de plazo tal como lo entregó Dussets (referencia visual oficial). */
  timing: string;
  enabled: boolean;
}

export interface PaymentMethod {
  id: PaymentMethodId;
  name: string;
  /** Países donde aparece. */
  countries: CountryCode[];
  currencies: CurrencyCode[];
  /** true solo cuando existe contrato e integración real. Hoy todo es simulado. */
  live: boolean;
  enabled: boolean;
}

export interface RegionalPrice {
  amount: number; // Robux
  method: DeliveryMethodId;
  currency: CurrencyCode;
  priceMinor: number;
  available: boolean;
}

export const PACKAGE_AMOUNTS = [200, 400, 500, 1000, 2000, 4000, 10000] as const;

export const COUNTRIES: Country[] = [
  { code: "CO", name: "Colombia", currencies: ["COP"], flag: "co" },
  { code: "MX", name: "México", currencies: ["MXN"], flag: "mx" },
  { code: "PE", name: "Perú", currencies: ["PEN"], flag: "pe" },
  { code: "AR", name: "Argentina", currencies: ["ARS"], flag: "ar" },
  { code: "CL", name: "Chile", currencies: ["CLP"], flag: "cl" },
  { code: "BR", name: "Brasil", currencies: ["BRL"], flag: "br" },
  { code: "GL", name: "Global", currencies: ["USD", "USDT"], flag: "gl" },
];

/**
 * Monedas que ve el cliente (decisión de Dussets, 28/12/2026). Las demás siguen en la base con sus precios,
 * para los pedidos viejos y por si se quieren volver a mostrar: basta con agregarlas aquí.
 */
export const VISIBLE_CURRENCIES: readonly CurrencyCode[] = ["COP", "MXN", "ARS", "USDT"];

/** Países con al menos una moneda visible, y solo con esas monedas. */
export function visibleCountries(countries: readonly Country[]): Country[] {
  return countries
    .map((c) => ({ ...c, currencies: c.currencies.filter((x) => VISIBLE_CURRENCIES.includes(x)) }))
    .filter((c) => c.currencies.length > 0);
}

/** Quien tenía guardada una moneda que ya no se muestra pasa a USDT, que se puede pagar desde cualquier país. */
export function visibleCurrency(c: CurrencyCode): CurrencyCode {
  return VISIBLE_CURRENCIES.includes(c) ? c : "USDT";
}

export const DELIVERY_METHODS: DeliveryMethod[] = [
  { id: "group", name: "Robux por Grupo", short: "Grupo", timing: "Requiere 14 días en el grupo", enabled: true },
  { id: "gamepass", name: "Robux por Gamepass", short: "Gamepass", timing: "Roblox los muestra como pendientes 5 días", enabled: true },
];

export const PAYMENT_METHODS: PaymentMethod[] = [
  { id: "wompi", name: "Wompi · Nequi, PSE, Bancolombia o tarjeta", countries: ["CO"], currencies: ["COP"], live: true, enabled: false },
  { id: "mercadopago", name: "Mercado Pago · PSE, tarjeta o Efecty", countries: ["CO"], currencies: ["COP"], live: true, enabled: false },
  { id: "transferencia", name: "Transferencia directa · Nequi o Bancolombia, sin comisión", countries: ["CO"], currencies: ["COP"], live: true, enabled: true },
  { id: "dlocalgo", name: "Transferencia bancaria · PSE, SPEI, Pix o tu banco", countries: ["CO", "MX", "PE", "AR", "CL", "BR"], currencies: ["COP", "MXN", "PEN", "ARS", "CLP", "BRL"], live: true, enabled: false },
  // La tarjeta es la que puede traer contracargos: pide firma y limita a clientes nuevos (domain/paymentRisk.ts).
  { id: "dlocalgo_cash", name: "Efectivo · Efecty, OXXO, PagoEfectivo y más", countries: ["CO", "MX", "PE", "AR", "CL", "BR"], currencies: ["COP", "MXN", "PEN", "ARS", "CLP", "BRL"], live: true, enabled: false },
  // Perú sin tarjeta por ahora: dLocal Go no deja activar 3D Secure allí.
  { id: "dlocalgo_card", name: "Tarjeta de crédito o débito", countries: ["CO", "MX", "AR", "CL", "BR"], currencies: ["COP", "MXN", "ARS", "CLP", "BRL"], live: true, enabled: false },
  { id: "nequi", name: "Nequi", countries: ["CO"], currencies: ["COP"], live: false, enabled: true },
  { id: "bancolombia", name: "Bancolombia", countries: ["CO"], currencies: ["COP"], live: false, enabled: true },
  { id: "binance", name: "Binance Pay · USDT, sin comisión", countries: ["CO", "MX", "PE", "AR", "CL", "BR", "GL"], currencies: ["USDT"], live: true, enabled: true },
  { id: "paypal", name: "PayPal", countries: ["CO", "MX", "PE", "AR", "CL", "BR", "GL"], currencies: ["USD"], live: false, enabled: false },
];

const COP_GROUP: Record<number, number> = {
  200: 5000, 400: 10000, 500: 12500, 1000: 25000, 2000: 50000, 4000: 100000, 10000: 250000,
};
const COP_GAMEPASS: Record<number, number> = {
  200: 5400, 400: 10800, 500: 13500, 1000: 27000, 2000: 54000, 4000: 108000, 10000: 270000,
};

export function seedPrices(): RegionalPrice[] {
  const out: RegionalPrice[] = [];
  for (const amount of PACKAGE_AMOUNTS) {
    out.push({ amount, method: "group", currency: "COP", priceMinor: COP_GROUP[amount]!, available: true });
    out.push({ amount, method: "gamepass", currency: "COP", priceMinor: COP_GAMEPASS[amount]!, available: true });
  }
  return out;
}

/** Comisión del marketplace de Roblox sobre ventas de Gamepass (30 %), según la documentación pública de Roblox. */
export const ROBLOX_MARKETPLACE_FEE_PERCENT = 30;

/** Precio que debe tener el Gamepass para que, tras la comisión, lleguen `amount` Robux. */
export function gamepassListPrice(amount: number): number {
  return Math.ceil((amount * 100) / (100 - ROBLOX_MARKETPLACE_FEE_PERCENT));
}
