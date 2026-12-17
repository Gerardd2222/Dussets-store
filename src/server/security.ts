import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { DomainError } from "./errors.ts";
import { adminEmails, adminToken } from "./config.ts";
import { readDb, type User } from "./store.ts";
import { cookieName, cookieOptions, createSession, readSession, revokeSession } from "./sessions.ts";

// ---------- IP del cliente ----------
// x-forwarded-for lo puede escribir el propio cliente: la primera entrada es falsificable. Se usa la IP
// que pone la plataforma (x-real-ip en Vercel/nginx) o, si no, la última entrada (la del proxy más cercano).

export async function clientIp(): Promise<string> {
  const h = await headers();
  const real = h.get("x-real-ip")?.trim();
  if (real) return real.slice(0, 64);
  const xff = h.get("x-forwarded-for");
  if (xff) return (xff.split(",").pop() ?? "").trim().slice(0, 64) || "local";
  return "local";
}

// ---------- Registro de actividad sospechosa ----------
// Queda en la auditoría (visible en /admin → Auditoría) con el prefijo "security.". Nunca guarda
// contraseñas, códigos ni tokens: solo el tipo de evento, la IP y un detalle corto.

const recentEvents = new Map<string, number>();
export async function securityEvent(kind: string, detail = ""): Promise<void> {
  const ip = await clientIp().catch(() => "local");
  // Sin inundar la auditoría: como máximo un registro igual por IP y minuto.
  const key = `${kind}:${ip}`;
  const now = Date.now();
  if ((recentEvents.get(key) ?? 0) > now - 60_000) return;
  recentEvents.set(key, now);
  if (recentEvents.size > 10_000) recentEvents.clear();
  console.warn("[seguridad]", kind, ip, detail.slice(0, 120));
  try {
    const { mutateDb, audit } = await import("./store.ts");
    await mutateDb((db) => audit(db, `ip:${ip}`, `security.${kind}`, detail.slice(0, 200)));
  } catch {
    /* el registro nunca debe tumbar la petición */
  }
}

// ---------- Límite de peticiones en memoria (por IP y acción) ----------
// Suficiente para una sola instancia. Con varias instancias se mueve a Redis (ver SECURITY_AUDIT.md).

const buckets = new Map<string, { count: number; reset: number }>();
const MAX_BUCKETS = 50_000;

// Solo para entornos de prueba: RATE_LIMIT_SCALE multiplica los límites. En producción se ignora.
const SCALE = process.env.NODE_ENV === "production" ? 1 : Math.max(1, Number(process.env.RATE_LIMIT_SCALE) || 1);

export async function rateLimit(action: string, maxBase: number, windowMs: number): Promise<boolean> {
  const max = maxBase * SCALE;
  const ip = await clientIp();
  const key = `${action}:${ip}`;
  const now = Date.now();
  // Memoria acotada: se descartan las ventanas vencidas (y, si aun así hay demasiadas, todas).
  if (buckets.size > MAX_BUCKETS) {
    for (const [k, v] of buckets) if (v.reset < now) buckets.delete(k);
    if (buckets.size > MAX_BUCKETS) buckets.clear();
  }
  const b = buckets.get(key);
  if (!b || b.reset < now) {
    buckets.set(key, { count: 1, reset: now + windowMs });
    return true;
  }
  b.count += 1;
  if (b.count === max + 1) void securityEvent("rate_limited", action);
  return b.count <= max;
}

// ---------- CSRF: las escrituras solo se aceptan desde el mismo origen ----------

export async function sameOrigin(): Promise<boolean> {
  const h = await headers();
  const origin = h.get("origin");
  const host = h.get("host");
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

// ---------- Sesión de administración ----------
// También guardada en el servidor (ver sessions.ts): cerrar sesión la revoca de verdad.

const ADMIN_MAX_AGE = 60 * 60 * 8;

export function checkAdminToken(token: string): boolean {
  const expected = adminToken();
  if (!expected) return false;
  // Se comparan los SHA-256 (misma longitud siempre): sin atajos por longitud ni por contenido.
  const a = createHash("sha256").update(token).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

/**
 * ¿El panel exige una cuenta de administración? Siempre en producción, y en desarrollo si ADMIN_EMAILS tiene
 * correos. Solo en desarrollo sin ADMIN_EMAILS basta la clave (para probar en local).
 */
export function adminAccountRequired(): boolean {
  const { emails, problem } = adminEmails();
  return process.env.NODE_ENV === "production" || emails.length > 0 || !!problem;
}

/** La cuenta está en ADMIN_EMAILS (máximo 2). */
export function isAdminAccount(u: Pick<User, "email"> | null | undefined): boolean {
  return !!u && adminEmails().emails.includes(u.email.toLowerCase());
}

/** Cuenta con la que la persona navega ahora (sesión normal), sin depender de auth.ts. */
export async function sessionUser(): Promise<User | null> {
  const ses = await readSession("user", (await cookies()).get(cookieName("user"))?.value);
  if (!ses) return null;
  return (await readDb()).users.find((u) => u.id === ses.subject) ?? null;
}

/** La sesión de administración queda atada a la cuenta que entró (subject = id de la cuenta). */
export async function startAdminSession(subject: string): Promise<void> {
  const token = await createSession("admin", subject, ADMIN_MAX_AGE);
  (await cookies()).set(cookieName("admin"), token, cookieOptions("admin", ADMIN_MAX_AGE));
}

export async function endAdminSession(): Promise<void> {
  const jar = await cookies();
  await revokeSession(jar.get(cookieName("admin"))?.value);
  jar.delete(cookieName("admin"));
}

// Inactividad del panel: sin usarlo 30 minutos, hay que volver a entrar (además del máximo de 8 horas).
const ADMIN_IDLE_MS = 30 * 60_000;
const adminLastSeen = new Map<string, number>();

/** Quién administra ahora, o null. Se comprueba en cada petición: sacar un correo de ADMIN_EMAILS quita el acceso al momento. */
export async function currentAdmin(): Promise<{ actor: string; userId: string | null } | null> {
  const ses = await readSession("admin", (await cookies()).get(cookieName("admin"))?.value);
  if (!ses) return null;
  const now = Date.now();
  const seen = adminLastSeen.get(ses.idHash) ?? now;
  if (now - seen > ADMIN_IDLE_MS) {
    adminLastSeen.delete(ses.idHash);
    await revokeSession((await cookies()).get(cookieName("admin"))?.value);
    return null;
  }
  adminLastSeen.set(ses.idHash, now);
  if (adminLastSeen.size > 1000) for (const [k, t] of adminLastSeen) if (now - t > ADMIN_IDLE_MS) adminLastSeen.delete(k);
  if (!adminAccountRequired()) return { actor: "admin", userId: null };
  if (ses.subject === "admin") return null; // sesión antigua solo con clave: ya no vale
  // Debe seguir con la misma cuenta abierta y esa cuenta debe seguir autorizada.
  const u = await sessionUser();
  if (!u || u.id !== ses.subject || !isAdminAccount(u)) return null;
  return { actor: `admin:${u.username ? `@${u.username}` : u.email}`, userId: u.id };
}

export async function isAdmin(): Promise<boolean> {
  return !!(await currentAdmin());
}

// ---------- Respuestas de error uniformes ----------

export function errorResponse(err: unknown): NextResponse {
  if (err instanceof ZodError) {
    const fields: Record<string, string> = {};
    for (const issue of err.issues) {
      const k = issue.path.join(".") || "form";
      fields[k] ??= issue.message;
    }
    return NextResponse.json({ error: "validation", fields }, { status: 422 });
  }
  if (err instanceof DomainError) {
    return NextResponse.json({ error: err.code, message: err.message, ...(err.extra ?? {}) }, { status: err.status });
  }
  console.error(err);
  return NextResponse.json({ error: "server", message: "Algo falló de nuestro lado. Intenta de nuevo." }, { status: 500 });
}

export const forbidden = () => NextResponse.json({ error: "forbidden" }, { status: 403 });
export const tooMany = () =>
  NextResponse.json({ error: "rate_limited", message: "Demasiados intentos. Espera un minuto." }, { status: 429 });

// ---------- Envoltorio de rutas ----------

type Guard = { write?: boolean; limit?: [action: string, max: number, windowMs: number]; maxBodyBytes?: number };

/** Tamaño máximo del cuerpo de una petición JSON (las rutas normales mandan unos pocos KB). */
const DEFAULT_MAX_BODY = 32 * 1024;

/**
 * Aplica las comprobaciones comunes (mismo origen en escrituras, límite de peticiones) y convierte
 * errores en respuestas uniformes. Sin caché: los datos de la tienda cambian con cada pedido.
 */
export async function api(guard: Guard, fn: () => Promise<unknown>): Promise<NextResponse> {
  if (guard.write && !(await sameOrigin())) {
    void securityEvent("csrf_blocked", "escritura desde otro origen");
    return forbidden();
  }
  if (guard.write) {
    const len = Number((await headers()).get("content-length") ?? 0);
    if (len > (guard.maxBodyBytes ?? DEFAULT_MAX_BODY)) return NextResponse.json({ error: "too_large", message: "La petición es demasiado grande." }, { status: 413 });
  }
  if (guard.limit && !(await rateLimit(...guard.limit))) return tooMany();
  try {
    const data = await fn();
    if (data instanceof NextResponse) return data;
    return NextResponse.json(data ?? { ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return errorResponse(err);
  }
}
