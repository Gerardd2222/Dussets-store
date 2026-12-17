import "server-only";
import { parseAdminEmails } from "./domain/adminList.ts";

// Secretos del servidor. En producción, un secreto vacío, corto o igual al valor de ejemplo de
// .env.example detiene la operación (falla cerrado): con el de ejemplo, cualquiera que lea el
// repositorio podría firmar sesiones o entrar al panel.

const PLACEHOLDERS = new Set([
  "cambia-esto-por-una-clave-larga-y-aleatoria",
  "cambia-esto-por-otro-secreto-largo-de-32-caracteres-o-mas",
]);
const isProd = () => process.env.NODE_ENV === "production";
const looksWeak = (v: string) => PLACEHOLDERS.has(v) || /^(.)\1+$/.test(v) || /^(changeme|secret|password|admin)/i.test(v);

export class ConfigError extends Error {}

function read(name: string, min: number, prodMin: number): string {
  const v = process.env[name] ?? "";
  const need = isProd() ? prodMin : min;
  if (v.length < need) throw new ConfigError(`${name} debe tener al menos ${need} caracteres`);
  if (isProd() && looksWeak(v)) throw new ConfigError(`${name} usa un valor de ejemplo o débil: genera uno aleatorio`);
  return v;
}

export const sessionSecret = () => read("SESSION_SECRET", 32, 32);

/** Clave del panel. Sin una válida, el panel no abre (nunca se acepta una clave vacía o de ejemplo). */
export function adminToken(): string | null {
  try {
    return read("ADMIN_TOKEN", 16, 32);
  } catch {
    return null;
  }
}

/**
 * Correos de las cuentas que pueden entrar al panel (ADMIN_EMAILS, separados por coma). Se fija en el servidor:
 * nadie puede hacerse administrador desde la página. Con más de MAX_ADMINS correos, el panel queda cerrado.
 */
export const adminEmails = () => parseAdminEmails(process.env.ADMIN_EMAILS);

/** Lista legible de problemas de configuración (para el arranque y el informe). Nunca incluye valores. */
export function configProblems(): string[] {
  const out: string[] = [];
  for (const [name, min] of [["SESSION_SECRET", 32], ["ADMIN_TOKEN", 32]] as const) {
    try {
      read(name, min, min);
    } catch (e) {
      out.push((e as Error).message);
    }
  }
  if (!process.env.LEGAL_NAME || !process.env.LEGAL_ID || !process.env.LEGAL_EMAIL || !process.env.LEGAL_CITY) {
    out.push("Faltan los datos legales del vendedor (LEGAL_NAME, LEGAL_ID, LEGAL_CITY, LEGAL_EMAIL): las páginas de privacidad y términos los muestran como pendientes.");
  }
  if (process.env.NODE_ENV === "production" && process.env.COMMERCE_ENABLED === "true" && !process.env.EMAIL_PROVIDER) {
    out.push("Comercio activo sin correo: los clientes no reciben confirmaciones ni pueden recuperar su contraseña.");
  }
  const a = adminEmails();
  if (a.problem) out.push(a.problem);
  else if (isProd() && !a.emails.length) out.push("Falta ADMIN_EMAILS: sin cuentas de administración el panel queda cerrado.");
  return out;
}
