// Protección contra contracargos: qué medios los permiten, qué se acepta y los límites de los clientes nuevos.
// Módulo puro (lo usan el servidor, la página de pago y las pruebas).

import type { CountryCode, PaymentMethodId } from "./catalogSeed.ts";

/**
 * Medios que pueden terminar en un contracargo (tarjeta o billetera). Wompi y Mercado Pago mezclan tarjeta con
 * transferencia en la misma página, y en Chile el Webpay de dLocal Go también acepta tarjetas: se tratan igual.
 */
export function isRiskyMethod(method: PaymentMethodId, country: CountryCode): boolean {
  if (method === "dlocalgo") return country === "CL";
  return method === "dlocalgo_card" || method === "wompi" || method === "mercadopago" || method === "paypal";
}

/** Cambia el identificador si cambia el texto: cada pedido guarda la versión y el texto exacto que se aceptó. */
export const SIGNATURE_VERSION = "2026-12-24";
export const SIGNATURE_STATEMENTS = [
  "El medio de pago es mío o tengo permiso del titular, y revisé que el total y la cuenta de Roblox son correctos.",
  "Pido la entrega en cuanto se confirme el pago y acepto que, una vez entregado, no hay devolución por retracto por ser un bien digital. Conservo mis demás derechos como consumidor.",
] as const;

/** Trazo de los comprobantes firmados a mano (hasta el 24/12/2026): ya no se piden, pero se siguen mostrando. */
export const SIGNATURE_BOX = { width: 600, height: 200 } as const;
export type Stroke = Array<[number, number]>;
/** Nombre y apellido. */
export const isFullName = (name: string): boolean => name.trim().split(/\s+/).filter((w) => /\p{L}{2,}/u.test(w)).length >= 2;

export const strokePath = (s: Stroke): string => s.map(([x, y], i) => `${i ? "L" : "M"}${x} ${y}`).join(" ");

/** Pedidos entregados y sin contracargo que hacen falta para quitar el límite. */
export const TRUSTED_AFTER = 2;

export interface NewCustomerLimit {
  /** Pedidos entregados sin contracargo. */
  completed: number;
  /** Lo ya pedido con estos medios en las últimas 24 horas, en Robux. */
  used: number;
  /** Este pedido, en Robux. */
  value: number;
  max: number;
}
/** Motivo por el que un cliente nuevo no puede usar un medio con riesgo, o null. */
export function newCustomerBlock(l: NewCustomerLimit): string | null {
  if (l.completed >= TRUSTED_AFTER || l.used + l.value <= l.max) return null;
  return `Tus primeras ${TRUSTED_AFTER} compras con este medio son de hasta ${l.max.toLocaleString("es-CO")} Robux al día. Para pagar más, usa otro medio.`;
}
