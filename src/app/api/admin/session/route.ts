import { NextResponse } from "next/server";
import { z } from "zod";
import { adminAccountRequired, checkAdminToken, clientIp, endAdminSession, errorResponse, forbidden, isAdminAccount, rateLimit, sameOrigin, securityEvent, sessionUser, startAdminSession, tooMany } from "@/server/security";
import { beginTotpEnrollment, hasAdminTotp, verifyAdminCode } from "@/server/adminAuth";
import { alertAdmins } from "@/server/alerts";

const body = z.object({
  token: z.string().min(1).max(200).optional(),
  otp: z.string().regex(/^\d{6}$/, "El código tiene 6 dígitos").optional(),
});

/**
 * Entrada al panel.
 * - Con ADMIN_EMAILS (siempre en producción): cuenta autorizada con su sesión abierta + código de 6 dígitos de su
 *   app de autenticación. La primera vez, la clave del panel (ADMIN_TOKEN) permite registrar la app.
 * - En desarrollo sin ADMIN_EMAILS: basta la clave (para probar en local).
 */
export async function POST(req: Request) {
  if (!(await sameOrigin())) return forbidden();
  if (!(await rateLimit("admin-login", 5, 5 * 60_000))) return tooMany();
  try {
    const { token, otp } = body.parse(await req.json());

    if (!adminAccountRequired()) {
      if (!token || !checkAdminToken(token)) {
        await securityEvent("admin_login_failed");
        return NextResponse.json({ error: "auth", message: "Clave incorrecta" }, { status: 401 });
      }
      await startAdminSession("admin");
      return NextResponse.json({ ok: true });
    }

    // Primero la cuenta: solo las de ADMIN_EMAILS (máximo 2) pueden seguir.
    const u = await sessionUser();
    if (!u || !isAdminAccount(u)) {
      await securityEvent("admin_login_not_allowed", u ? u.id : "sin sesión");
      return NextResponse.json({ error: "forbidden", message: "Entra con una cuenta de administración para usar el panel." }, { status: 403 });
    }
    const enrolled = await hasAdminTotp(u.id);

    if (!enrolled && !otp) {
      // Registro de la app: exige la clave del panel una sola vez.
      if (!token || !checkAdminToken(token)) {
        await securityEvent("admin_login_failed", u.id);
        return NextResponse.json({ error: "auth", message: "Clave del panel incorrecta" }, { status: 401 });
      }
      const enroll = await beginTotpEnrollment(u.id);
      return NextResponse.json({ enroll });
    }

    if (!otp || !(await verifyAdminCode(u.id, otp))) {
      await securityEvent("admin_2fa_failed", u.id);
      return NextResponse.json({ error: "otp", message: enrolled ? "Código incorrecto o ya usado. Espera el siguiente." : "Código incorrecto. Revisa la hora de tu celular." }, { status: 401 });
    }
    await startAdminSession(u.id);
    const who = u.username ? `@${u.username}` : u.email;
    await alertAdmins(
      `admin-login:${u.id}`,
      "Entrada al panel de administración",
      [`Cuenta: ${who}`, `IP: ${await clientIp()}`, `Fecha: ${new Date().toLocaleString("es-CO", { timeZone: "America/Bogota" })} (hora de Colombia)`, enrolled ? "Con código de la app de autenticación." : "Registró su app de autenticación ahora."],
      { throttleMs: 60_000 },
    );
    return NextResponse.json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}

export async function DELETE() {
  if (!(await sameOrigin())) return forbidden();
  await endAdminSession();
  return NextResponse.json({ ok: true });
}
