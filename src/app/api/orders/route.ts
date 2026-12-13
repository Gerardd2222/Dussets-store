import { api } from "@/server/security";
import { requireUser } from "@/server/auth";
import { listOrdersForUser } from "@/server/checkout";

export const dynamic = "force-dynamic";

export async function GET() {
  return api({}, async () => ({ items: await listOrdersForUser((await requireUser()).id) }));
}
