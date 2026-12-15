import { api } from "@/server/security";
import { requireUser } from "@/server/auth";
import { cancelOrder } from "@/server/checkout";

export const dynamic = "force-dynamic";

// Cancela un pedido propio que aún no se pagó.
export async function POST(_req: Request, ctx: { params: Promise<{ code: string }> }) {
  return api({ write: true, limit: ["order-cancel", 20, 60_000] }, async () => {
    const u = await requireUser();
    return cancelOrder(u.id, (await ctx.params).code);
  });
}
