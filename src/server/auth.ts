import "server-only";
import { createHash, createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { audit, mutateDb, newId, readDb, type User } from "./store.ts";
import { DomainError } from "./errors.ts";

// Acceso de clientes sin contraseña: se pide un código de 6 dígitos por correo.
// Sin proveedor de correo conectado (EMAIL_PROVIDER vacío), la demo devuelve el código en pantalla,
// marcado como demostración. En producción, el código solo viaja por correo.

const COOKIE = "ds_session";
const MAX_AGE = 60 * 60 * 24 * 30;
const CODE_TTL_MS = 10 * 60_000;

function secret(): string {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error("SESSION_SECRET debe tener al menos 32 caracteres");
  return s;
}

const sign = (payload: string) => createHmac("sha256", secret()).update(`user:${payload}`).digest("base64url");
const hashCode = (email: string, code: string) => createHash("sha256").update(`${secret()}:${email}:${code}`).digest("hex");

export const emailDeliveryConfigured = () => !!process.env.EMAIL_PROVIDER;

export const requestCodeSchema = z.object({ email: z.string().trim().toLowerCase().max(254).email("Escribe un correo válido") });
export const verifyCodeSchema = requestCodeSchema.extend({ code: z.string().trim().regex(/^\d{6}$/, "El código tiene 6 dígitos") });

export async function requestLoginCode(email: string): Promise<{ demoCode: string | null }> {
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await mutateDb((db) => {
    db.loginCodes = db.loginCodes.filter((c) => c.email !== email && Date.parse(c.expiresAt) > Date.now());
    db.loginCodes.push({ email, codeHash: hashCode(email, code), expiresAt: new Date(Date.now() + CODE_TTL_MS).toISOString(), attempts: 0 });
  });
  if (emailDeliveryConfigured()) {
    // Punto de integración: enviar `code` por correo con el proveedor elegido. No se devuelve al navegador.
    return { demoCode: null };
  }
  return { demoCode: code };
}

export async function verifyLoginCode(email: string, code: string): Promise<User> {
  const user = await mutateDb((db) => {
    const entry = db.loginCodes.find((c) => c.email === email);
    if (!entry || Date.parse(entry.expiresAt) < Date.now()) throw new DomainError("code", "El código venció. Pide uno nuevo.", 400);
    entry.attempts += 1;
    if (entry.attempts > 5) {
      db.loginCodes = db.loginCodes.filter((c) => c !== entry);
      throw new DomainError("code", "Demasiados intentos. Pide un código nuevo.", 429);
    }
    const a = Buffer.from(entry.codeHash);
    const b = Buffer.from(hashCode(email, code));
    if (a.length !== b.length || !timingSafeEqual(a, b)) throw new DomainError("code", "Código incorrecto.", 400);
    db.loginCodes = db.loginCodes.filter((c) => c !== entry);
    let u = db.users.find((x) => x.email === email);
    if (!u) {
      u = { id: newId("u_"), email, createdAt: new Date().toISOString(), role: "customer", prefs: { currency: "COP", language: "es" }, notificationsSeenAt: null };
      db.users.push(u);
      audit(db, "system", "user.create", u.id);
    }
    return u;
  });
  const exp = Date.now() + MAX_AGE * 1000;
  const payload = `${user.id}.${exp}`;
  (await cookies()).set(COOKIE, `${payload}.${sign(payload)}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE,
  });
  return user;
}

export async function signOut(): Promise<void> {
  (await cookies()).delete(COOKIE);
}

/** Usuario de la sesión, o null. La cookie está firmada: el navegador no puede cambiar el id. */
export async function currentUser(): Promise<User | null> {
  const raw = (await cookies()).get(COOKIE)?.value;
  if (!raw) return null;
  const parts = raw.split(".");
  if (parts.length !== 3) return null;
  const [id, exp, sig] = parts as [string, string, string];
  let good: string;
  try {
    good = sign(`${id}.${exp}`);
  } catch {
    return null;
  }
  const a = Buffer.from(sig);
  const b = Buffer.from(good);
  if (a.length !== b.length || !timingSafeEqual(a, b) || Number(exp) < Date.now()) return null;
  const db = await readDb();
  return db.users.find((u) => u.id === id) ?? null;
}

export async function requireUser(): Promise<User> {
  const u = await currentUser();
  if (!u) throw new DomainError("auth", "Entra a tu cuenta para continuar.", 401);
  return u;
}

/** Para páginas: sin sesión, redirige a entrar (en lugar de lanzar un error). */
export async function pageUser(next = "/cuenta"): Promise<User> {
  const u = await currentUser();
  if (!u) redirect(`/entrar?next=${encodeURIComponent(next)}`);
  return u;
}
