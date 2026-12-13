// Cálculo de Robux: cantidad neta, precio bruto del pase y precio comercial. Solo enteros.
//
// Tres cifras distintas que nunca se mezclan:
//   1. netRobux: lo que recibe el cliente.
//   2. grossPassPrice: el precio que debe tener su pase en Roblox para que, tras el reparto, le lleguen netRobux.
//   3. totalMinor: el dinero (en unidades mínimas) que paga a Dussets.

export interface RevenuePolicy {
  /** Identificador versionado: un pedido guarda el id con el que se calculó. */
  id: string;
  /** Parte del precio que recibe el creador del pase, como fracción entera. */
  creatorShareNumerator: number;
  creatorShareDenominator: number;
  /** Canal de venta al que aplica y fuente que lo respalda. */
  channel: string;
  source: string;
  verifiedAt: string;
}

/**
 * Política vigente: el creador recibe el 70 % de los Robux gastados (30 % es la tarifa del marketplace).
 * Fuente: create.roblox.com/docs/get-started/monetization, revisada el 2026-12-13.
 * Aplica a la compra de un pase desde fuera de la experiencia; las ventas entre experiencias se
 * desactivaron el 30 de mayo de 2026 (create.roblox.com/docs/production/monetization/passes).
 */
export const PASS_POLICY_2026: RevenuePolicy = {
  id: "roblox-pass-70-30@2026-12",
  creatorShareNumerator: 70,
  creatorShareDenominator: 100,
  channel: "Compra directa del pase (no venta entre experiencias)",
  source: "https://create.roblox.com/docs/get-started/monetization",
  verifiedAt: "2026-12-13",
};

function assertPositiveInt(n: number, name: string): void {
  if (!Number.isSafeInteger(n) || n <= 0) throw new RangeError(`${name} debe ser un entero positivo`);
}

/** Precio mínimo del pase para que el creador reciba al menos `net`: ceil(net * den / num). */
export function grossPassPrice(net: number, policy: RevenuePolicy = PASS_POLICY_2026): number {
  assertPositiveInt(net, "net");
  const { creatorShareNumerator: num, creatorShareDenominator: den } = policy;
  return Math.floor((net * den + num - 1) / num);
}

/** Robux que recibe el creador de un pase con precio `gross`: floor(gross * num / den). */
export function expectedNet(gross: number, policy: RevenuePolicy = PASS_POLICY_2026): number {
  assertPositiveInt(gross, "gross");
  return Math.floor((gross * policy.creatorShareNumerator) / policy.creatorShareDenominator);
}

// ---------- Precio comercial ----------

export type RobuxMethod = "group" | "gamepass";

export interface RobuxPricing {
  /** Precio por Robux en unidades mínimas, por método. Solo hay precio en las monedas configuradas. */
  minorPerRobux: Record<RobuxMethod, number>;
  min: number;
  max: number;
  /** Descuentos por volumen en puntos básicos (100 = 1 %), desde una cantidad. Vacío = sin descuento. */
  volumeDiscounts: Array<{ fromRobux: number; bps: number }>;
}

export interface RobuxQuote {
  net: number;
  method: RobuxMethod;
  /** Solo para Gamepass: el precio bruto que debe tener el pase. */
  gross: number | null;
  policyId: string | null;
  subtotalMinor: number;
  discountMinor: number;
  totalMinor: number;
}

function discountBps(net: number, p: RobuxPricing): number {
  let bps = 0;
  for (const d of p.volumeDiscounts) if (net >= d.fromRobux && d.bps > bps) bps = d.bps;
  return bps;
}

export function quoteRobux(net: number, method: RobuxMethod, p: RobuxPricing, policy: RevenuePolicy = PASS_POLICY_2026): RobuxQuote {
  assertPositiveInt(net, "net");
  if (net < p.min || net > p.max) throw new RangeError(`La cantidad debe estar entre ${p.min} y ${p.max} Robux`);
  const unit = p.minorPerRobux[method];
  assertPositiveInt(unit, "minorPerRobux");
  const subtotal = net * unit;
  if (!Number.isSafeInteger(subtotal)) throw new RangeError("Importe fuera de rango");
  // El descuento se redondea hacia abajo: nunca favorece a la tienda con decimales.
  const discount = Math.floor((subtotal * discountBps(net, p)) / 10_000);
  return {
    net,
    method,
    gross: method === "gamepass" ? grossPassPrice(net, policy) : null,
    policyId: method === "gamepass" ? policy.id : null,
    subtotalMinor: subtotal,
    discountMinor: discount,
    totalMinor: subtotal - discount,
  };
}

/**
 * Inverso: la mayor cantidad de Robux cuyo total no supera `budgetMinor`.
 * Devuelve null si el presupuesto no alcanza el mínimo.
 *
 * Al entrar en un tramo de descuento el total puede bajar, así que el total no es monótono en todo el
 * rango. Dentro de cada tramo (mismo porcentaje) sí lo es: se busca el máximo de cada tramo y se
 * devuelve el mayor.
 */
export function robuxForBudget(budgetMinor: number, method: RobuxMethod, p: RobuxPricing): RobuxQuote | null {
  if (!Number.isSafeInteger(budgetMinor) || budgetMinor <= 0) return null;
  const total = (n: number) => quoteRobux(n, method, p).totalMinor;
  const cuts = [...new Set([p.min, ...p.volumeDiscounts.map((d) => d.fromRobux)])]
    .filter((c) => c >= p.min && c <= p.max)
    .sort((a, b) => a - b);
  let best: number | null = null;
  cuts.forEach((start, i) => {
    const end = i + 1 < cuts.length ? cuts[i + 1]! - 1 : p.max;
    if (total(start) > budgetMinor) return;
    let lo = start;
    let hi = end;
    while (lo < hi) {
      const mid = Math.floor((lo + hi + 1) / 2);
      if (total(mid) <= budgetMinor) lo = mid;
      else hi = mid - 1;
    }
    if (best === null || lo > best) best = lo;
  });
  return best === null ? null : quoteRobux(best, method, p);
}
