import { api } from "@/server/security";
import { requireUser } from "@/server/auth";
import { getOrderForUser } from "@/server/checkout";
import { DomainError } from "@/server/errors";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: RouteContext<"/api/orders/[code]">) {
  return api({}, async () => {
    const u = await requireUser();
    const o = await getOrderForUser(u.id, (await ctx.params).code);
    if (!o) throw new DomainError("not_found", "Pedido no encontrado.", 404);
    return { order: o };
  });
}
