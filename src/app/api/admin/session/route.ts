import { NextResponse } from "next/server";
import { z } from "zod";
import { checkAdminToken, endAdminSession, errorResponse, forbidden, rateLimit, sameOrigin, securityEvent, startAdminSession, tooMany } from "@/server/security";

export async function POST(req: Request) {
  if (!(await sameOrigin())) return forbidden();
  if (!(await rateLimit("admin-login", 5, 5 * 60_000))) return tooMany();
  try {
    const { token } = z.object({ token: z.string().min(1).max(200) }).parse(await req.json());
    if (!checkAdminToken(token)) {
      await securityEvent("admin_login_failed");
      return NextResponse.json({ error: "auth", message: "Clave incorrecta" }, { status: 401 });
    }
    await startAdminSession();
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
