import { api } from "@/server/security";
import { resetPassword, resetSchema } from "@/server/auth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  return api({ write: true, limit: ["password-reset", 10, 30 * 60_000] }, async () => {
    const { token, password } = resetSchema.parse(await req.json());
    const u = await resetPassword(token, password);
    return { user: { email: u.email, username: u.username ?? null } };
  });
}
