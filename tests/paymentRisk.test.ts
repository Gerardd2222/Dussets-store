import { test } from "node:test";
import assert from "node:assert/strict";
import { DLOCAL_METHOD_IDS, DLOCAL_RATES, dlocalCharge, dlocalCost } from "../src/server/domain/dlocalFees.ts";
import { isFullName, isRiskyMethod, newCustomerBlock } from "../src/server/domain/paymentRisk.ts";
import { ROBUX_PRICES } from "../src/server/domain/robuxPrices.ts";
import { basePer1000 } from "../src/server/domain/robux.ts";

test("dLocal Go: con el cargo siempre llega el precio completo y el total es un número limpio", () => {
  const usd = basePer1000("gamepass", ROBUX_PRICES.USD!);
  for (const c of Object.values(DLOCAL_RATES)) {
    const per1000 = basePer1000("gamepass", ROBUX_PRICES[c!.currency]!);
    for (const fxBps of [0, 250]) {
      const o = { minorPerUsd: (per1000 / usd) * 100, fxBps };
      for (const m of DLOCAL_METHOD_IDS) {
        for (const robux of [200, 333, 500, 1000, 7777, 100_000]) {
          const base = Math.round((per1000 * robux) / 1000);
          const total = base + dlocalCharge(m, base, c!.currency, o);
          assert.ok(total - dlocalCost(m, total, c!.currency, o) >= base, `${c!.currency} ${m} ${robux}: falta dinero`);
          assert.equal(total % c!.step, 0, `${c!.currency} ${m}: total sin redondear`);
          const less = total - 2 * c!.step;
          assert.ok(less - dlocalCost(m, less, c!.currency, o) < base, `${c!.currency} ${m} ${robux}: se cobra de más`);
        }
      }
    }
  }
});

test("dLocal Go: PSE en Colombia para 13.500 pesos (0,20 USD + 1,99 % + IVA de la comisión)", () => {
  // (13.500 + 700 × 1,19) / (1 − 0,0199 × 1,19) = 14.682 → 14.700
  assert.equal(dlocalCharge("dlocalgo", 13_500, "COP", { minorPerUsd: 3_500 }), 1_200);
  assert.equal(dlocalCharge("dlocalgo", 0, "COP", { minorPerUsd: 3_500 }), 0);
  assert.throws(() => dlocalCharge("dlocalgo", 100, "USDT", { minorPerUsd: 100 }), RangeError);
});

test("medios con contracargos: tarjeta sí; PSE, Pix, efectivo y transferencia directa no; Webpay de Chile sí", () => {
  assert.ok(isRiskyMethod("dlocalgo_card", "CO"));
  assert.ok(isRiskyMethod("dlocalgo", "CL"));
  assert.ok(isRiskyMethod("paypal", "GL"));
  for (const c of ["CO", "MX", "PE", "AR", "BR"] as const) assert.ok(!isRiskyMethod("dlocalgo", c));
  for (const m of ["dlocalgo_cash", "transferencia", "binance"] as const) assert.ok(!isRiskyMethod(m, "CL"));
});

test("titular: nombre y apellido", () => {
  assert.ok(isFullName("José Pérez"));
  assert.ok(!isFullName("José"));
  assert.ok(!isFullName("a b"));
});

test("clientes nuevos: máximo diario hasta tener 2 pedidos entregados", () => {
  assert.equal(newCustomerBlock({ completed: 0, used: 0, value: 2000, max: 2000 }), null);
  assert.match(newCustomerBlock({ completed: 1, used: 1500, value: 600, max: 2000 })!, /2\.000 Robux/);
  assert.equal(newCustomerBlock({ completed: 2, used: 0, value: 90_000, max: 2000 }), null);
});

test("dLocal Go: cada país ve el nombre de sus medios", async () => {
  const { localMethodName } = await import("../src/server/domain/dlocalFees.ts");
  assert.equal(localMethodName("dlocalgo", "General", "COP"), "PSE · transferencia bancaria");
  assert.equal(localMethodName("dlocalgo_cash", "General", "MXN"), "Efectivo · OXXO");
  assert.equal(localMethodName("dlocalgo", "General", "USD"), "General");
  assert.equal(localMethodName("transferencia", "Nequi", "COP"), "Nequi");
});
