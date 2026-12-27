import { api } from "@/server/security";
import { currentUser, requireUser } from "@/server/auth";
import { contactEmail } from "@/server/guests";
import { accountSummary, prefsSchema, updatePrefs } from "@/server/account";

export const dynamic = "force-dynamic";

export async function GET() {
  return api({}, async () => {
    const u = await currentUser();
    return { user: u ? { email: contactEmail(u), guest: !!u.guest, username: u.username ?? null, hasPassword: !!u.passwordHash, role: u.role, prefs: u.prefs } : null, summary: u ? await accountSummary(u) : null };
  });
}

export async function POST(req: Request) {
  return api({ write: true }, async () => {
    const u = await requireUser();
    await updatePrefs(u.id, prefsSchema.parse(await req.json()));
    return { ok: true };
  });
}
