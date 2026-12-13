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
  /**
   * Precio por cada 1.000 Robux en unidades mínimas. Tiene prioridad sobre minorPerRobux y permite
   * precios como 153,00 MXN por 1.000 (0,153 por Robux) sin decimales en el dinero.
   */
  minorPer1000?: Record<RobuxMethod, number>;
  min: number;
  max: number;
  /** Descuentos por volumen en puntos básicos (100 = 1 %), desde una cantidad. Vacío = sin descuento. */
  volumeDiscounts: Array<{ fromRobux: number; bps: number }>;
  /**
   * Precio por Robux rebajado desde una cantidad, por método (p. ej. Gamepass a 26 desde 2.000).
   * Es exacto (sin redondeos de porcentaje): el ahorro se muestra como descuento por volumen.
   */
  tiers?: Partial<Record<RobuxMethod, Array<{ fromRobux: number; minorPerRobux?: number; minorPer1000?: number }>>>;
}

/** Opciones del cliente: los miembros pueden tener el precio por volumen desde una cantidad menor. */
export interface QuoteOptions {
  tierFromOverride?: number | null;
}

/** Precio normal por 1.000 Robux (sin tramos). */
export function basePer1000(method: RobuxMethod, p: RobuxPricing): number {
  return p.minorPer1000?.[method] ?? p.minorPerRobux[method] * 1000;
}
const tierPer1000 = (t: { minorPerRobux?: number; minorPer1000?: number }) => t.minorPer1000 ?? (t.minorPerRobux ?? 0) * 1000;

/** Precio por 1.000 Robux aplicable a `net` (el menor de los tramos alcanzados). */
export function pricePer1000(net: number, method: RobuxMethod, p: RobuxPricing, opts: QuoteOptions = {}): number {
  let unit = basePer1000(method, p);
  for (const t of p.tiers?.[method] ?? []) {
    const from = opts.tierFromOverride ? Math.min(t.fromRobux, opts.tierFromOverride) : t.fromRobux;
    const v = tierPer1000(t);
    if (net >= from && v > 0 && v < unit) unit = v;
  }
  return unit;
}

/** Tramos públicos de un método (para mostrar "desde X: Y por 1.000"). */
export function tiersOf(method: RobuxMethod, p: RobuxPricing, opts: QuoteOptions = {}): Array<{ fromRobux: number; per1000: number }> {
  return (p.tiers?.[method] ?? []).map((t) => ({ fromRobux: opts.tierFromOverride ? Math.min(t.fromRobux, opts.tierFromOverride) : t.fromRobux, per1000: tierPer1000(t) }));
}

/** net × precio por 1.000, redondeado a la unidad mínima más cercana (mitad hacia arriba). */
const amountFor = (net: number, per1000: number) => Math.floor((net * per1000 + 500) / 1000);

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

export function quoteRobux(net: number, method: RobuxMethod, p: RobuxPricing, policy: RevenuePolicy = PASS_POLICY_2026, opts: QuoteOptions = {}): RobuxQuote {
  assertPositiveInt(net, "net");
  if (net < p.min || net > p.max) throw new RangeError(`La cantidad debe estar entre ${p.min} y ${p.max} Robux`);
  const base = basePer1000(method, p);
  assertPositiveInt(base, "precio por 1.000");
  const subtotal = amountFor(net, base);
  if (!Number.isSafeInteger(subtotal)) throw new RangeError("Importe fuera de rango");
  // Tramo de precio (exacto) y después el porcentaje por volumen, redondeado hacia abajo:
  // nunca favorece a la tienda con decimales.
  const tierSaving = subtotal - amountFor(net, pricePer1000(net, method, p, opts));
  const discount = tierSaving + Math.floor(((subtotal - tierSaving) * discountBps(net, p)) / 10_000);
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
export function robuxForBudget(budgetMinor: number, method: RobuxMethod, p: RobuxPricing, opts: QuoteOptions = {}): RobuxQuote | null {
  if (!Number.isSafeInteger(budgetMinor) || budgetMinor <= 0) return null;
  const total = (n: number) => quoteRobux(n, method, p, PASS_POLICY_2026, opts).totalMinor;
  const tierCuts = (p.tiers?.[method] ?? []).map((t) => (opts.tierFromOverride ? Math.min(t.fromRobux, opts.tierFromOverride) : t.fromRobux));
  const cuts = [...new Set([p.min, ...p.volumeDiscounts.map((d) => d.fromRobux), ...tierCuts])]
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
  return best === null ? null : quoteRobux(best, method, p, PASS_POLICY_2026, opts);
}
