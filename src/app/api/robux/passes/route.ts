import { z } from "zod";
import { api } from "@/server/security";
import { requireUser } from "@/server/auth";
import { findPasses } from "@/server/robux";

export const dynamic = "force-dynamic";

const schema = z.object({ recipientUserId: z.number().int().positive(), net: z.number().int().positive().max(1_000_000) });

export async function POST(req: Request) {
  return api({ write: true, limit: ["robux-passes", 20, 60_000] }, async () => {
    await requireUser();
    const input = schema.parse(await req.json());
    return findPasses(input.recipientUserId, input.net);
  });
}
