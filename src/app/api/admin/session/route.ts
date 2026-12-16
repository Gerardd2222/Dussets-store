import { NextResponse } from "next/server";
import { z } from "zod";
import { adminAccountRequired, checkAdminToken, endAdminSession, errorResponse, forbidden, isAdminAccount, rateLimit, sameOrigin, securityEvent, sessionUser, startAdminSession, tooMany } from "@/server/security";

export async function POST(req: Request) {
  if (!(await sameOrigin())) return forbidden();
  if (!(await rateLimit("admin-login", 5, 5 * 60_000))) return tooMany();
  try {
    const { token } = z.object({ token: z.string().min(1).max(200) }).parse(await req.json());
    // Primero la cuenta: solo las de ADMIN_EMAILS (máximo 2) pueden siquiera probar la clave.
    let subject = "admin";
    if (adminAccountRequired()) {
      const u = await sessionUser();
      if (!u || !isAdminAccount(u)) {
        await securityEvent("admin_login_not_allowed", u ? u.id : "sin sesión");
        return NextResponse.json({ error: "forbidden", message: "Entra con una cuenta de administración para usar el panel." }, { status: 403 });
      }
      subject = u.id;
    }
    if (!checkAdminToken(token)) {
      await securityEvent("admin_login_failed");
      return NextResponse.json({ error: "auth", message: "Clave incorrecta" }, { status: 401 });
    }
    await startAdminSession(subject);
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
