import { api } from "@/server/security";
import { assertHuman } from "@/server/botCheck";
import { registerAccount, registerSchema } from "@/server/auth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  return api({ write: true, limit: ["register", 5, 60 * 60_000] }, async () => {
    const body = await req.json();
    await assertHuman(body);
    const u = await registerAccount(registerSchema.parse(body));
    return { user: { email: u.email, username: u.username } };
  });
}
