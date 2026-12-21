import { z } from "zod";
import { api } from "@/server/security";
import { requireUser } from "@/server/auth";
import { checkGroups } from "@/server/groups";

export const dynamic = "force-dynamic";

const schema = z.object({ userId: z.number().int().positive() });

/** ¿Esta cuenta de Roblox ya cumple el tiempo en el grupo? */
export async function POST(req: Request) {
  return api({ write: true, limit: ["robux-group", 30, 60_000] }, async () => {
    await requireUser();
    return { group: await checkGroups(schema.parse(await req.json()).userId) };
  });
}
