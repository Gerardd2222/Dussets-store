import { test } from "node:test";
import assert from "node:assert/strict";
import { buildCustomer, crmTotals, followUps, type CrmOrderIn, type CrmUserIn } from "../src/server/domain/crm.ts";

const NOW = new Date("2026-12-19T17:00:00Z");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString();
const user = (id: string, createdDaysAgo = 60): CrmUserIn => ({ id, email: `${id}@test.dev`, username: id, createdAt: daysAgo(createdDaysAgo), deleted: false, plus: false, level: "Bronce" });
const order = (p: Partial<CrmOrderIn>): CrmOrderIn => ({ code: "DS-AAAAAA", createdAt: daysAgo(1), currency: "COP", totalMinor: 27_000, payment: "paid", status: "delivered", demo: false, robux: 1_000, what: "1.000 Robux", recipients: ["robloxer1"], ...p });
const opts = { now: NOW, usdCop: 3_500, includeDemo: false };

test("crm: gasto, ticket, Robux y usuarios de Roblox de un cliente", () => {
  const c = buildCustomer(user("ana"), [
    order({ code: "DS-000001", totalMinor: 27_000, createdAt: daysAgo(3) }),
    order({ code: "DS-000002", totalMinor: 52_000, robux: 2_000, createdAt: daysAgo(1), recipients: ["robloxer2"] }),
    order({ code: "DS-000003", currency: "USDT", totalMinor: 780, robux: 1_000, createdAt: daysAgo(2) }),
    order({ code: "DS-000004", currency: "MXN", totalMinor: 15_300, createdAt: daysAgo(2) }),
    order({ code: "DS-000005", payment: "refunded", totalMinor: 99_000 }),
  ], [], { note: "Buen cliente", tags: ["VIP"], updatedAt: daysAgo(0), by: "admin" }, opts);
  assert.equal(c.paidOrders, 4);
  assert.equal(c.spentCop, 27_000 + 52_000 + 27_300, "USDT 7,80 × 3.500 = 27.300; MXN aparte; el reembolsado no cuenta");
  assert.deepEqual(c.spentOther, { MXN: 15_300 });
  assert.equal(c.robuxBought, 5_000);
  assert.deepEqual(c.roblox.sort(), ["robloxer1", "robloxer2"]);
  assert.equal(c.lastPurchaseAt, daysAgo(1));
  assert.ok(c.segments.includes("recurrente"));
  assert.deepEqual(c.tags, ["VIP"]);
});

test("crm: pedidos de demostración no cuentan con ventas reales", () => {
  const c = buildCustomer(user("beto"), [order({ demo: true })], [], undefined, opts);
  assert.equal(c.paidOrders, 0);
  assert.ok(c.segments.includes("sin_compra"));
  assert.equal(buildCustomer(user("beto"), [order({ demo: true })], [], undefined, { ...opts, includeDemo: true }).paidOrders, 1);
});

test("crm: seguimiento de pagos pendientes, inactivos y mejores del mes", () => {
  const pend = buildCustomer(user("caro"), [order({ payment: "pending", status: "waiting_payment" }), order({ payment: "expired", createdAt: daysAgo(5) })], [], undefined, opts);
  assert.equal(pend.unpaid, 1);
  assert.equal(pend.abandoned, 1);
  const old = buildCustomer(user("dani"), [order({ createdAt: daysAgo(45), totalMinor: 200_000 })], [], undefined, opts);
  assert.ok(old.segments.includes("inactivo"));
  assert.equal(old.daysSinceLast, 45);
  const top = buildCustomer(user("eli"), [order({ totalMinor: 500_000, createdAt: daysAgo(2) })], [], undefined, opts);
  const nuevo = buildCustomer(user("fer", 2), [], [], undefined, opts);
  assert.ok(nuevo.segments.includes("nuevo") && nuevo.segments.includes("sin_compra"));

  const f = followUps([pend, old, top, nuevo]);
  assert.deepEqual(f.unpaid.map((c) => c.id), ["caro"]);
  assert.deepEqual(f.inactive.map((c) => c.id), ["dani"]);
  assert.equal(f.topMonth[0]!.id, "eli");

  const t = crmTotals([pend, old, top, nuevo]);
  assert.equal(t.customers, 4);
  assert.equal(t.buyers, 2);
  assert.equal(t.revenueCop, 700_000);
  assert.equal(t.avgTicketCop, 350_000);
});
