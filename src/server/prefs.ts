import "server-only";
import { cookies } from "next/headers";
import { parseCurrency } from "./catalog.ts";
import { visibleCurrency } from "./domain/catalogSeed.ts";
import type { CurrencyCode } from "./domain/money.ts";

/** Moneda elegida por el cliente (cookie de preferencia). Por defecto COP. */
export async function requestCurrency(): Promise<CurrencyCode> {
  return visibleCurrency(parseCurrency((await cookies()).get("ds_currency")?.value));
}
