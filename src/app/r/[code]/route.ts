import { NextResponse } from "next/server";
import { REF_COOKIE } from "@/server/referrals";
import { normalizeCode, REFERRAL_CODE } from "@/server/domain/perks";

export const dynamic = "force-dynamic";

// Enlace de invitación: guarda el código 30 días y lleva a crear la cuenta.
export async function GET(req: Request, ctx: { params: Promise<{ code: string }> }) {
  const code = normalizeCode((await ctx.params).code);
  const url = new URL(REFERRAL_CODE.test(code) ? `/entrar?modo=registro&amigo=${code}` : "/", req.url);
  const res = NextResponse.redirect(url, 303);
  if (REFERRAL_CODE.test(code)) {
    res.cookies.set(REF_COOKIE, code, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 30 * 86_400 });
  }
  return res;
}
