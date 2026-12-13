// Contraseñas de las cuentas de la tienda. Funciones puras (sin "server-only") para probarlas con node --test.
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

const N = 16384;
const R = 8;
const P = 1;
const KEYLEN = 64;

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;
/** Usuario de la tienda: 3 a 20 letras, números, punto o guion bajo; empieza con letra o número. */
export const STORE_USERNAME = /^[a-zA-Z0-9][a-zA-Z0-9._]{2,19}$/;

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password.normalize("NFKC"), salt, KEYLEN, { N, r: R, p: P, maxmem: 64 * 1024 * 1024 });
  return `scrypt$${N}$${R}$${P}$${salt.toString("base64url")}$${hash.toString("base64url")}`;
}

export function verifyPassword(password: string, stored: string | undefined | null): boolean {
  if (!stored) return false;
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const [, n, r, p, saltB64, hashB64] = parts as [string, string, string, string, string, string];
  const expected = Buffer.from(hashB64, "base64url");
  const got = scryptSync(password.normalize("NFKC"), Buffer.from(saltB64, "base64url"), expected.length, { N: Number(n), r: Number(r), p: Number(p), maxmem: 64 * 1024 * 1024 });
  return got.length === expected.length && timingSafeEqual(got, expected);
}

// Contraseñas que aparecen primero en cualquier lista de filtraciones.
const COMMON = new Set(["12345678", "123456789", "1234567890", "password", "password1", "contraseña", "contrasena", "qwertyui", "qwerty123", "11111111", "00000000", "iloveyou", "roblox123", "robux1234", "abcdefgh", "abc12345", "dussets123"]);

/** Devuelve el problema de la contraseña, o null si sirve. */
export function passwordProblem(password: string, ctx: { email?: string; username?: string } = {}): string | null {
  if (password.length < PASSWORD_MIN) return `Usa al menos ${PASSWORD_MIN} caracteres.`;
  if (password.length > PASSWORD_MAX) return `Usa como máximo ${PASSWORD_MAX} caracteres.`;
  const low = password.toLowerCase();
  if (COMMON.has(low) || /^(.)\1+$/.test(password)) return "Esa contraseña es muy fácil de adivinar.";
  const local = ctx.email?.split("@")[0]?.toLowerCase();
  if ((ctx.username && low.includes(ctx.username.toLowerCase())) || (local && local.length >= 4 && low.includes(local))) {
    return "No uses tu usuario ni tu correo dentro de la contraseña.";
  }
  return null;
}
