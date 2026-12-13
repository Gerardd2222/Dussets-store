import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import { dlocalgoSignature, dlocalgoVerify, mpVerifySignature, wompiEventChecksum, wompiIntegritySignature, safeEqualHex, type WompiEvent } from "../src/server/payments/gateways/signatures.ts";

test("Wompi: firma de integridad igual al ejemplo de su documentación", () => {
  // docs.wompi.co → Widget & Checkout Web → Firma de integridad (ejemplo sin fecha de expiración)
  assert.equal(
    wompiIntegritySignature("sk8-438k4-xmxm392-sn2m", 2490000, "COP", "prod_integrity_Z5mMke9x0k8gpErbDqwrJXMqsI6SFli6"),
    "37c8407747e595535433ef8f6a811d853cd943046624a0ec04662b17bbf33bf5",
  );
  // Con expiración, la fecha va entre la moneda y el secreto.
  const withExp = wompiIntegritySignature("ref1", 100, "COP", "s", "2026-12-13T10:00:00.000Z");
  assert.equal(withExp, createHash("sha256").update("ref1100COP2026-12-13T10:00:00.000Zs").digest("hex"));
});

test("Wompi: checksum del evento usa properties + timestamp + secreto", () => {
  const ev: WompiEvent = {
    event: "transaction.updated",
    data: { transaction: { id: "1234-1610641025-49201", status: "APPROVED", amount_in_cents: 4490000, currency: "COP", reference: "att_1" } },
    signature: { properties: ["transaction.id", "transaction.status", "transaction.amount_in_cents"] },
    timestamp: 1530291411,
  };
  const expected = createHash("sha256").update("1234-1610641025-49201APPROVED44900001530291411sec").digest("hex");
  assert.equal(wompiEventChecksum(ev, "sec"), expected);
  assert.notEqual(wompiEventChecksum(ev, "otro"), expected);
  assert.equal(wompiEventChecksum({ ...ev, timestamp: undefined }, "sec"), null);
});

test("Mercado Pago: x-signature válida, alterada, vieja o sin datos", () => {
  const key = "mp-secret";
  const ts = "1765600000";
  const manifest = "id:abc123;request-id:req-1;ts:1765600000;";
  const v1 = createHmac("sha256", key).update(manifest).digest("hex");
  const now = 1765600000 + 10;
  assert.ok(mpVerifySignature(`ts=${ts},v1=${v1}`, "req-1", "ABC123", key, now), "data.id se pasa a minúsculas");
  assert.ok(!mpVerifySignature(`ts=${ts},v1=${v1}`, "req-2", "abc123", key, now), "otro request-id");
  assert.ok(!mpVerifySignature(`ts=${ts},v1=${v1}`, "req-1", "abc124", key, now), "otro id");
  assert.ok(!mpVerifySignature(`ts=${ts},v1=${v1}`, "req-1", "abc123", "otra", now), "otra clave");
  assert.ok(!mpVerifySignature(`ts=${ts},v1=${v1}`, "req-1", "abc123", key, now + 3600), "fuera de la ventana de 5 min");
  assert.ok(!mpVerifySignature(null, "req-1", "abc123", key, now));
  assert.ok(!mpVerifySignature(`ts=${ts},v1=${v1}`, "req-1", "abc123", "", now), "sin secreto configurado nunca se acepta");
});

test("dLocal Go: Authorization V2-HMAC-SHA256 sobre API_KEY + cuerpo crudo", () => {
  const body = '{"payment_id":"DP-1234"}';
  const sig = dlocalgoSignature(body, "api_key", "secret_key");
  assert.equal(sig, createHmac("sha256", "secret_key").update("api_key" + body).digest("hex"));
  assert.ok(dlocalgoVerify(`V2-HMAC-SHA256, Signature: ${sig}`, body, "api_key", "secret_key"));
  assert.ok(!dlocalgoVerify(`V2-HMAC-SHA256, Signature: ${sig}`, body + " ", "api_key", "secret_key"), "cuerpo alterado");
  assert.ok(!dlocalgoVerify(`Bearer ${sig}`, body, "api_key", "secret_key"), "formato de cabecera");
  assert.ok(!dlocalgoVerify(`V2-HMAC-SHA256, Signature: ${sig}`, body, "", ""), "sin claves no se acepta");
});

test("comparación hexadecimal en tiempo constante", () => {
  assert.ok(safeEqualHex("ABcd", "abcd"));
  assert.ok(!safeEqualHex("abcd", "abce"));
  assert.ok(!safeEqualHex("abcd", "abc"));
  assert.ok(!safeEqualHex("zz", "zz"));
});
