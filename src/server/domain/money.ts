// Dinero en unidades mínimas enteras. Nunca se calcula un importe con decimales en coma flotante.

export type CurrencyCode = "COP" | "MXN" | "PEN" | "ARS" | "CLP" | "BRL" | "USD" | "USDT";

/** Cuántos decimales usa cada moneda en la tienda (COP se cobra en pesos enteros). */
export const CURRENCY_EXPONENT: Record<CurrencyCode, number> = {
  COP: 0,
  CLP: 0,
  MXN: 2,
  PEN: 2,
  ARS: 2,
  BRL: 2,
  USD: 2,
  USDT: 2,
};

export const CURRENCY_LOCALE: Record<CurrencyCode, string> = {
  COP: "es-CO",
  CLP: "es-CL",
  MXN: "es-MX",
  PEN: "es-PE",
  ARS: "es-AR",
  BRL: "pt-BR",
  USD: "en-US",
  USDT: "en-US",
};

export function isCurrencyCode(value: unknown): value is CurrencyCode {
  return typeof value === "string" && value in CURRENCY_EXPONENT;
}

/** Formatea un importe en unidades mínimas con Intl.NumberFormat. USDT no es ISO 4217: se escribe aparte. */
export function formatMoney(minor: number, currency: CurrencyCode): string {
  if (!Number.isSafeInteger(minor)) throw new Error("El importe debe ser un entero seguro");
  const exp = CURRENCY_EXPONENT[currency];
  const major = minor / 10 ** exp;
  if (currency === "USDT") {
    const n = new Intl.NumberFormat("en-US", { minimumFractionDigits: exp, maximumFractionDigits: exp }).format(major);
    return `${n} USDT`;
  }
  const s = new Intl.NumberFormat(CURRENCY_LOCALE[currency], {
    style: "currency",
    currency,
    currencyDisplay: "narrowSymbol",
    minimumFractionDigits: exp,
    maximumFractionDigits: exp,
  }).format(major);
  // Normaliza espacios duros para que el texto no se parta de forma rara.
  return s.replace(/ /g, " ");
}

/** Multiplica un precio unitario entero por una cantidad entera, comprobando desbordes. */
export function multiplyMinor(unitMinor: number, quantity: number): number {
  if (!Number.isSafeInteger(unitMinor) || !Number.isSafeInteger(quantity)) {
    throw new Error("Valores no enteros");
  }
  const total = unitMinor * quantity;
  if (!Number.isSafeInteger(total)) throw new Error("Importe fuera de rango");
  return total;
}

export function formatRobux(amount: number): string {
  return new Intl.NumberFormat("es-CO").format(amount);
}
