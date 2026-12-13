import { test } from "node:test";
import assert from "node:assert/strict";
import { canPay, canFulfill, overallStatus, isStaleAttemptEvent } from "../src/server/domain/lifecycle.ts";
import { balances, cashbackFor, levelFor, xpFor, type LedgerEntry, type RewardRules } from "../src/server/domain/ledger.ts";

test("pagado no es entregado; el estado general sale del pago y de cada entrega", () => {
  assert.equal(overallStatus("paid", ["queued"]), "queued");
  assert.equal(overallStatus("paid", ["delivered", "queued"]), "partially_delivered");
  assert.equal(overallStatus("paid", ["delivered", "requires_action"]), "requires_action");
  assert.equal(overallStatus("paid", ["delivered", "delivered"]), "delivered");
  assert.equal(overallStatus("pending", ["waiting_payment"]), "awaiting_payment");
  assert.equal(overallStatus("refunded", ["delivered"]), "refunded");
});

test("transiciones permitidas y prohibidas", () => {
  assert.ok(canPay("pending", "paid"));
  assert.ok(!canPay("refunded", "paid"));
  assert.ok(!canPay("pending", "refunded"));
  assert.ok(canPay("failed", "pending"));
  assert.ok(canFulfill("queued", "in_progress"));
  assert.ok(!canFulfill("delivered", "queued"));
  assert.ok(!canFulfill("waiting_payment", "delivered"));
});

test("eventos fuera de orden del proveedor se ignoran", () => {
  assert.ok(isStaleAttemptEvent("succeeded", "pending"));
  assert.ok(isStaleAttemptEvent("succeeded", "failed"));
  assert.ok(!isStaleAttemptEvent("pending", "succeeded"));
  assert.ok(!isStaleAttemptEvent("succeeded", "succeeded"));
});

const RULES: RewardRules = {
  cashbackBps: 100,
  xpPerMajorUnits: { unitMinor: 1_000, xp: 1 },
  levels: [
    { name: "Bronce", minXp: 0, cashbackBonusBps: 0 },
    { name: "Plata", minXp: 500, cashbackBonusBps: 50 },
  ],
  demo: true,
};

test("los saldos no mezclan monedas y lo anulado no cuenta", () => {
  const e = (over: Partial<LedgerEntry>): LedgerEntry => ({
    id: Math.random().toString(), userId: "u", unit: "COP", kind: "cashback", amount: 0, status: "available",
    uniqueKey: Math.random().toString(), createdAt: "", ...over,
  });
  const list = [
    e({ amount: 1_000 }),
    e({ amount: 500, status: "pending" }),
    e({ amount: 300, unit: "USD" }),
    e({ amount: 9_999, status: "void" }),
    e({ amount: -200, kind: "balance_spend" }),
    e({ amount: 50, userId: "otro" }),
  ];
  const b = balances(list, "u");
  assert.deepEqual(b.find((x) => x.unit === "COP"), { unit: "COP", available: 800, pending: 500 });
  assert.deepEqual(b.find((x) => x.unit === "USD"), { unit: "USD", available: 300, pending: 0 });
});

test("cashback, XP y niveles", () => {
  assert.equal(cashbackFor(25_000, 0, RULES), 250);
  assert.equal(cashbackFor(25_000, 600, RULES), 375);
  assert.equal(cashbackFor(25_000, 0, { ...RULES, cashbackBps: 0 }), 0);
  assert.equal(xpFor(25_999, RULES), 25);
  assert.equal(levelFor(600, RULES).current.name, "Plata");
});
