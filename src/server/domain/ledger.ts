// Libro de movimientos de saldo y XP. El saldo nunca es un número editable: es la suma de movimientos.

import type { CurrencyCode } from "./money.ts";

export type LedgerUnit = CurrencyCode | "XP";
export type LedgerKind = "cashback" | "xp" | "balance_spend" | "refund_credit" | "adjustment" | "reversal" | "referral";
export type LedgerStatus = "pending" | "available" | "void";

export interface LedgerEntry {
  id: string;
  userId: string;
  unit: LedgerUnit;
  kind: LedgerKind;
  /** Con signo: positivo abona, negativo descuenta. */
  amount: number;
  status: LedgerStatus;
  orderId?: string;
  /** Movimiento que este revierte. */
  reversalOf?: string;
  /** Clave única: impide otorgar dos veces el mismo beneficio (p. ej. "cashback:<orderId>"). */
  uniqueKey: string;
  createdAt: string;
  note?: string;
}

export interface Balance {
  unit: LedgerUnit;
  available: number;
  pending: number;
}

/** Saldos por unidad. Nunca suma monedas diferentes entre sí. */
export function balances(entries: LedgerEntry[], userId: string): Balance[] {
  const map = new Map<LedgerUnit, Balance>();
  for (const e of entries) {
    if (e.userId !== userId || e.status === "void") continue;
    const b = map.get(e.unit) ?? { unit: e.unit, available: 0, pending: 0 };
    if (e.status === "available") b.available += e.amount;
    else b.pending += e.amount;
    map.set(e.unit, b);
  }
  return [...map.values()];
}

export function availableIn(entries: LedgerEntry[], userId: string, unit: LedgerUnit): number {
  return balances(entries, userId).find((b) => b.unit === unit)?.available ?? 0;
}

export interface RewardRules {
  /** Cashback en puntos básicos sobre el total pagado (100 = 1 %). 0 lo desactiva. */
  cashbackBps: number;
  /** XP por cada unidad mayor pagada (p. ej. por cada 1.000 COP). */
  xpPerMajorUnits: { unitMinor: number; xp: number };
  /**
   * Niveles por pedidos completados (pagados y entregados, sin reembolso). Solo vale el beneficio del nivel
   * actual: no se suman los de niveles anteriores, y el primero no da beneficio.
   */
  levels: Array<{ name: string; minOrders: number; cashbackBonusBps: number }>;
  /** Demo: los valores son de prueba hasta que Dussets defina sus reglas. */
  demo: boolean;
}

export function levelFor(completedOrders: number, rules: RewardRules) {
  const sorted = [...rules.levels].sort((a, b) => a.minOrders - b.minOrders);
  let current = sorted[0]!;
  for (const l of sorted) if (completedOrders >= l.minOrders) current = l;
  const next = sorted.find((l) => l.minOrders > completedOrders) ?? null;
  return { current, next, progress: next ? (completedOrders - current.minOrders) / (next.minOrders - current.minOrders) : 1 };
}

/** Cashback de un pago, redondeado hacia abajo. Se calcula sobre lo pagado con dinero, no sobre saldo usado. */
export function cashbackFor(paidMinor: number, completedOrders: number, rules: RewardRules): number {
  if (paidMinor <= 0) return 0;
  const bps = rules.cashbackBps + (rules.cashbackBps > 0 ? levelFor(completedOrders, rules).current.cashbackBonusBps : 0);
  return Math.floor((paidMinor * bps) / 10_000);
}

export function xpFor(paidMinor: number, rules: RewardRules): number {
  if (paidMinor <= 0 || rules.xpPerMajorUnits.unitMinor <= 0) return 0;
  return Math.floor(paidMinor / rules.xpPerMajorUnits.unitMinor) * rules.xpPerMajorUnits.xp;
}
