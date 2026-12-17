// Contraseñas de las cuentas de la tienda. Funciones puras (sin "server-only") para probarlas con node --test.
// scrypt con los parámetros mínimos que recomienda OWASP (N=2^17, r=8, p=1; ~128 MiB por cálculo).
// Node 22 no trae Argon2id sin dependencias nativas; scrypt es la otra opción recomendada por OWASP.
// Los hashes antiguos (N=2^14) siguen funcionando y se vuelven a calcular al entrar (needsRehash).
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

const N = 131_072;
const R = 8;
const P = 1;
const KEYLEN = 64;

import { COMMON_PASSWORDS, WEAK_BASES } from "./commonPasswords.ts";

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;
/** Usuario de la tienda: 3 a 20 letras, números, punto o guion bajo; empieza con letra o número. */
export const STORE_USERNAME = /^[a-zA-Z0-9][a-zA-Z0-9._]{2,19}$/;

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password.normalize("NFKC"), salt, KEYLEN, { N, r: R, p: P, maxmem: 256 * 1024 * 1024 });
  return `scrypt$${N}$${R}$${P}$${salt.toString("base64url")}$${hash.toString("base64url")}`;
}

export function verifyPassword(password: string, stored: string | undefined | null): boolean {
  if (!stored) return false;
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const [, n, r, p, saltB64, hashB64] = parts as [string, string, string, string, string, string];
  // Parámetros acotados: un hash manipulado no puede pedir un cálculo gigante.
  if (!/^\d+$/.test(n) || Number(n) > 1 << 20 || Number(r) > 16 || Number(p) > 4) return false;
  const expected = Buffer.from(hashB64, "base64url");
  const got = scryptSync(password.normalize("NFKC"), Buffer.from(saltB64, "base64url"), expected.length, { N: Number(n), r: Number(r), p: Number(p), maxmem: 256 * 1024 * 1024 });
  return got.length === expected.length && timingSafeEqual(got, expected);
}

// Contraseñas que aparecen primero en cualquier lista de filtraciones.

/** Devuelve el problema de la contraseña, o null si sirve. */
export function passwordProblem(password: string, ctx: { email?: string; username?: string } = {}): string | null {
  if (password.length < PASSWORD_MIN) return `Usa al menos ${PASSWORD_MIN} caracteres.`;
  if (password.length > PASSWORD_MAX) return `Usa como máximo ${PASSWORD_MAX} caracteres.`;
  const low = password.toLowerCase();
  if (COMMON_PASSWORDS.has(low) || /^(.)\1+$/.test(password)) return "Esa contraseña es muy fácil de adivinar.";
  // Una palabra muy común con solo números o símbolos alrededor ("Roblox2026!", "123colombia").
  const core = low.replace(/^[^a-zñ]+|[^a-zñ]+$/g, "");
  if (core.length >= 4 && WEAK_BASES.has(core)) return "Esa contraseña es muy fácil de adivinar: evita palabras comunes con números al final.";
  // Secuencias simples ("abcdefgh", "12345678" ya está, "98765432").
  if (/^(?:0123456789|1234567890|9876543210|abcdefghijklmnopqrstuvwxyz)/.test(low) || "abcdefghijklmnopqrstuvwxyz".includes(low) || "01234567890".includes(low) || "9876543210".includes(low)) return "Esa contraseña es una secuencia muy fácil de adivinar.";
  const local = ctx.email?.split("@")[0]?.toLowerCase();
  if ((ctx.username && low.includes(ctx.username.toLowerCase())) || (local && local.length >= 4 && low.includes(local))) {
    return "No uses tu usuario ni tu correo dentro de la contraseña.";
  }
  return null;
}

/** true si el hash usa parámetros más débiles que los actuales (se recalcula al entrar). */
export function needsRehash(stored: string | null | undefined): boolean {
  const parts = stored?.split("$");
  return !parts || parts.length !== 6 || parts[0] !== "scrypt" || Number(parts[1]) < N || Number(parts[2]) < R;
}
