import { api } from "@/server/security";
import { verifyCodeSchema, verifyLoginCode } from "@/server/auth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  return api({ write: true, limit: ["login-verify", 10, 10 * 60_000] }, async () => {
    const { email, code } = verifyCodeSchema.parse(await req.json());
    const u = await verifyLoginCode(email, code);
    return { user: { email: u.email } };
  });
}
