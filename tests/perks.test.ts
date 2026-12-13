import { test } from "node:test";
import assert from "node:assert/strict";
import { annualSavingPct, bpsOf, DEFAULT_MEMBERSHIP, DEFAULT_REFERRAL, extendUntil, isMember, membershipPrice, normalizeCode, purchaseDiscount, REFERRAL_CODE, suggestCode } from "../src/server/domain/perks.ts";

test("membresía: primer mes 8.000, luego 14.900; anual con ahorro", () => {
  assert.equal(membershipPrice("monthly", false, DEFAULT_MEMBERSHIP), 8_000);
  assert.equal(membershipPrice("monthly", true, DEFAULT_MEMBERSHIP), 14_900);
  assert.equal(membershipPrice("annual", false, DEFAULT_MEMBERSHIP), 119_000);
  assert.equal(annualSavingPct(DEFAULT_MEMBERSHIP), 33, "119.000 frente a 12 × 14.900 = 178.800");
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
