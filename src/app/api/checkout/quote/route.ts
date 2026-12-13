import { api } from "@/server/security";
import { requireUser } from "@/server/auth";
import { createQuote, quoteSchema } from "@/server/checkout";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  return api({ write: true, limit: ["quote", 30, 60_000] }, async () => {
    const u = await requireUser();
    return { quote: await createQuote(u.id, quoteSchema.parse(await req.json())) };
  });
}
