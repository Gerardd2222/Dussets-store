import { api } from "@/server/security";
import { requireUser } from "@/server/auth";
import { customerFixPass, fixPassSchema } from "@/server/checkout";

export const dynamic = "force-dynamic";

export async function POST(req: Request, ctx: RouteContext<"/api/orders/[code]/fix-pass">) {
  return api({ write: true, limit: ["fix-pass", 10, 60_000] }, async () => {
    const u = await requireUser();
    return customerFixPass(u.id, (await ctx.params).code, fixPassSchema.parse(await req.json()));
  });
}
