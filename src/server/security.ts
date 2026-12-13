import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { DomainError } from "./errors.ts";

// ---------- Límite de peticiones en memoria (por IP y acción) ----------
// Suficiente para la demo en un solo proceso. Con varias instancias se mueve a Redis.

const buckets = new Map<string, { count: number; reset: number }>();

// Solo para entornos de prueba: RATE_LIMIT_SCALE multiplica los límites. En producción se ignora.
const SCALE = process.env.NODE_ENV === "production" ? 1 : Math.max(1, Number(process.env.RATE_LIMIT_SCALE) || 1);

export async function rateLimit(action: string, maxBase: number, windowMs: number): Promise<boolean> {
  const max = maxBase * SCALE;
  const h = await headers();
  const ip = (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "local").trim();
  const key = `${action}:${ip}`;
  const now = Date.now();
  const b = buckets.get(key);
  if (!b || b.reset < now) {
    buckets.set(key, { count: 1, reset: now + windowMs });
    return true;
  }
  b.count += 1;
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

const COOKIE = "ds_admin";
const MAX_AGE = 60 * 60 * 8;

function secret(): string {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error("SESSION_SECRET debe tener al menos 32 caracteres");
  return s;
}

function sign(payload: string): string {
  return createHmac("sha256", secret()).update(payload).digest("base64url");
}

export function checkAdminToken(token: string): boolean {
  const expected = process.env.ADMIN_TOKEN;
  if (!expected || expected.length < 16) return false;
  const a = Buffer.from(token);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function startAdminSession(): Promise<void> {
  const exp = Date.now() + MAX_AGE * 1000;
  const payload = `admin.${exp}`;
  (await cookies()).set(COOKIE, `${payload}.${sign(payload)}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: MAX_AGE,
  });
}

export async function endAdminSession(): Promise<void> {
  (await cookies()).delete(COOKIE);
}

export async function isAdmin(): Promise<boolean> {
  const raw = (await cookies()).get(COOKIE)?.value;
  if (!raw) return false;
  const i = raw.lastIndexOf(".");
  const payload = raw.slice(0, i);
  const sig = raw.slice(i + 1);
  let good: string;
  try {
    good = sign(payload);
  } catch {
    return false;
  }
  const a = Buffer.from(sig);
  const b = Buffer.from(good);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return false;
  const exp = Number(payload.split(".")[1]);
  return Number.isFinite(exp) && exp > Date.now();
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

type Guard = { write?: boolean; limit?: [action: string, max: number, windowMs: number] };

/**
 * Aplica las comprobaciones comunes (mismo origen en escrituras, límite de peticiones) y convierte
 * errores en respuestas uniformes. Sin caché: los datos de la tienda cambian con cada pedido.
 */
export async function api(guard: Guard, fn: () => Promise<unknown>): Promise<NextResponse> {
  if (guard.write && !(await sameOrigin())) return forbidden();
  if (guard.limit && !(await rateLimit(...guard.limit))) return tooMany();
  try {
    const data = await fn();
    if (data instanceof NextResponse) return data;
    return NextResponse.json(data ?? { ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return errorResponse(err);
  }
}
