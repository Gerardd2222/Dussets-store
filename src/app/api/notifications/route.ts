import { api } from "@/server/security";
import { currentUser, requireUser } from "@/server/auth";
import { markNotificationsSeen, notificationsFor } from "@/server/account";

export const dynamic = "force-dynamic";

export async function GET() {
  return api({}, async () => {
    const u = await currentUser();
    return { signedIn: !!u, items: u ? await notificationsFor(u) : [] };
  });
}

export async function POST() {
  return api({ write: true }, async () => {
    const u = await requireUser();
    await markNotificationsSeen(u.id);
    return { ok: true };
  });
}
