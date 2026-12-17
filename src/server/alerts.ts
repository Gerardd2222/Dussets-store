import "server-only";
import { alertEmail, emailProvider, sendEmail } from "./email.ts";
import { adminEmails } from "./config.ts";

// Alertas a las cuentas de administración (ADMIN_EMAILS): entradas al panel y pagos anómalos.
// Sin correo configurado quedan en el registro del servidor. Nunca incluyen claves, códigos ni tokens.

const recent = new Map<string, number>();

export async function alertAdmins(kind: string, title: string, lines: string[], opts: { throttleMs?: number } = {}): Promise<void> {
  // La misma alerta como máximo una vez por intervalo (por defecto 10 minutos), para no inundar el correo.
  const now = Date.now();
  const throttle = opts.throttleMs ?? 10 * 60_000;
  if ((recent.get(kind) ?? 0) > now - throttle) return;
  recent.set(kind, now);
  if (recent.size > 1000) recent.clear();
  console.warn("[alerta]", kind, title);
  const to = adminEmails().emails;
  if (!to.length || !emailProvider()) return;
  const base = (process.env.PUBLIC_URL || "http://localhost:3000").replace(/\/+$/, "");
  for (const email of to) {
    try {
      await sendEmail(alertEmail({ to: email, base, title, lines }));
    } catch {
      console.error("[alerta] no se pudo enviar el correo");
    }
  }
}
