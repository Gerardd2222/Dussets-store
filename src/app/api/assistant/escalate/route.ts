import { z } from "zod";
import { api } from "@/server/security";
import { requireUser } from "@/server/auth";
import { escalate } from "@/server/assistant";

export async function POST(req: Request) {
  return api({ write: true, limit: ["escalate", 5, 60_000] }, async () => {
    const u = await requireUser();
    const { conversationId } = z.object({ conversationId: z.string().min(3).max(80) }).parse(await req.json());
    return { conversation: await escalate(u, conversationId) };
  });
}
