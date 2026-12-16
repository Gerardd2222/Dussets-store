import { api } from "@/server/security";
import { requireUser } from "@/server/auth";
import { claimTransfer, transferClaimSchema } from "@/server/checkout";

export const dynamic = "force-dynamic";

// El cliente avisa que ya hizo la transferencia directa. No marca nada como pagado: lo revisa una persona.
export async function POST(req: Request, ctx: { params: Promise<{ ref: string }> }) {
  return api({ write: true, limit: ["transfer-claim", 10, 60_000] }, async () => {
    const u = await requireUser();
    return claimTransfer(u.id, (await ctx.params).ref, transferClaimSchema.parse(await req.json()));
  });
}
