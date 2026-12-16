// Lista de cuentas de administración (ADMIN_EMAILS). Pura, sin dependencias, para probarla sola.

export const MAX_ADMINS = 2;

/** Normaliza la lista; con más de `max` correos o uno inválido, no hay administradores (falla cerrado). */
export function parseAdminEmails(raw: string | undefined, max = MAX_ADMINS): { emails: string[]; problem: string | null } {
  const emails = [...new Set((raw ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean))];
  if (emails.length > max) return { emails: [], problem: `ADMIN_EMAILS tiene ${emails.length} correos: el máximo es ${max}. El panel queda cerrado.` };
  if (emails.some((e) => !/^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test(e))) return { emails: [], problem: "ADMIN_EMAILS tiene un correo inválido. El panel queda cerrado." };
  return { emails, problem: null };
}
