import { api, clientIp } from "@/server/security";
import { requireUser } from "@/server/auth";
import { placeOrder, placeOrderSchema } from "@/server/checkout";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  return api({ write: true, limit: ["order", 10, 60_000] }, async () => {
    const u = await requireUser();
    return placeOrder(u.id, placeOrderSchema.parse(await req.json()), new URL(req.url).origin, { ip: await clientIp(), userAgent: req.headers.get("user-agent") ?? "" });
  });
}
