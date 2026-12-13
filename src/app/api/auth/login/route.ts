import { api } from "@/server/security";
import { loginSchema, loginWithPassword } from "@/server/auth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  return api({ write: true, limit: ["login-password", 10, 10 * 60_000] }, async () => {
    const { identifier, password } = loginSchema.parse(await req.json());
    const u = await loginWithPassword(identifier, password);
    return { user: { email: u.email, username: u.username ?? null } };
  });
}
