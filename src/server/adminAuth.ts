import "server-only";
import QRCode from "qrcode";
import { mutateDb, readDb, audit } from "./store.ts";
import { sessionSecret } from "./config.ts";
import { DomainError } from "./errors.ts";
import { newTotpSecret, otpauthUrl, verifyTotp } from "./domain/totp.ts";
import { open, seal } from "./domain/secretBox.ts";

// 2FA del panel: cada administrador tiene su propia app de autenticación. La clave del panel (ADMIN_TOKEN)
// solo se usa UNA vez, para registrar la app; después se entra con la cuenta + el código de 6 dígitos.

const PURPOSE = "admin-totp";
const PENDING_MS = 15 * 60_000;

export async function hasAdminTotp(userId: string): Promise<boolean> {
  const db = await readDb();
  return !!db.users.find((u) => u.id === userId)?.adminTotp;
}

/** Empieza el registro: guarda un secreto pendiente (cifrado) y devuelve el QR para escanearlo. */
export async function beginTotpEnrollment(userId: string): Promise<{ secret: string; qrSvg: string }> {
  const secret = newTotpSecret();
  const account = await mutateDb((db) => {
    const u = db.users.find((x) => x.id === userId);
    if (!u) throw new DomainError("not_found", "Cuenta no encontrada.", 404);
    if (u.adminTotp) throw new DomainError("totp", "Esta cuenta ya tiene la app de autenticación registrada.", 409);
    u.adminTotpPending = { secret: seal(secret, sessionSecret(), PURPOSE), createdAt: new Date().toISOString() };
    audit(db, `user:${userId}`, "admin.2fa_enroll_start", "");
    return u.username ? `@${u.username}` : u.email;
  });
  const qrSvg = await QRCode.toString(otpauthUrl(secret, account), { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#000000", light: "#ffffff" } });
  return { secret, qrSvg };
}

/**
 * Verifica un código de 6 dígitos de la cuenta. Con un registro pendiente, el primer código correcto
 * lo activa. Cada código vale una sola vez (se guarda el último intervalo usado).
 */
export async function verifyAdminCode(userId: string, code: string): Promise<boolean> {
  // Solo para las pruebas automáticas (nunca en producción): permite repetir un código dentro de los mismos
  // 30 segundos, porque las pruebas entran al panel muchas veces seguidas. La protección contra reutilizar
  // códigos se prueba aparte (tests/security.test.ts).
  const allowReuse = process.env.NODE_ENV !== "production" && process.env.E2E_TOTP_REUSE === "1";
  return mutateDb((db) => {
    const u = db.users.find((x) => x.id === userId);
    if (!u) return false;
    if (u.adminTotp) {
      const step = verifyTotp(open(u.adminTotp.secret, sessionSecret(), PURPOSE), code, { lastStep: allowReuse ? null : u.adminTotp.lastStep });
      if (step == null) return false;
      u.adminTotp.lastStep = step;
      return true;
    }
    const p = u.adminTotpPending;
    if (!p || Date.parse(p.createdAt) < Date.now() - PENDING_MS) return false;
    const step = verifyTotp(open(p.secret, sessionSecret(), PURPOSE), code);
    if (step == null) return false;
    u.adminTotp = { secret: p.secret, enabledAt: new Date().toISOString(), lastStep: step };
    u.adminTotpPending = null;
    audit(db, `user:${userId}`, "admin.2fa_enabled", "");
    return true;
  });
}
