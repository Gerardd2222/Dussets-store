import { test } from "node:test";
import assert from "node:assert/strict";
import { safeNextPath } from "../src/lib/safeNext.ts";
import { hashPassword, needsRehash, passwordProblem, verifyPassword } from "../src/server/domain/password.ts";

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

test("2FA (TOTP): vectores oficiales RFC 6238, ventana de ±30 s y sin reutilizar códigos", async () => {
  const { hotp, verifyTotp, base32Encode, base32Decode, totpStep } = await import("../src/server/domain/totp.ts");
  const key = Buffer.from("12345678901234567890");
  // RFC 6238, apéndice B (SHA-1), últimos 6 dígitos.
  assert.equal(hotp(key, totpStep(59 * 1000)), "287082");
  assert.equal(hotp(key, totpStep(1111111109 * 1000)), "081804");
  assert.equal(hotp(key, totpStep(1234567890 * 1000)), "005924");
  assert.deepEqual(base32Decode(base32Encode(key)), key);
  const secret = base32Encode(key);
  const at = 1234567890 * 1000;
  const step = verifyTotp(secret, "005924", { atMs: at });
  assert.equal(step, totpStep(at));
  assert.equal(verifyTotp(secret, "005924", { atMs: at + 30_000 }), totpStep(at), "acepta el intervalo anterior");
  assert.equal(verifyTotp(secret, "005924", { atMs: at + 90_000 }), null, "un código viejo no sirve");
  assert.equal(verifyTotp(secret, "005924", { atMs: at, lastStep: step }), null, "un código ya usado no sirve otra vez");
  assert.equal(verifyTotp(secret, "12345", { atMs: at }), null);
});

test("secretos cifrados: se recuperan con la clave correcta y fallan con otra o si los alteran", async () => {
  const { seal, open } = await import("../src/server/domain/secretBox.ts");
  const s = seal("JBSWY3DPEHPK3PXP", "clave-maestra-de-prueba-123456789", "totp");
  assert.doesNotMatch(s, /JBSWY3DPEHPK3PXP/);
  assert.equal(open(s, "clave-maestra-de-prueba-123456789", "totp"), "JBSWY3DPEHPK3PXP");
  assert.throws(() => open(s, "otra-clave-maestra-de-prueba-12345", "totp"));
  const parts = s.split(".");
  parts[3] = parts[3]!.slice(0, -2) + (parts[3]!.endsWith("A") ? "BB" : "AA");
  assert.throws(() => open(parts.join("."), "clave-maestra-de-prueba-123456789", "totp"), "detecta alteraciones");
});

test("contraseñas: se rechazan las filtradas y las palabras comunes con números alrededor", () => {
  for (const bad of ["Password123", "roblox1234", "Colombia2026!", "teamo123", "Roblox2026!", "123colombia", "qwertyuiop", "defghijk", "98765432"]) {
    assert.ok(passwordProblem(bad), `debería rechazar ${bad}`);
  }
  for (const ok of ["Cielo-Azul-2026", "tortuga verde salta", "Mi gato come 3 arepas"]) assert.equal(passwordProblem(ok), null, ok);
});
