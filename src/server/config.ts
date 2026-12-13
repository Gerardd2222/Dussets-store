import "server-only";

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
  return out;
}
