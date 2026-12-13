import { api } from "@/server/security";
import { changePassword, changePasswordSchema, requireUser } from "@/server/auth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  return api({ write: true, limit: ["password-change", 10, 30 * 60_000] }, async () => {
    const u = await requireUser();
    const { current, password } = changePasswordSchema.parse(await req.json());
    await changePassword(u.id, current, password);
    return { ok: true };
  });
}
