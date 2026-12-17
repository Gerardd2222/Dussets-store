// Entrada al panel en las pruebas: cuenta de ADMIN_EMAILS + código de 6 dígitos de su "app de autenticación".
// El servidor de pruebas se arranca con ADMIN_EMAILS=admin-e2e@test.dev,socio-e2e@test.dev y E2E_TOTP_REUSE=1.
import { createHmac } from "node:crypto";
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";

export const ADMIN_EMAILS = ["admin-e2e@test.dev", "socio-e2e@test.dev"];
const PASS = "Panel-Prueba-2026!";
const SECRETS = ".data/e2e-admin-totp.json";
const SENSITIVE = new Set(["refund", "transferAccounts", "rate", "price", "rewards", "settings", "payments"]);

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
function b32(s) {
  let bits = 0, value = 0;
  const out = [];
  for (const ch of s.replace(/\s/g, "")) {
    value = (value << 5) | B32.indexOf(ch);
    bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}
/** Código actual, igual que una app de autenticación. */
export function totp(secret, atMs = Date.now()) {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(Math.floor(atMs / 30000)));
  const h = createHmac("sha1", b32(secret)).update(msg).digest();
  const o = h[h.length - 1] & 15;
  return String((((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1e6).padStart(6, "0");
}
const loadSecrets = () => (existsSync(SECRETS) ? JSON.parse(readFileSync(SECRETS, "utf8")) : {});
function saveSecret(email, secret) {
  mkdirSync(".data", { recursive: true });
  writeFileSync(SECRETS, JSON.stringify({ ...loadSecrets(), [email]: secret }));
}

export async function signInAccount(c, email) {
  const login = await c.call("/api/auth/login", { identifier: email, password: PASS });
  if (login.status === 200) return login;
  return c.call("/api/auth/register", { email, username: email.split("@")[0].replace(/[^a-z0-9]/gi, "_").slice(0, 20), password: PASS, acceptTerms: true });
}

/** Deja a `c` con sesión de administración y agrega el código a las acciones sensibles. */
export async function adminSignIn(c, token, email = ADMIN_EMAILS[0]) {
  const acc = await signInAccount(c, email);
  if (acc.status !== 200) throw new Error(`No se pudo entrar con la cuenta de administración: ${acc.status} ${acc.text}`);
  let secret = loadSecrets()[email];
  if (!secret) {
    const enroll = await c.call("/api/admin/session", { token });
    if (!enroll.json?.enroll) return enroll; // p. ej. clave incorrecta: lo comprueba la prueba
    secret = enroll.json.enroll.secret;
    saveSecret(email, secret);
  }
  const r = await c.call("/api/admin/session", { otp: totp(secret) });
  const call = c.call;
  c.otp = () => totp(secret);
  c.call = (path, body, ...rest) => call(path, path === "/api/admin" && body && SENSITIVE.has(body.action) && !("otp" in body) ? { ...body, otp: totp(secret) } : body, ...rest);
  return r;
}
