import { test } from "node:test";
import assert from "node:assert/strict";
import { safeNextPath } from "../src/lib/safeNext.ts";
import { hashPassword, needsRehash, verifyPassword } from "../src/server/domain/password.ts";

test("redirección después de entrar: solo rutas internas", () => {
  for (const ok of ["/cuenta", "/checkout", "/cuenta/pedidos/DS-ABC123", "/robux?net=2000&method=gamepass"]) assert.equal(safeNextPath(ok), ok, ok);
  for (const bad of ["//evil.com", "/\\evil.com", "https://evil.com", "javascript:alert(1)", "/ evil", "evil", "", "/\\/evil.com", "/%0d%0a\\x"]) {
    assert.equal(safeNextPath(bad), "/cuenta", bad);
  }
  assert.equal(safeNextPath("/" + "a".repeat(600)), "/cuenta", "longitud acotada");
});

test("contraseñas: parámetros OWASP, rehash de hashes antiguos y hashes manipulados", () => {
  const h = hashPassword("Cielo-Azul-2026");
  assert.match(h, /^scrypt\$131072\$8\$1\$/);
  assert.equal(needsRehash(h), false);
  assert.equal(needsRehash("scrypt$16384$8$1$AAAA$BBBB"), true, "los antiguos se recalculan al entrar");
  assert.equal(needsRehash(undefined), true);
  // Un hash con parámetros enormes no dispara un cálculo gigante (denegación de servicio).
  assert.equal(verifyPassword("x", "scrypt$1099511627776$8$1$AAAAAAAAAAAAAAAAAAAAAA$" + "A".repeat(86)), false);
  assert.equal(verifyPassword("x", "scrypt$abc$8$1$AAAA$BBBB"), false);
});

test("cuentas de administración: máximo 2, sin duplicados; si no cumple, nadie es admin", async () => {
  const { parseAdminEmails } = await import("../src/server/domain/adminList.ts");
  assert.deepEqual(parseAdminEmails(undefined), { emails: [], problem: null });
  assert.deepEqual(parseAdminEmails(" Dueno@Gmail.com , socio@gmail.com ").emails, ["dueno@gmail.com", "socio@gmail.com"]);
  assert.deepEqual(parseAdminEmails("a@x.co,A@x.co").emails, ["a@x.co"], "duplicados cuentan una vez");
  const three = parseAdminEmails("a@x.co,b@x.co,c@x.co");
  assert.deepEqual(three.emails, [], "con 3 correos el panel queda cerrado");
  assert.match(three.problem!, /máximo es 2/);
  assert.deepEqual(parseAdminEmails("a@x.co,no-es-correo").emails, [], "un correo inválido cierra el panel");
});
