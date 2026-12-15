import { api } from "@/server/security";
import { currentUser, requireUser } from "@/server/auth";
import { requestCurrency } from "@/server/prefs";
import { assistantInfo, chat, chatSchema, conversationsFor } from "@/server/assistant";

export const dynamic = "force-dynamic";

export async function GET() {
  return api({}, async () => {
    const u = await currentUser();
    return { info: assistantInfo(), signedIn: !!u, conversations: u ? await conversationsFor(u.id) : [] };
  });
}

export async function POST(req: Request) {
  return api({ write: true, limit: ["assistant", 20, 60_000] }, async () => {
    const u = await requireUser();
    return { conversation: await chat(u, chatSchema.parse(await req.json()), await requestCurrency()) };
  });
}
