import "server-only";
import { z } from "zod";
import { audit, mutateDb, type Db } from "./store.ts";
import { DEFAULT_FINANCE, bogotaDate, financeSummary, toCop, type FinanceSettings } from "./domain/finance.ts";
import { CURRENCY_EXPONENT } from "./domain/money.ts";

// Panel de finanzas de /admin: lo que escribe Dussets (cuentas, gastos, deudas, metas) y las ventas reales de la tienda.

const id = z.string().trim().min(1).max(40);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const partner = z.enum(["gerard", "gabo"]);
const cop = z.number().int().min(-1_000_000_000).max(1_000_000_000);

export const financeSchema = z.object({
  valuePer1000: z.number().int().min(1).max(10_000_000),
  keepBps: z.number().int().min(1).max(10_000),
  premiumDiscountBps: z.number().int().min(0).max(5_000),
  usdCop: z.number().int().min(1).max(100_000),
  goalDate: day,
  partners: z.array(z.object({ id: partner, name: z.string().trim().min(1).max(40), cash: cop, goal: z.number().int().min(0).max(1_000_000_000) })).length(2),
  accounts: z
    .array(
      z.object({
        id,
        username: z.string().trim().min(1).max(40),
        owner: partner,
        balance: z.number().int().min(0).max(100_000_000),
        pending: z.number().int().min(0).max(100_000_000),
        pendingAt: day.nullable(),
        premium: z.boolean(),
        receives: z.boolean(),
        active: z.boolean().optional(),
        group: z.boolean().optional(),
      }),
    )
    .max(30),
  expenses: z
    .array(
      z.object({
        id,
        name: z.string().trim().min(1).max(80),
        amount: z.number().min(0).max(1_000_000_000),
        currency: z.enum(["COP", "USD", "USDT"]),
        period: z.enum(["monthly", "once"]),
        day: z.number().int().min(1).max(31).nullable(),
        date: day.nullable(),
        from: day.nullable().optional(),
        everyMonths: z.number().int().min(1).max(60).optional(),
        payer: z.enum(["gerard", "gabo", "half"]),
      }),
    )
    .max(40),
  debts: z.array(z.object({ id, from: partner, to: partner, amount: z.number().int().min(0).max(1_000_000_000), note: z.string().trim().max(80) })).max(20),
  movements: z.array(z.object({ id, partner, amount: cop, note: z.string().trim().max(80), date: day })).max(500).optional(),
});

export async function updateFinance(input: z.infer<typeof financeSchema>, actor: string) {
  if (input.partners[0]!.id === input.partners[1]!.id) throw new Error("Los dos socios deben ser distintos");
  return mutateDb((db) => {
    db.settings.finance = input as FinanceSettings;
    audit(db, actor, "finance.update", `${input.accounts.length} cuentas, ${input.expenses.length} gastos, ${input.debts.length} deudas`);
  });
}

/** Ventas reales (pagadas, no de demostración) pasadas a COP. Otras monedas se cuentan aparte. */
function salesOf(db: Db, f: FinanceSettings, at: Date) {
  const today = bogotaDate(at);
  // Un contracargo perdido devolvió el dinero: no cuenta como venta.
  const paid = db.orders.filter((o) => !o.demo && o.chargeback?.status !== "lost" && (o.payment === "paid" || o.payment === "refund_pending"));
  const inCop = (minor: number, c: string): number | null =>
    c === "COP" ? minor : c === "USD" || c === "USDT" ? toCop(minor / 10 ** CURRENCY_EXPONENT[c], c, f.usdCop) : null;
  const days = Array.from({ length: 14 }, (_, i) => bogotaDate(new Date(Date.parse(`${today}T12:00:00Z`) - (13 - i) * 86_400_000)));
  const byDay = new Map(days.map((d) => [d, 0]));
  let total = 0;
  let other = 0;
  let robuxSold = 0;
  let robuxRevenue = 0;
  for (const o of paid) {
    const v = inCop(o.accepted.totalMinor, o.currency);
    if (v == null) { other++; continue; }
    total += v;
    const d = bogotaDate(new Date(o.createdAt));
    if (byDay.has(d)) byDay.set(d, byDay.get(d)! + v);
    for (const l of o.lines) {
      if (l.kind !== "robux" || !l.robux) continue;
      const lv = inCop(l.totalMinor, o.currency);
      if (lv == null) continue;
      robuxSold += l.robux.net;
      robuxRevenue += lv;
    }
  }
  const outside = db.externalSales ?? [];
  for (const x of outside) {
    total += x.cop;
    if (byDay.has(x.date)) byDay.set(x.date, byDay.get(x.date)! + x.cop);
    if (x.robux) { robuxSold += x.robux; robuxRevenue += x.cop; }
  }
  const last7 = days.slice(-7).reduce((s, d) => s + byDay.get(d)!, 0);
  return {
    days: days.map((d) => ({ date: d, cop: byDay.get(d)! })),
    today: byDay.get(today) ?? 0,
    last7,
    total,
    orders: paid.length + outside.length,
    /** Ganancia de las ventas por fuera con costo anotado. */
    profit: outside.reduce((s, x) => s + (x.split?.profit ?? 0), 0),
    withCost: outside.filter((x) => x.split).length,
    otherCurrencyOrders: other,
    robuxSold,
    /** Precio real por 1.000 Robux vendidos (mezcla de 27.000, 26.000 y descuentos). */
    avgPer1000: robuxSold > 0 ? Math.round((robuxRevenue / robuxSold) * 1_000) : null,
    recent: [...outside.slice(0, 8).map((x) => ({ code: `Por fuera · @${x.roblox.username}`, id: x.id, what: x.what, cop: x.cop as number | null, amountMinor: x.cop, currency: "COP" as const, at: x.date === bogotaDate(new Date(x.at)) ? x.at : `${x.date}T17:00:00.000Z` })), ...paid.slice(0, 8).map((o) => ({
      id: o.id,
      code: o.code,
      what: o.lines.map((l) => (l.robux ? `${l.robux.net.toLocaleString("es-CO")} Robux` : `${l.quantity > 1 ? `${l.quantity} × ` : ""}${l.name}`)).join(", "),
      cop: inCop(o.accepted.totalMinor, o.currency),
      amountMinor: o.accepted.totalMinor,
      currency: o.currency,
      at: o.createdAt,
    }))].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 8),
  };
}

export function financeData(db: Db, at = new Date()) {
  const f = db.settings.finance ?? DEFAULT_FINANCE;
  return { settings: f, summary: financeSummary(f, at), sales: salesOf(db, f, at) };
}
