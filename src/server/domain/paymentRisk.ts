// Protección contra contracargos: qué medios los permiten, qué se firma y los límites de los clientes nuevos.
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

/** Cambia el identificador si cambia el texto: cada firma guarda la versión y el texto exacto que se aceptó. */
export const SIGNATURE_VERSION = "2026-12-22";
export const SIGNATURE_STATEMENTS = [
  "Soy el titular de este medio de pago o tengo permiso del titular para usarlo.",
  "Revisé los productos, el total y la cuenta de Roblox que los recibe, y son correctos.",
  "Pido que la entrega empiece en cuanto se confirme el pago. Entiendo que, una vez entregado, no aplica el retracto por ser un bien digital.",
  "Si algo sale mal, escribiré primero a Dussets Store para resolverlo. Conservo todos mis derechos como consumidor.",
] as const;

export const SIGNATURE_BOX = { width: 600, height: 200 } as const;
export type Stroke = Array<[number, number]>;
const MIN_INK = 150;
export const MAX_SIGNATURE_POINTS = 3_000;

export function inkLength(strokes: Stroke[]): number {
  let n = 0;
  for (const s of strokes) for (let i = 1; i < s.length; i++) n += Math.hypot(s[i]![0] - s[i - 1]![0], s[i]![1] - s[i - 1]![1]);
  return n;
}
/** Un punto o una raya mínima no es una firma. */
export const isDrawnSignature = (strokes: Stroke[]): boolean => inkLength(strokes) >= MIN_INK;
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
