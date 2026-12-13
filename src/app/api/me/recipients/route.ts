import { api } from "@/server/security";
import { requireUser } from "@/server/auth";
import { savedRecipients } from "@/server/robuxStore";

export const dynamic = "force-dynamic";

export async function GET() {
  return api({ limit: ["me-recipients", 60, 60_000] }, async () => ({ recipients: await savedRecipients((await requireUser()).id) }));
}
