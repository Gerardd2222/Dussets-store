import { finishSocial } from "@/server/social";

export const dynamic = "force-dynamic";

/** Vuelta desde Google o Discord (URL de redirección registrada en cada servicio). */
export async function GET(req: Request, ctx: { params: Promise<{ provider: string }> }) {
  return finishSocial(req, (await ctx.params).provider);
}
