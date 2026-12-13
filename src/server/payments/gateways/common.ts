import "server-only";
import { CURRENCY_EXPONENT, type CurrencyCode } from "../../domain/money.ts";

// Utilidades comunes de las pasarelas reales. Las claves viven solo en variables de entorno del
// servidor; nunca se envían al navegador ni se escriben en el código.

export class GatewayError extends Error {
  constructor(public gateway: string, public code: string, message: string, public httpStatus?: number) {
    super(message);
  }
}

/** Unidades mínimas de Dussets (COP sin decimales) -> unidad mayor que piden Mercado Pago y dLocal Go. */
export function toMajor(minor: number, currency: CurrencyCode): number {
  return minor / 10 ** CURRENCY_EXPONENT[currency];
}

/** Unidad mayor de una pasarela -> unidades mínimas de Dussets, redondeando al entero. */
export function fromMajor(major: number, currency: CurrencyCode): number {
  return Math.round(major * 10 ** CURRENCY_EXPONENT[currency]);
}

/** Centavos (Wompi siempre cobra en centavos de peso) <-> unidades mínimas de Dussets. */
export function toCentavos(minor: number, currency: CurrencyCode): number {
  return minor * 10 ** (2 - CURRENCY_EXPONENT[currency]);
}
export function fromCentavos(centavos: number, currency: CurrencyCode): number {
  return Math.round(centavos / 10 ** (2 - CURRENCY_EXPONENT[currency]));
}

/**
 * URL pública de la tienda para notificaciones y retornos. Las pasarelas no pueden notificar a
 * localhost: en desarrollo usa un túnel (cloudflared/ngrok) y ponlo en PUBLIC_URL.
 */
export function publicUrl(fallbackOrigin: string): string {
  return (process.env.PUBLIC_URL || fallbackOrigin).replace(/\/+$/, "");
}

export { safeEqualHex } from "./signatures.ts";

/** Petición JSON con tiempo límite. Lanza GatewayError con el estado HTTP; nunca registra el cuerpo. */
export async function gatewayFetch<T>(gateway: string, url: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, signal: AbortSignal.timeout(init.timeoutMs ?? 10_000), cache: "no-store" });
  } catch (e) {
    throw new GatewayError(gateway, (e as Error).name === "TimeoutError" ? "timeout" : "network", `${gateway} no respondió`);
  }
  const text = await res.text();
  if (!res.ok) {
    // Solo metadatos: el cuerpo de error puede traer datos del pagador.
    throw new GatewayError(gateway, `http_${res.status}`, `${gateway} respondió ${res.status}`, res.status);
  }
  try {
    return (text ? JSON.parse(text) : {}) as T;
  } catch {
    throw new GatewayError(gateway, "bad_json", `${gateway} devolvió una respuesta inválida`);
  }
}

/** Guardia de tamaño para webhooks (las notificaciones reales pesan pocos KB). */
export const MAX_WEBHOOK_BYTES = 256 * 1024;
