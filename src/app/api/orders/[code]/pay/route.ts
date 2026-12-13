import { api } from "@/server/security";
import { requireUser } from "@/server/auth";
import { resumePayment } from "@/server/checkout";

export const dynamic = "force-dynamic";

// Retoma el pago del MISMO pedido. Confirmar el pago lo hace solo el proveedor (webhook firmado).
export async function POST(req: Request, ctx: RouteContext<"/api/orders/[code]/pay">) {
  return api({ write: true, limit: ["order-pay", 10, 60_000] }, async () => {
    const u = await requireUser();
    return resumePayment(u.id, (await ctx.params).code, new URL(req.url).origin);
  });
}
