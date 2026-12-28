import { test } from "node:test";
import assert from "node:assert/strict";
import { grossPassPrice, expectedNet, quoteRobux, robuxForBudget, PASS_POLICY_2026, type RobuxPricing } from "../src/server/domain/robux.ts";
import { evaluatePass, parsePassId, type PassFacts } from "../src/server/domain/passRules.ts";
import { itemPriceMinor } from "../src/server/domain/itemPricing.ts";
import { COUNTRIES, visibleCountries, visibleCurrency } from "../src/server/domain/catalogSeed.ts";

const PRICING: RobuxPricing = { minorPerRobux: { group: 25, gamepass: 27 }, min: 200, max: 100_000, volumeDiscounts: [] };

test("20.000 netos requieren un pase de 28.572 con la política 70/30", () => {
  assert.equal(grossPassPrice(20_000), 28_572);
  assert.equal(expectedNet(28_572), 20_000);
});

test("el precio bruto siempre entrega al menos el neto y es el mínimo posible", () => {
  for (let net = 1; net <= 50_000; net += net < 300 ? 1 : 97) {
    const gross = grossPassPrice(net);
    assert.ok(expectedNet(gross) >= net, `net ${net}`);
    if (gross > 1) assert.ok(expectedNet(gross - 1) < net, `mínimo para ${net}`);
  }
  assert.equal(grossPassPrice(1), 2);
  assert.equal(grossPassPrice(7), 10);
  assert.equal(grossPassPrice(200), 286);
});

test("cantidades no enteras o no positivas se rechazan", () => {
  assert.throws(() => grossPassPrice(0));
  assert.throws(() => grossPassPrice(10.5));
  assert.throws(() => quoteRobux(199, "group", PRICING));
  assert.throws(() => quoteRobux(100_001, "group", PRICING));
});

test("la cotización separa neto, bruto del pase y dinero", () => {
  const q = quoteRobux(20_000, "gamepass", PRICING);
  assert.equal(q.net, 20_000);
  assert.equal(q.gross, 28_572);
  assert.equal(q.totalMinor, 540_000);
  assert.equal(q.policyId, PASS_POLICY_2026.id);
  const g = quoteRobux(1_000, "group", PRICING);
  assert.equal(g.gross, null);
  assert.equal(g.totalMinor, 25_000);
});

test("el presupuesto nunca produce un total mayor que lo escrito", () => {
  for (const budget of [5_400, 5_426, 9_999, 27_000, 540_000, 1_234_567]) {
    for (const method of ["group", "gamepass"] as const) {
      const q = robuxForBudget(budget, method, PRICING);
      assert.ok(q, `budget ${budget}`);
      assert.ok(q.totalMinor <= budget);
      // y es el máximo: un Robux más ya se pasa (o se llega al máximo)
      if (q.net < PRICING.max) assert.ok(quoteRobux(q.net + 1, method, PRICING).totalMinor > budget);
    }
  }
  assert.equal(robuxForBudget(4_999, "group", PRICING), null);
  assert.equal(robuxForBudget(5_000, "gamepass", PRICING), null); // 200 × 27 = 5.400
});

test("el presupuesto inverso respeta los descuentos por volumen aunque el total baje en un tramo", () => {
  const p: RobuxPricing = { ...PRICING, volumeDiscounts: [{ fromRobux: 10_000, bps: 500 }] };
  // 10.000 con 5 % cuesta 237.500, menos que 9.999 sin descuento (249.975)
  const q = robuxForBudget(240_000, "group", p);
  assert.ok(q && q.net >= 10_000 && q.totalMinor <= 240_000);
});

const PASS: PassFacts = {
  passId: 1, name: "Pase", productType: "Game Pass", isForSale: true, priceInRobux: 28_572,
  creatorType: "User", creatorTargetId: 42, creatorName: "cliente", universeId: 7, experienceName: "Mi lugar", iconImageUrl: null,
};

test("un pase que vale 9 queda bloqueado frente a 28.572, cuantas veces se verifique", () => {
  for (let i = 0; i < 5; i++) {
    const r = evaluatePass({ ...PASS, priceInRobux: 9 }, 42, 28_572);
    assert.equal(r.ok, false);
    assert.deepEqual(r.problems, ["price_too_low"]);
  }
});

test("solo el pase correcto pasa; ajeno, de grupo, fuera de venta o de otro tipo no", () => {
  assert.equal(evaluatePass(PASS, 42, 28_572).ok, true);
  assert.deepEqual(evaluatePass(PASS, 43, 28_572).problems, ["not_owner"]);
  assert.deepEqual(evaluatePass({ ...PASS, creatorType: "Group" }, 42, 28_572).problems, ["group_owned"]);
  assert.deepEqual(evaluatePass({ ...PASS, isForSale: false }, 42, 28_572).problems, ["not_for_sale"]);
  assert.deepEqual(evaluatePass({ ...PASS, productType: "Asset" }, 42, 28_572).problems, ["not_a_pass"]);
  assert.deepEqual(evaluatePass({ ...PASS, priceInRobux: null }, 42, 28_572).problems, ["price_unknown"]);
  assert.deepEqual(evaluatePass({ ...PASS, priceInRobux: 30_000 }, 42, 28_572).problems, ["price_too_high"]);
  assert.equal(evaluatePass(PASS, 42, 28_572).managedPricing, "unverified");
});

test("el id del pase se extrae de un enlace o un número, y nada más", () => {
  assert.equal(parsePassId("https://www.roblox.com/game-pass/123456/Mi-pase"), 123456);
  assert.equal(parsePassId("roblox.com/es/game-pass/99"), 99);
  assert.equal(parsePassId(" 777 "), 777);
  assert.equal(parsePassId("https://evil.example/game-pass/1"), null);
  assert.equal(parsePassId("abc"), null);
});

test("el precio de un ítem sale de los Robux oficiales y la tarifa de Dussets; sin tarifa no hay precio", () => {
  const rates = { COP: { minorPerRobux: 25, roundToMinor: 50 } };
  assert.equal(itemPriceMinor({ priceInRobux: 400 }, "COP", rates), 10_000);
  assert.equal(itemPriceMinor({ priceInRobux: 25 }, "COP", rates), 650); // 625 redondeado a 650
  assert.equal(itemPriceMinor({ priceInRobux: 400 }, "MXN", rates), null);
  assert.equal(itemPriceMinor({ priceInRobux: null }, "COP", rates), null);
  assert.equal(itemPriceMinor({ priceInRobux: 400, overrideMinor: 9_900 }, "COP", rates), 9_900);
});

test("tramo de Gamepass: 27 por Robux y 26 desde 2.000; miembros desde 1.000", async () => {
  const { quoteRobux, robuxForBudget, pricePer1000, PASS_POLICY_2026 } = await import("../src/server/domain/robux.ts");
  const p = { minorPerRobux: { group: 25, gamepass: 27 }, min: 200, max: 100_000, volumeDiscounts: [], tiers: { gamepass: [{ fromRobux: 2_000, minorPerRobux: 26 }] } };
  assert.equal(quoteRobux(1_000, "gamepass", p).totalMinor, 27_000);
  assert.equal(quoteRobux(1_999, "gamepass", p).totalMinor, 1_999 * 27);
  const q = quoteRobux(2_000, "gamepass", p);
  assert.equal(q.totalMinor, 52_000, "2.000 Robux a 26.000 el millar");
  assert.equal(q.discountMinor, 2_000, "el ahorro se muestra como descuento");
  assert.equal(quoteRobux(10_000, "gamepass", p).totalMinor, 260_000);
  assert.equal(quoteRobux(2_000, "group", p).totalMinor, 50_000, "Grupo no cambia");
  assert.equal(pricePer1000(1_000, "gamepass", p, { tierFromOverride: 1_000 }), 26_000, "Plus: desde 1.000");
  assert.equal(quoteRobux(1_000, "gamepass", p, PASS_POLICY_2026, { tierFromOverride: 1_000 }).totalMinor, 26_000);
  // Con presupuesto se aprovecha el tramo: 52.000 alcanza para 2.000 (y no para 1.925 a 27).
  assert.equal(robuxForBudget(52_000, "gamepass", p)!.net, 2_000);
  assert.equal(robuxForBudget(51_999, "gamepass", p)!.net, 1_925);
});


test("precios por moneda: 1.000 Robux por Gamepass y desde 2.000", async () => {
  const { quoteRobux } = await import("../src/server/domain/robux.ts");
  const { DEFAULT_SETTINGS } = { DEFAULT_SETTINGS: (await import("../src/server/domain/robuxPrices.ts")).ROBUX_PRICES };
  const cases: Array<[string, number, number]> = [
    ["COP", 27_000, 26_000],
    ["MXN", 15_300, 14_800],
    ["USD", 780, 750],
    ["ARS", 1_262_200, 1_215_500],
    ["PEN", 2_681, 2_582],
    ["CLP", 7_914, 7_620],
  ];
  for (const [cur, normal, tier] of cases) {
    const p = DEFAULT_SETTINGS[cur as "COP"]!;
    assert.equal(quoteRobux(1_000, "gamepass", p).totalMinor, normal, `${cur} 1.000`);
    assert.equal(quoteRobux(2_000, "gamepass", p).totalMinor, tier * 2, `${cur} 2.000 al precio rebajado`);
    assert.equal(quoteRobux(1_999, "gamepass", p).totalMinor, Math.floor((1_999 * normal + 500) / 1000), `${cur} 1.999 sin rebaja`);
  }
  // 153,00 MXN por 1.000: 333 Robux = 50,949 → 50,95 MXN (redondeo al centavo)
  assert.equal(quoteRobux(333, "gamepass", DEFAULT_SETTINGS.MXN!).totalMinor, 5_095);
});

test("pase: el juego debe estar en público, con cuestionario y no ser solo para mayores de 18", () => {
  const at = (access: PassFacts["access"], extra: Partial<PassFacts> = {}) => evaluatePass({ ...PASS, ...extra, access }, 42, 28_572).problems;
  assert.deepEqual(at({ isPublic: true, age: { rated: true, minimumAge: 16 } }), []);
  assert.deepEqual(at({ isPublic: false, age: null }), ["not_public"]);
  assert.deepEqual(at({ isPublic: true, age: { rated: false, minimumAge: 13 } }), ["not_rated"]);
  assert.deepEqual(at({ isPublic: true, age: { rated: true, minimumAge: 18 } }), ["adults_only"]);
  assert.deepEqual(at({ isPublic: true, age: null }), [], "si Roblox no da la edad, no se bloquea");
  assert.deepEqual(at({ isPublic: false, age: null }, { creatorType: "Group" }), ["group_owned"]);
});

test("monedas visibles: solo COP, MXN, ARS y USDT; el resto pasa a USDT", () => {
  const list = visibleCountries(COUNTRIES);
  assert.deepEqual(list.map((c) => [c.code, ...c.currencies]), [["CO", "COP"], ["MX", "MXN"], ["AR", "ARS"], ["GL", "USDT"]]);
  assert.equal(COUNTRIES.length, 7, "la lista completa no se toca (pedidos viejos)");
  for (const c of ["PEN", "CLP", "BRL", "USD"] as const) assert.equal(visibleCurrency(c), "USDT");
  assert.equal(visibleCurrency("MXN"), "MXN");
});
