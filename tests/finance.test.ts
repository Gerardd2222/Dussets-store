import { test } from "node:test";
import assert from "node:assert/strict";
import { bogotaDate, chargesUntil, DEFAULT_FINANCE, financeSummary, nextCharge, type FinanceExpense } from "../src/server/domain/finance.ts";

const AT = new Date("2026-12-19T17:00:00Z"); // 19/12/2026, mediodía en Bogotá

test("finanzas: hoy se cuenta en hora de Colombia", () => {
  assert.equal(bogotaDate(new Date("2026-12-20T03:00:00Z")), "2026-12-19", "las 10 p. m. del 19 en Bogotá siguen siendo el 19");
});

test("finanzas: cobros mensuales con día fijo, sin día y de una sola vez", () => {
  const claude: FinanceExpense = { id: "c", name: "Claude", amount: 17, currency: "USDT", period: "monthly", day: 20, date: null, payer: "half" };
  assert.deepEqual(chargesUntil(claude, "2026-12-19", "2027-01-10"), ["2026-12-20"]);
  assert.deepEqual(chargesUntil(claude, "2026-12-21", "2027-02-25"), ["2027-01-20", "2027-02-20"]);
  assert.deepEqual(chargesUntil({ ...claude, day: 31 }, "2027-02-01", "2027-02-28"), ["2027-02-28"], "el día 31 cae el último del mes");
  assert.equal(chargesUntil({ ...claude, day: null }, "2026-12-19", "2027-01-10").length, 1, "sin día: una vez cada 30 días");
  const vps: FinanceExpense = { ...claude, period: "once", day: null, date: "2026-12-17" };
  assert.deepEqual(chargesUntil(vps, "2026-12-19", "2027-01-10"), [], "lo ya pagado no se vuelve a restar");
});

test("finanzas: proyección de cada socio al 10 de enero con los datos de Dussets", () => {
  const { today, partners } = financeSummary(DEFAULT_FINANCE, AT);
  assert.equal(today, "2026-12-19");
  const g = partners[0]!;
  const b = partners[1]!;

  // Gerard: 156 + 30.000 que llegan el 31/12 → 30.156 Robux. A 27.000 por 1.000 quedan 70 % tras Roblox.
  assert.equal(g.robuxAvailable, 156);
  assert.equal(g.robuxPending, 30_000);
  assert.equal(g.robuxGross, 814_212);
  // Dexx21 tiene Premium: los pases le cuestan 10 % menos, así que cada Robux rinde 0,7 / 0,9 (27.000 → 21.000 por 1.000).
  assert.equal(g.robuxNet, 633_276);
  assert.equal(g.debtsNet, -75_000, "le debe 75.000 a Gabo");
  // Su Premium se cobra el 12 (el próximo, 12 de enero, ya es después de la meta); la mitad de Claude sí (20 de diciembre).
  assert.equal(g.expenses, 29_750);
  assert.equal(g.projected, 633_276 - 75_000 - 29_750);
  assert.equal(g.daysLeft, 22);
  assert.equal(g.perDay, Math.ceil((3_500_000 - g.projected) / 22));
  assert.equal(g.robuxToSell, Math.ceil((3_500_000 - g.projected) / 21), "con Premium, 21 COP por Robux");

  // Gabo: gabo90105 (534 + 4.999 de hoy, con Premium) y los 7.714 de TokitoXDRRA (sin Premium, ya no recibe más).
  assert.equal(b.robuxAvailable + b.robuxPending, 13_247);
  assert.equal(b.robuxNet, 116_193 + Math.round(7_714 * 18.9), "Premium rinde 21 por Robux; sin Premium, 18,9");
  assert.equal(b.debtsNet, 75_000);
  assert.equal(b.expenses, 29_750, "su Premium empieza el 1 de enero y se cobra el 20: no cae antes de la meta");
  assert.equal(b.projected, 68_470 + 116_193 + 145_795 + 75_000 - 29_750);
});

test("finanzas: una cuenta marcada como «no en uso» no cuenta", () => {
  const f = structuredClone(DEFAULT_FINANCE);
  f.accounts[2]!.active = false; // TokitoXDRRA
  const b = financeSummary(f, AT).partners[1]!;
  assert.equal(b.robuxNet, 116_193);
});

test("finanzas: un gasto con fecha de inicio no se cobra antes", () => {
  const e: FinanceExpense = { id: "p", name: "Premium", amount: 30_000, currency: "COP", period: "monthly", day: 20, date: null, from: "2027-01-01", payer: "gabo" };
  assert.deepEqual(chargesUntil(e, "2026-12-19", "2027-02-28"), ["2027-01-20", "2027-02-20"]);
});

test("finanzas: el VPS se renueva cada 24 meses y no se resta antes de la meta", () => {
  const renov = DEFAULT_FINANCE.expenses.find((e) => e.id === "exp-vps-renov")!;
  assert.equal(nextCharge(renov, "2026-12-19"), "2028-12-17");
  assert.deepEqual(chargesUntil(renov, "2026-12-19", "2031-01-01"), ["2028-12-17", "2030-12-17"]);
  assert.equal(nextCharge(DEFAULT_FINANCE.expenses.find((e) => e.id === "exp-vps")!, "2026-12-19"), null, "el pago inicial ya pasó");
  assert.equal(nextCharge(DEFAULT_FINANCE.expenses.find((e) => e.id === "exp-claude")!, "2026-12-19"), "2026-12-20");
});

test("finanzas: el efectivo suma los movimientos (entradas y salidas)", () => {
  const f = structuredClone(DEFAULT_FINANCE);
  f.movements = [
    { id: "m1", partner: "gerard", amount: 54_000, note: "Venta 2.000 Robux", date: "2026-12-19" },
    { id: "m2", partner: "gerard", amount: -20_000, note: "Retiro", date: "2026-12-19" },
    { id: "m3", partner: "gabo", amount: 10_000, note: "Venta", date: "2026-12-19" },
  ];
  const [g, b] = [financeSummary(f, AT).partners[0]!, financeSummary(f, AT).partners[1]!];
  assert.equal(g.cash, 34_000);
  assert.equal(g.cashMoved, 34_000);
  assert.equal(g.projected, 633_276 - 75_000 - 29_750 + 34_000);
  assert.equal(b.cash, 68_470 + 10_000);
});

test("finanzas: los Robux que llegan después de la fecha límite no cuentan", () => {
  const f = structuredClone(DEFAULT_FINANCE);
  f.accounts[0]!.pendingAt = "2027-02-01";
  const g = financeSummary(f, AT).partners[0]!;
  assert.equal(g.robuxPending, 0);
  assert.equal(g.robuxLate, 30_000);
});

test("finanzas: los Robux de un grupo valen el precio de Grupo completo, sin el 30 %", () => {
  const f = structuredClone(DEFAULT_FINANCE);
  f.accounts = [{ id: "g", username: "Grupo", owner: "gerard", balance: 3_000, pending: 0, pendingAt: null, premium: false, receives: true, group: true }];
  const g = financeSummary(f, new Date("2026-12-26T12:00:00Z")).partners[0]!;
  assert.equal(g.robuxNet, 75_000);
  assert.equal(g.robuxGross, 75_000);
});

test("finanzas: reparto de una venta (quien pagó los Robux recupera su costo)", async () => {
  const { splitSale } = await import("../src/server/domain/finance.ts");
  // El caso real: entran 130.000 a Gerard, Gabo puso 87.000 y van a medias.
  assert.deepEqual(splitSale({ cop: 130_000, receivedBy: "gerard", cost: 87_000, paidBy: "gabo", half: true }), { profit: 43_000, share: { gabo: 21_500, gerard: 21_500 }, transfer: { from: "gerard", to: "gabo", amount: 108_500 } });
  assert.deepEqual(splitSale({ cop: 130_000, receivedBy: "gerard", cost: 87_000, paidBy: "gerard", half: true }).transfer, { from: "gerard", to: "gabo", amount: 21_500 });
  assert.equal(splitSale({ cop: 130_000, receivedBy: "gerard", cost: 87_000, paidBy: "gerard", half: false }).transfer, null);
  assert.equal(splitSale({ cop: 130_000, receivedBy: "gerard", cost: 87_000, paidBy: "gabo", half: false }).transfer!.amount, 130_000);
  assert.deepEqual(splitSale({ cop: 50_000, receivedBy: "gerard", cost: 60_000, paidBy: "gerard", half: true }), { profit: -10_000, share: { gerard: -5_000, gabo: -5_000 }, transfer: { from: "gabo", to: "gerard", amount: 5_000 } });
  const odd = splitSale({ cop: 101, receivedBy: "gabo", cost: 100, paidBy: "gabo", half: true });
  assert.equal(odd.share.gerard + odd.share.gabo, 1, "no se pierde ni un peso");
});

test("finanzas: corregir el efectivo deja el monto exacto sin tocar el historial", async () => {
  const { adjustCash } = await import("../src/server/domain/finance.ts");
  const f = structuredClone(DEFAULT_FINANCE);
  f.movements = [{ id: "a", partner: "gerard", amount: 56_600, note: "Ventas", date: "2026-12-27" }];
  const g = adjustCash(f, "gerard", 0, "b", "2026-12-27");
  const cash = (x: typeof f, id: string) => financeSummary(x).partners.find((p) => p.id === id)!.cash;
  assert.equal(cash(g, "gerard"), 0);
  assert.equal(cash(g, "gabo"), cash(f, "gabo"));
  assert.deepEqual(g.movements!.map((m) => m.amount), [-56_600, 56_600]);
  assert.equal(cash(adjustCash(g, "gabo", 700_000, "c", "2026-12-27"), "gabo"), 700_000);
  assert.equal(adjustCash(g, "gerard", 0, "d", "2026-12-27"), g);
});
