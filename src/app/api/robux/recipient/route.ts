import { api } from "@/server/security";
import { requireUser } from "@/server/auth";
import { lookupRecipient, recipientSchema } from "@/server/robux";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  return api({ write: true, limit: ["robux-recipient", 60, 60_000] }, async () => {
    await requireUser();
    const { username } = recipientSchema.parse(await req.json());
    return { recipient: await lookupRecipient(username) };
  });
}
