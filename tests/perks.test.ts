import { test } from "node:test";
import assert from "node:assert/strict";
import { annualSavingPct, bpsOf, checkPromo, DEFAULT_MEMBERSHIP, DEFAULT_PROMOS, DEFAULT_REFERRAL, extendUntil, isMember, membershipPrice, membershipPricesIn, normalizeCode, purchaseDiscount, REFERRAL_CODE, suggestCode } from "../src/server/domain/perks.ts";
import { ROBUX_PRICES } from "../src/server/domain/robuxPrices.ts";

test("membresía: primer mes 8.000, luego 14.900; anual con ahorro", () => {
  assert.equal(membershipPrice("monthly", false, DEFAULT_MEMBERSHIP), 8_000);
  assert.equal(membershipPrice("monthly", true, DEFAULT_MEMBERSHIP), 14_900);
  assert.equal(membershipPrice("annual", false, DEFAULT_MEMBERSHIP), 119_000);
  assert.equal(annualSavingPct(DEFAULT_MEMBERSHIP), 33, "119.000 frente a 12 × 14.900 = 178.800");
});

test("membresía en otras monedas: cada moneda con precio propio; sin precio, no se vende", () => {
  assert.deepEqual(membershipPricesIn(DEFAULT_MEMBERSHIP, "COP"), { firstMonthMinor: 8_000, monthlyMinor: 14_900, annualMinor: 119_000 });
  for (const c of ["MXN", "USD", "USDT", "PEN", "CLP", "ARS", "BRL"] as const) {
    const p = membershipPricesIn(DEFAULT_MEMBERSHIP, c);
    assert.ok(p, `Plus tiene precio en ${c}`);
    assert.ok(p.firstMonthMinor < p.monthlyMinor && p.monthlyMinor < p.annualMinor, `${c}: primer mes < mes < año`);
    assert.ok(p.annualMinor < p.monthlyMinor * 12, `${c}: el anual ahorra frente a 12 meses`);
  }
  assert.equal(membershipPrice("monthly", false, membershipPricesIn(DEFAULT_MEMBERSHIP, "MXN")!), 4_500, "MXN 45,00 el primer mes");
  assert.equal(membershipPricesIn({ ...DEFAULT_MEMBERSHIP, prices: {} }, "MXN"), null);
});

test("Robux en BRL: precios de Colombia con el dólar a 3.500 COP (27.000 → 43,90; 26.000 desde 2.000 → 42,20; Grupo 40,60)", () => {
  const b = ROBUX_PRICES.BRL!;
  assert.equal(b.minorPer1000?.gamepass, 4_390);
  assert.equal(b.minorPer1000?.group, 4_060);
  assert.deepEqual(b.tiers?.gamepass, [{ fromRobux: 2_000, minorPer1000: 4_220 }]);
});

test("código DUSSETSCHRISTMAS: 5 %, hasta el 1 de enero en Colombia y una vez por cliente", () => {
  const at = (iso: string) => Date.parse(iso);
  const ok = checkPromo(DEFAULT_PROMOS, " dussetschristmas ", [], at("2026-12-20T12:00:00Z"));
  assert.ok(ok.ok && ok.promo.bps === 500, "acepta minúsculas y espacios");
  assert.ok(checkPromo(DEFAULT_PROMOS, "DUSSETSCHRISTMAS", [], at("2027-01-02T04:59:00Z")).ok, "11:59 p. m. del 1 de enero en Colombia todavía vale");
  const late = checkPromo(DEFAULT_PROMOS, "DUSSETSCHRISTMAS", [], at("2027-01-02T05:00:00Z"));
  assert.ok(!late.ok && /venció/.test(late.message));
  const used = checkPromo(DEFAULT_PROMOS, "DUSSETSCHRISTMAS", ["DUSSETSCHRISTMAS"], at("2026-12-20T12:00:00Z"));
  assert.ok(!used.ok && /Ya usaste/.test(used.message));
  assert.ok(!checkPromo(DEFAULT_PROMOS, "OTRO", [], at("2026-12-20T12:00:00Z")).ok);
  // No se suma: el mayor gana; a igualdad con el de amigo, el código no se gasta.
  assert.deepEqual(purchaseDiscount(100_000, { referralFirstPurchase: false, memberWelcome: false, promoBps: 500 }, DEFAULT_REFERRAL, DEFAULT_MEMBERSHIP), { discountMinor: 5_000, reason: "promo" });
  assert.equal(purchaseDiscount(100_000, { referralFirstPurchase: true, memberWelcome: false, promoBps: 500 }, DEFAULT_REFERRAL, DEFAULT_MEMBERSHIP).reason, "referral");
});

test("membresía: el periodo se suma desde hoy o desde el vencimiento vigente", () => {
  const now = new Date("2026-12-13T10:00:00Z");
  assert.equal(extendUntil(null, "monthly", now), "2027-01-13T10:00:00.000Z");
  assert.equal(extendUntil("2027-01-13T10:00:00.000Z", "annual", now), "2028-01-13T10:00:00.000Z", "renovar antes de vencer no pierde días");
  assert.equal(extendUntil("2026-01-01T00:00:00.000Z", "monthly", now), "2027-01-13T10:00:00.000Z", "vencida: cuenta desde hoy");
  assert.ok(isMember({ plan: "monthly", since: "", until: "2027-01-01T00:00:00Z", welcomeUsed: false }, now.getTime()));
  assert.ok(!isMember({ plan: "monthly", since: "", until: "2026-01-01T00:00:00Z", welcomeUsed: false }, now.getTime()));
  assert.ok(!isMember(null));
});

test("descuentos: el mayor entre referido y bienvenida, nunca sumados", () => {
  const r = purchaseDiscount(100_000, { referralFirstPurchase: true, memberWelcome: true }, DEFAULT_REFERRAL, DEFAULT_MEMBERSHIP);
  assert.equal(r.discountMinor, 5_000);
  assert.equal(purchaseDiscount(100_000, { referralFirstPurchase: false, memberWelcome: true }, DEFAULT_REFERRAL, DEFAULT_MEMBERSHIP).reason, "member_welcome");
  assert.deepEqual(purchaseDiscount(100_000, { referralFirstPurchase: false, memberWelcome: false }, DEFAULT_REFERRAL, DEFAULT_MEMBERSHIP), { discountMinor: 0, reason: null });
  assert.equal(purchaseDiscount(100_000, { referralFirstPurchase: true, memberWelcome: false }, { ...DEFAULT_REFERRAL, enabled: false }, DEFAULT_MEMBERSHIP).discountMinor, 0);
  assert.equal(bpsOf(12_345, 500), 617, "redondeo hacia abajo");
  assert.equal(bpsOf(-5, 500), 0);
});

test("códigos de referido", () => {
  assert.equal(normalizeCode(" gabo-90105 "), "GABO90105");
  assert.ok(REFERRAL_CODE.test("GABO"));
  assert.ok(!REFERRAL_CODE.test("ABC"));
  const taken = new Set(["GABO", "GABO2"]);
  assert.equal(suggestCode("gabo", (c) => taken.has(c)), "GABO3");
  assert.equal(suggestCode("ab", () => false), "ABPL");
});

test("referidos: 10 % para el amigo hasta el 6 de enero (hora Colombia) y luego vuelve solo a 5 %", async () => {
  const { referralNow, DEFAULT_REFERRAL } = await import("../src/server/domain/perks.ts");
  const at = (iso: string) => referralNow(DEFAULT_REFERRAL, Date.parse(iso));
  assert.equal(at("2026-12-28T12:00:00Z").friendDiscountBps, 1_000);
  assert.equal(at("2026-12-28T12:00:00Z").commissionBps, 500, "quien invita sigue en 5 %");
  assert.equal(at("2027-01-06T23:59:00-05:00").friendDiscountBps, 1_000);
  assert.equal(at("2027-01-07T00:00:00-05:00").friendDiscountBps, 500);
  assert.equal(referralNow({ ...DEFAULT_REFERRAL, friendDiscountBps: 1_500 }, 0).friendDiscountBps, 1_500, "nunca baja lo configurado");
});
