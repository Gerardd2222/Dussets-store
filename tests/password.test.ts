import { test } from "node:test";
import assert from "node:assert/strict";
import { hashPassword, passwordProblem, STORE_USERNAME, verifyPassword } from "../src/server/domain/password.ts";

test("contraseñas: hash con sal, verificación correcta e incorrecta", () => {
  const h1 = hashPassword("Cielo-Azul-2026");
  const h2 = hashPassword("Cielo-Azul-2026");
  assert.match(h1, /^scrypt\$131072\$8\$1\$[\w-]+\$[\w-]+$/);
  assert.notEqual(h1, h2, "cada hash lleva su propia sal");
  assert.ok(verifyPassword("Cielo-Azul-2026", h1));
  assert.ok(!verifyPassword("cielo-azul-2026", h1));
  assert.ok(!verifyPassword("", h1));
  assert.ok(!verifyPassword("x", undefined));
  assert.ok(!verifyPassword("x", "texto-plano"));
});

test("contraseñas: reglas mínimas", () => {
  assert.match(passwordProblem("corta1") ?? "", /al menos 8/);
  assert.match(passwordProblem("12345678") ?? "", /fácil/);
  assert.match(passwordProblem("aaaaaaaaaa") ?? "", /fácil/);
  assert.match(passwordProblem("gabo90105segura", { username: "gabo90105" }) ?? "", /usuario/);
  assert.match(passwordProblem("migabriel!2026", { email: "gabriel@correo.com" }) ?? "", /correo/);
  assert.equal(passwordProblem("Cielo-Azul-2026", { username: "gabo", email: "g@x.co" }), null);
  assert.match(passwordProblem("x".repeat(129)) ?? "", /máximo/);
});

test("usuario de la tienda", () => {
  for (const ok of ["gabo", "Gabo_90105", "ana.maria", "a1b"]) assert.ok(STORE_USERNAME.test(ok), ok);
  for (const bad of ["ab", "_gabo", ".gabo", "gabo con espacio", "gabo@x", "a".repeat(21)]) assert.ok(!STORE_USERNAME.test(bad), bad);
});
