import "server-only";
import { PWNED_MESSAGE, timesPwned } from "./pwned.ts";
import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { audit, mutateDb, newId, readDb, type User } from "./store.ts";
import { DomainError } from "./errors.ts";
import { emailProvider, loginCodeEmail, resetPasswordEmail, sendEmail } from "./email.ts";
import { sessionSecret } from "./config.ts";
import { claimGuestsIn, createGuestIn, guestsOf, validOrderToken } from "./guests.ts";
import { rateLimit } from "./security.ts";
import { linkReferral, REF_COOKIE } from "./referrals.ts";
import { cookieName, cookieOptions, createSession, createSessionIn, readSession, revokeAllIn, revokeSession } from "./sessions.ts";
import { hashPassword, needsRehash, passwordProblem, PASSWORD_MAX, STORE_USERNAME, verifyPassword } from "./domain/password.ts";

// Acceso de clientes:
//  - correo o usuario + contraseña (scrypt), con bloqueo temporal tras varios intentos fallidos;
//  - código de 6 dígitos por correo (también sirve para cuentas sin contraseña);
//  - recuperación con enlace de un solo uso (30 min); restablecer cierra las demás sesiones.
// Sin proveedor de correo (EMAIL_PROVIDER vacío), la demo muestra el código o el enlace en pantalla,
// marcado como demostración. En producción solo viajan por correo.

const MAX_AGE = 60 * 60 * 24 * 30;
const CODE_TTL_MS = 10 * 60_000;

const secret = () => sessionSecret();

const hashCode = (email: string, code: string) => createHash("sha256").update(`${secret()}:${email}:${code}`).digest("hex");

export const emailDeliveryConfigured = () => emailProvider() !== null;

/**
 * Dirección pública para los enlaces de los correos. En producción SOLO PUBLIC_URL: tomarla de la
 * petición permitiría a un atacante, con una cabecera Host falsa, recibir el enlace de otra persona.
 */
export function publicBase(origin: string): string {
  const env = process.env.PUBLIC_URL?.replace(/\/+$/, "");
  if (env) return env;
  if (process.env.NODE_ENV === "production") throw new DomainError("config", "Falta PUBLIC_URL para enviar correos.", 503);
  return origin.replace(/\/+$/, "");
}
/**
 * Atajos de la demo (mostrar el código o el enlace en pantalla): SOLO fuera de producción. En producción,
 * mostrarlos dejaría entrar a cualquier cuenta escribiendo su correo. Sin correo conectado, en producción
 * esas dos opciones responden "no disponible" y se entra con contraseña.
 */
const demoShortcuts = () => !emailDeliveryConfigured() && process.env.NODE_ENV !== "production";
const GUEST_NO = "Estás comprando sin cuenta. Crea la tuya para usar esta opción: tus pedidos se conservan.";
const NO_EMAIL = "Esta opción necesita el envío de correos, que aún no está conectado. Entra con tu contraseña.";

export const requestCodeSchema = z.object({ email: z.string().trim().toLowerCase().max(254).email("Escribe un correo válido") });
export const verifyCodeSchema = requestCodeSchema.extend({ code: z.string().trim().regex(/^\d{6}$/, "El código tiene 6 dígitos") });

export async function requestLoginCode(email: string, origin = "http://localhost:3000"): Promise<{ demoCode: string | null }> {
  if (!emailDeliveryConfigured() && !demoShortcuts()) throw new DomainError("email_unavailable", NO_EMAIL, 503);
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await mutateDb((db) => {
    db.loginCodes = db.loginCodes.filter((c) => c.email !== email && Date.parse(c.expiresAt) > Date.now());
    db.loginCodes.push({ email, codeHash: hashCode(email, code), expiresAt: new Date(Date.now() + CODE_TTL_MS).toISOString(), attempts: 0 });
  });
  if (emailDeliveryConfigured()) {
    // El código viaja solo por correo; nunca al navegador.
    await sendEmail(loginCodeEmail({ to: email, code, base: publicBase(origin), minutes: CODE_TTL_MS / 60_000 })).catch(() => {
      throw new DomainError("email_failed", "No pudimos enviar el correo. Intenta de nuevo en un momento.", 502);
    });
    return { demoCode: null };
  }
  return { demoCode: code };
}

export async function verifyLoginCode(email: string, code: string): Promise<User> {
  const refCode = (await cookies()).get(REF_COOKIE)?.value ?? null;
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
      linkReferral(db, u, refCode);
    }
    // Con una contraseña sin comprobar no se marca: pudo ponerla otra persona (ver social.ts).
    if (!u.passwordHash) u.emailVerifiedAt ??= new Date().toISOString();
    return u;
  });
  await startSession(user);
  return user;
}

/** Abre una sesión en el servidor y entrega solo su identificador aleatorio en la cookie. */
export async function startSession(user: User, token?: string): Promise<void> {
  // Lo que compró como invitado (en este navegador o con este correo ya comprobado) pasa a su cuenta.
  if (!user.guest) {
    const before = await currentUser();
    const guestId = before?.guest ? before.id : null;
    if (guestsOf(await readDb(), user, guestId).length) await mutateDb((db) => claimGuestsIn(db, user.id, guestId));
  }
  const t = token ?? (await createSession("user", user.id, MAX_AGE));
  (await cookies()).set(cookieName("user"), t, cookieOptions("user", MAX_AGE));
}

// ---------- Compra sin registro ----------

export const guestSchema = z.object({
  email: z.string().trim().toLowerCase().max(254).email("Escribe un correo válido"),
  acceptTerms: z.literal(true, { message: "Acepta los términos para continuar." }),
});

export async function startGuest(email: string): Promise<void> {
  if (await currentUser()) return; // ya hay sesión: se compra con ella
  await startSession(await mutateDb((db) => createGuestIn(db, email)));
}

/** Enlace del correo: abre solo ese pedido de invitado. Si el pedido ya está en una cuenta, hay que entrar a ella. */
export async function followOrder(code: string, token: string, origin: string): Promise<Response> {
  const base = publicBase(origin);
  const go = (path: string) => new Response(null, { status: 302, headers: { location: `${base}${path}`, "cache-control": "no-store", "referrer-policy": "no-referrer" } });
  if (!(await rateLimit("order-link", 30, 10 * 60_000))) return go("/entrar");
  const db = await readDb();
  const o = db.orders.find((x) => x.code === code.toUpperCase());
  if (!o || !validOrderToken(o.id, token)) return go("/entrar?acceso=enlace");
  const page = `/cuenta/pedidos/${o.code}`;
  const owner = db.users.find((u) => u.id === o.userId);
  const me = await currentUser();
  if (!owner?.guest || me?.id === owner.id) return go(me ? page : `/entrar?next=${encodeURIComponent(page)}`);
  // Con la cuenta del mismo correo abierta, el pedido pasa a ella (el enlace demuestra que lee ese correo).
  if (me && !me.guest && me.email === owner.guest.email) await mutateDb((d) => claimGuestsIn(d, me.id, owner.id));
  else await startSession(owner);
  return go(page);
}

const currentToken = async () => (await cookies()).get(cookieName("user"))?.value ?? null;

// ---------- Cuentas con contraseña ----------

const LOCK_AFTER = 5;
const LOCK_MS = 15 * 60_000;
const RESET_TTL_MS = 30 * 60_000;
const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");
const sameName = (a?: string, b?: string) => !!a && !!b && a.toLowerCase() === b.toLowerCase();

const passwordField = z.string().min(1, "Escribe tu contraseña").max(PASSWORD_MAX, "Contraseña demasiado larga");
export const registerSchema = z.object({
  email: z.string().trim().toLowerCase().max(254).email("Escribe un correo válido"),
  username: z.string().trim().regex(STORE_USERNAME, "Usuario de 3 a 20 caracteres: letras, números, punto o guion bajo."),
  password: passwordField,
  acceptTerms: z.literal(true, { message: "Debes aceptar los términos para crear la cuenta." }),
});
export const loginSchema = z.object({ identifier: z.string().trim().min(3, "Escribe tu correo o usuario").max(254), password: passwordField });
export const forgotSchema = z.object({ email: z.string().trim().toLowerCase().max(254).email("Escribe un correo válido") });
export const resetSchema = z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/, "Enlace inválido"), password: passwordField });
export const changePasswordSchema = z.object({ current: z.string().max(PASSWORD_MAX).optional(), password: passwordField });

export async function registerAccount(input: z.infer<typeof registerSchema>): Promise<User> {
  const problem = passwordProblem(input.password, { email: input.email, username: input.username });
  if (problem) throw new DomainError("password", problem, 422);
  if ((await timesPwned(input.password)) > 0) throw new DomainError("password", PWNED_MESSAGE, 422);
  const passwordHash = hashPassword(input.password);
  const refCode = (await cookies()).get(REF_COOKIE)?.value ?? null;
  const user = await mutateDb((db) => {
    if (db.users.some((u) => sameName(u.username, input.username))) throw new DomainError("username", "Ese usuario ya está en uso. Prueba con otro.", 409);
    const existing = db.users.find((u) => u.email === input.email);
    if (existing) {
      // Cuenta creada antes con código: no se le puede poner contraseña sin probar que el correo es suyo.
      throw new DomainError("email", "Ya hay una cuenta con ese correo. Inicia sesión o recupera tu contraseña.", 409);
    }
    const u: User = {
      id: newId("u_"),
      email: input.email,
      username: input.username,
      passwordHash,
      sessionVersion: 0,
      createdAt: new Date().toISOString(),
      role: "customer",
      prefs: { currency: "COP", language: "es" },
      notificationsSeenAt: null,
    };
    db.users.push(u);
    audit(db, "system", "user.register", u.id);
    linkReferral(db, u, refCode);
    return u;
  });
  await startSession(user);
  return user;
}

// Hash de relleno con los mismos parámetros: el tiempo de respuesta no revela si la cuenta existe.
const DUMMY_HASH = "scrypt$131072$8$1$AAAAAAAAAAAAAAAAAAAAAA$" + "A".repeat(86);
const BAD_LOGIN = "Correo, usuario o contraseña incorrectos.";

export async function loginWithPassword(identifier: string, password: string): Promise<User> {
  const id = identifier.trim().toLowerCase();
  const db = await readDb();
  const found = db.users.find((u) => (id.includes("@") ? u.email === id : sameName(u.username, id)));
  if (found?.lockedUntil && Date.parse(found.lockedUntil) > Date.now()) {
    throw new DomainError("locked", "Demasiados intentos. Espera 15 minutos o recupera tu contraseña.", 429);
  }
  // Se calcula el hash aunque el usuario no exista, para no revelar qué cuentas existen por el tiempo de respuesta.
  const ok = verifyPassword(password, found?.passwordHash ?? DUMMY_HASH);
  if (!found || !found.passwordHash || !ok) {
    if (found) {
      await mutateDb((d) => {
        const u = d.users.find((x) => x.id === found.id);
        if (!u) return;
        u.failedLogins = (u.failedLogins ?? 0) + 1;
        if (u.failedLogins >= LOCK_AFTER) {
          u.lockedUntil = new Date(Date.now() + LOCK_MS).toISOString();
          u.failedLogins = 0;
          audit(d, "system", "security.account_locked", u.id);
        }
      });
    }
    throw new DomainError("credentials", found && !found.passwordHash ? "Esta cuenta no tiene contraseña. Entra con Google, Discord o un código por correo, o usa «¿Olvidaste tu contraseña?» para crear una." : BAD_LOGIN, 401);
  }
  const upgraded = needsRehash(found.passwordHash) ? hashPassword(password) : null;
  const user = await mutateDb((d) => {
    const u = d.users.find((x) => x.id === found.id)!;
    u.failedLogins = 0;
    u.lockedUntil = null;
    if (upgraded) u.passwordHash = upgraded;
    return u;
  });
  await startSession(user);
  return user;
}

/** Siempre responde igual exista o no la cuenta. En la demo devuelve el enlace para mostrarlo en pantalla. */
export async function requestPasswordReset(email: string, origin: string): Promise<{ demoLink: string | null }> {
  if (!emailDeliveryConfigured() && !demoShortcuts()) throw new DomainError("email_unavailable", NO_EMAIL, 503);
  const token = randomBytes(32).toString("base64url");
  const userId = await mutateDb((db) => {
    const u = db.users.find((x) => x.email === email);
    db.passwordResets = db.passwordResets.filter((r) => Date.parse(r.expiresAt) > Date.now() && r.usedAt === null && (!u || r.userId !== u.id));
    if (!u) return null;
    db.passwordResets.push({ tokenHash: hashToken(token), userId: u.id, expiresAt: new Date(Date.now() + RESET_TTL_MS).toISOString(), usedAt: null });
    audit(db, "system", "user.reset_requested", u.id);
    return u.id;
  });
  const base = publicBase(origin);
  const link = `${base}/entrar/restablecer?token=${token}`;
  if (emailDeliveryConfigured()) {
    // El enlace viaja solo por correo y solo a la dirección de la cuenta; la respuesta es igual exista o no.
    if (userId) {
      const db = await readDb();
      const u = db.users.find((x) => x.id === userId);
      await sendEmail(resetPasswordEmail({ to: email, link, base, username: u?.username, minutes: RESET_TTL_MS / 60_000 })).catch(() => {
        console.error("[correo] no se pudo enviar la recuperación");
      });
    }
    return { demoLink: null };
  }
  return { demoLink: userId ? link : null };
}

export async function resetPassword(token: string, password: string): Promise<User> {
  const th = hashToken(token);
  const db0 = await readDb();
  const entry0 = db0.passwordResets.find((r) => r.tokenHash === th);
  const owner = entry0 && db0.users.find((u) => u.id === entry0.userId);
  if (!entry0 || !owner || entry0.usedAt || Date.parse(entry0.expiresAt) < Date.now()) {
    throw new DomainError("token", "El enlace venció o ya se usó. Pide uno nuevo.", 400);
  }
  const problem = passwordProblem(password, { email: owner.email, username: owner.username });
  if (problem) throw new DomainError("password", problem, 422);
  if ((await timesPwned(password)) > 0) throw new DomainError("password", PWNED_MESSAGE, 422);
  const passwordHash = hashPassword(password);
  const user = await mutateDb((db) => {
    const entry = db.passwordResets.find((r) => r.tokenHash === th);
    if (!entry || entry.usedAt || Date.parse(entry.expiresAt) < Date.now()) throw new DomainError("token", "El enlace venció o ya se usó. Pide uno nuevo.", 400);
    const u = db.users.find((x) => x.id === entry.userId)!;
    entry.usedAt = new Date().toISOString();
    u.emailVerifiedAt ??= entry.usedAt; // el enlace solo llega a ese correo
    // Un solo enlace válido: los demás de esta cuenta dejan de servir.
    db.passwordResets = db.passwordResets.filter((r) => r === entry || r.userId !== u.id);
    u.passwordHash = passwordHash;
    u.sessionVersion = (u.sessionVersion ?? 0) + 1;
    u.failedLogins = 0;
    u.lockedUntil = null;
    // Restablecer cierra todas las sesiones abiertas (alguien pudo haber entrado con la anterior).
    revokeAllIn(db, "user", u.id);
    audit(db, "system", "user.password_reset", u.id);
    return { u, token: createSessionIn(db, "user", u.id, MAX_AGE) };
  });
  await startSession(user.u, user.token);
  return user.u;
}

/** Desde Ajustes. Si la cuenta ya tiene contraseña, hay que escribir la actual. */
export async function changePassword(userId: string, current: string | undefined, password: string): Promise<void> {
  const db0 = await readDb();
  const u0 = db0.users.find((u) => u.id === userId);
  if (!u0) throw new DomainError("auth", "Entra a tu cuenta para continuar.", 401);
  if (u0.guest) throw new DomainError("guest", GUEST_NO, 403);
  if (u0.passwordHash && !verifyPassword(current ?? "", u0.passwordHash)) throw new DomainError("current", "La contraseña actual no es correcta.", 400);
  const problem = passwordProblem(password, { email: u0.email, username: u0.username });
  if (problem) throw new DomainError("password", problem, 422);
  if ((await timesPwned(password)) > 0) throw new DomainError("password", PWNED_MESSAGE, 422);
  const passwordHash = hashPassword(password);
  const keep = await currentToken();
  await mutateDb((db) => {
    const u = db.users.find((x) => x.id === userId)!;
    u.passwordHash = passwordHash;
    u.sessionVersion = (u.sessionVersion ?? 0) + 1;
    // Esta sesión sigue; las demás se cierran.
    revokeAllIn(db, "user", u.id, keep);
    audit(db, "user", "user.password_changed", u.id);
  });
}

/** Cierra la cuenta en todos los demás dispositivos (esta sesión sigue abierta). */
export async function signOutOtherDevices(userId: string): Promise<{ closed: number }> {
  const keep = await currentToken();
  return mutateDb((db) => {
    const before = db.sessions.filter((x) => x.kind === "user" && x.subject === userId).length;
    revokeAllIn(db, "user", userId, keep);
    audit(db, `user:${userId}`, "user.sessions_revoked", "Cerró las demás sesiones");
    return { closed: Math.max(0, before - 1) };
  });
}

export const setUsernameSchema = z.object({ username: z.string().trim().regex(STORE_USERNAME, "Usuario de 3 a 20 caracteres: letras, números, punto o guion bajo.") });

export async function setUsername(userId: string, username: string): Promise<void> {
  await mutateDb((db) => {
    if (db.users.some((u) => u.id !== userId && sameName(u.username, username))) throw new DomainError("username", "Ese usuario ya está en uso.", 409);
    const u = db.users.find((x) => x.id === userId);
    if (!u) throw new DomainError("auth", "Entra a tu cuenta para continuar.", 401);
    if (u.guest) throw new DomainError("guest", GUEST_NO, 403);
    u.username = username;
  });
}

export async function signOut(): Promise<void> {
  await revokeSession(await currentToken());
  (await cookies()).delete(cookieName("user"));
}

/** Usuario de la sesión, o null. La sesión vive en el servidor: si se revoca, la cookie deja de servir. */
export async function currentUser(): Promise<User | null> {
  const ses = await readSession("user", await currentToken());
  if (!ses) return null;
  const db = await readDb();
  return db.users.find((x) => x.id === ses.subject) ?? null;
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
