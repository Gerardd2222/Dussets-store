import { api } from "@/server/security";
import { registerAccount, registerSchema } from "@/server/auth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  return api({ write: true, limit: ["register", 5, 60 * 60_000] }, async () => {
    const u = await registerAccount(registerSchema.parse(await req.json()));
    return { user: { email: u.email, username: u.username } };
  });
}
