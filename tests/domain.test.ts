import { test } from "node:test";
import assert from "node:assert/strict";
import { formatMoney, multiplyMinor } from "../src/server/domain/money.ts";
import { seedPrices, gamepassListPrice, PACKAGE_AMOUNTS } from "../src/server/domain/catalogSeed.ts";

test("los precios de Colombia son exactamente los entregados por Dussets", () => {
  const prices = seedPrices();
  const get = (amount: number, method: "group" | "gamepass") =>
    prices.find((p) => p.amount === amount && p.method === method && p.currency === "COP")?.priceMinor;
  const expected: Array<[number, number, number]> = [
    [200, 5000, 5400],
    [400, 10000, 10800],
    [500, 12500, 13500],
    [1000, 25000, 27000],
    [2000, 50000, 54000],
    [4000, 100000, 108000],
    [10000, 250000, 270000],
  ];
  for (const [amount, group, gamepass] of expected) {
    assert.equal(get(amount, "group"), group, `Grupo ${amount}`);
    assert.equal(get(amount, "gamepass"), gamepass, `Gamepass ${amount}`);
  }
  assert.equal(prices.length, PACKAGE_AMOUNTS.length * 2);
  assert.ok(prices.every((p) => p.currency === "COP"), "no se inventan precios en otras monedas");
});

test("los precios son enteros (sin coma flotante)", () => {
  assert.ok(seedPrices().every((p) => Number.isSafeInteger(p.priceMinor)));
});

test("formatMoney usa Intl y respeta los decimales de cada moneda", () => {
  assert.equal(formatMoney(25000, "COP"), "$ 25.000");
  assert.equal(formatMoney(1999, "USD"), "$19.99");
  assert.equal(formatMoney(1999, "USDT"), "19.99 USDT");
  assert.throws(() => formatMoney(10.5, "COP"));
});

test("multiplyMinor rechaza valores no enteros y desbordes", () => {
  assert.equal(multiplyMinor(125, 4), 500);
  assert.throws(() => multiplyMinor(1.5, 2));
  assert.throws(() => multiplyMinor(Number.MAX_SAFE_INTEGER, 2));
});

test("precio del Gamepass incluye la comisión del 30 % de Roblox", () => {
  assert.equal(gamepassListPrice(1000), 1429);
  assert.equal(gamepassListPrice(700), 1000);
  assert.ok(Math.floor(gamepassListPrice(200) * 0.7) >= 200);
});
