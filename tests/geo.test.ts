import { test } from "node:test";
import assert from "node:assert/strict";
import { countryOfTimeZone, visitRows } from "../src/server/domain/geo.ts";

test("país por zona horaria, con nombres nuevos y antiguos", () => {
  const cases = { "America/Bogota": "CO", "America/Mexico_City": "MX", "America/Tijuana": "MX", "America/Argentina/Buenos_Aires": "AR", "America/Buenos_Aires": "AR", "America/Lima": "PE", "America/Santiago": "CL", "America/Sao_Paulo": "BR", "America/Caracas": "VE", "America/New_York": "US", "Europe/Madrid": "ES" };
  for (const [tz, cc] of Object.entries(cases)) assert.equal(countryOfTimeZone(tz), cc, tz);
  for (const bad of ["", "UTC", "No/Existe", "x".repeat(99), null]) assert.equal(countryOfTimeZone(bad), "ZZ");
});

test("tabla de visitas: respeta el periodo y une los pedidos", () => {
  const log = { "2026-12-01": { MX: { visit: 9 } }, "2026-12-30": { MX: { visit: 2, checkout: 1, help: 1 }, CO: { visit: 5 } } };
  const rows = visitRows(log, [{ country: "CO", day: "2026-12-30", paid: true }, { country: "CO", day: "2026-12-30", paid: false }, { country: "CO", day: "2026-12-01", paid: true }], "2026-12-24");
  assert.deepEqual(rows.map((r) => [r.name, r.visit, r.checkout, r.orders, r.paid, r.help]), [["Colombia", 5, 0, 2, 1, 0], ["México", 2, 1, 0, 0, 1]]);
});
