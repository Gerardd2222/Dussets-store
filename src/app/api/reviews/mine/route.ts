import { api } from "@/server/security";
import { requireUser } from "@/server/auth";
import { reviewableOrders } from "@/server/services";

export const dynamic = "force-dynamic";

export async function GET() {
  return api({}, async () => ({ orders: await reviewableOrders((await requireUser()).id) }));
}
