import "server-only";
import { DomainError } from "./errors.ts";
import { clientIp } from "./security.ts";

// Freno a registros y solicitudes automatizadas:
//  1) Campo trampa "website": invisible para personas; los robots que rellenan todo lo completan.
//  2) Cloudflare Turnstile (gratis, sin acertijos molestos) si TURNSTILE_SITE_KEY y TURNSTILE_SECRET_KEY existen.

export const turnstileSiteKey = () => process.env.TURNSTILE_SITE_KEY || null;

export async function assertHuman(body: unknown): Promise<void> {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  if (typeof b.website === "string" && b.website.trim() !== "") {
    throw new DomainError("bot", "No pudimos verificar el formulario. Recarga la página e inténtalo de nuevo.", 400);
  }
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return;
  const token = typeof b.turnstileToken === "string" ? b.turnstileToken : "";
  if (!token || token.length > 4096) throw new DomainError("captcha", "Completa la verificación de seguridad.", 400);
  try {
    const form = new URLSearchParams({ secret, response: token, remoteip: await clientIp() });
    const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: form, signal: AbortSignal.timeout(5000) });
    const j = (await r.json()) as { success?: boolean };
    if (j.success) return;
  } catch {
    console.warn("[turnstile] no respondió");
  }
  throw new DomainError("captcha", "No pudimos verificar que eres una persona. Recarga la página e inténtalo de nuevo.", 400);
}
