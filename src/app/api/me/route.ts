import { api } from "@/server/security";
import { currentUser, requireUser } from "@/server/auth";
import { cookies } from "next/headers";
import { inviteFor, REF_COOKIE } from "@/server/referrals";
import { contactEmail } from "@/server/guests";
import { accountSummary, prefsSchema, updatePrefs } from "@/server/account";

export const dynamic = "force-dynamic";

export async function GET() {
  return api({}, async () => {
    const u = await currentUser();
    // Un invitado (compra sin cuenta) no usa el descuento de amigo: también se le avisa.
    const invite = !u || u.guest ? await inviteFor((await cookies()).get(REF_COOKIE)?.value) : null;
    return { invite, user: u ? { email: contactEmail(u), guest: !!u.guest, username: u.username ?? null, hasPassword: !!u.passwordHash, role: u.role, prefs: u.prefs } : null, summary: u ? await accountSummary(u) : null };
  });
}

export async function POST(req: Request) {
  return api({ write: true }, async () => {
    const u = await requireUser();
    await updatePrefs(u.id, prefsSchema.parse(await req.json()));
    return { ok: true };
  });
}
