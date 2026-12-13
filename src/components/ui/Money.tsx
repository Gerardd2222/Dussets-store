import { formatMoney, type CurrencyCode } from "@/server/domain/money";

/** Importe formateado con Intl según la moneda. `null` muestra que no hay precio, nunca un cero. */
export function Money({ minor, currency, fallback = "Sin precio en tu moneda" }: { minor: number | null | undefined; currency: CurrencyCode; fallback?: string }) {
  if (minor == null) return <span className="money money--none">{fallback}</span>;
  return <span className="money">{formatMoney(minor, currency)}</span>;
}

export const money = (minor: number, currency: CurrencyCode) => formatMoney(minor, currency);
