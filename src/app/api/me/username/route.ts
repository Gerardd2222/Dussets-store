import { api } from "@/server/security";
import { requireUser, setUsername, setUsernameSchema } from "@/server/auth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  return api({ write: true, limit: ["username-set", 10, 10 * 60_000] }, async () => {
    const u = await requireUser();
    const { username } = setUsernameSchema.parse(await req.json());
    await setUsername(u.id, username);
    return { ok: true };
  });
}
