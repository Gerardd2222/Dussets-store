import { api } from "@/server/security";
import { requireUser } from "@/server/auth";
import { verifyPass, verifySchema } from "@/server/robux";

export const dynamic = "force-dynamic";

// "Ya lo cambié, verificar": cada llamada vuelve a consultar Roblox desde el servidor.
export async function POST(req: Request) {
  return api({ write: true, limit: ["robux-verify", 20, 60_000] }, async () => {
    const u = await requireUser();
    return verifyPass(u.id, verifySchema.parse(await req.json()));
  });
}
