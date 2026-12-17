import "server-only";
import { createHash } from "node:crypto";

// ¿La contraseña aparece en filtraciones conocidas? Consulta Have I Been Pwned por "k-anonimato": solo se envían
// los primeros 5 caracteres del SHA-1 (nunca la contraseña ni su hash completo). Activo en producción; si el
// servicio no responde a tiempo, no bloquea al cliente (las demás reglas siguen aplicando).

export function pwnedCheckEnabled(): boolean {
  if (process.env.PWNED_CHECK === "false") return false;
  return process.env.PWNED_CHECK === "true" || process.env.NODE_ENV === "production";
}

export async function timesPwned(password: string): Promise<number> {
  if (!pwnedCheckEnabled()) return 0;
  const sha = createHash("sha1").update(password).digest("hex").toUpperCase();
  const prefix = sha.slice(0, 5);
  const suffix = sha.slice(5);
  try {
    const r = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`, { headers: { "Add-Padding": "true", "user-agent": "dussets-store" }, signal: AbortSignal.timeout(2500) });
    if (!r.ok) return 0;
    for (const line of (await r.text()).split("\n")) {
      const [suf, count] = line.trim().split(":");
      if (suf === suffix) return Number(count) || 0;
    }
  } catch {
    console.warn("[contraseñas] no se pudo consultar la lista de filtraciones");
  }
  return 0;
}

export const PWNED_MESSAGE = "Esa contraseña apareció en filtraciones de otras páginas. Elige una distinta que no uses en otro lado.";
