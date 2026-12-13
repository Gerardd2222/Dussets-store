import { api } from "@/server/security";
import { calcSchema, calculate } from "@/server/robux";
import { currentUser } from "@/server/auth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  return api({ write: true, limit: ["robux-calc", 120, 60_000] }, async () => calculate(calcSchema.parse(await req.json()), (await currentUser())?.id ?? null));
}
