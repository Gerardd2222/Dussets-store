import { startSocial } from "@/server/social";

export const dynamic = "force-dynamic";

/** Empieza el acceso con Google o Discord: lleva a su página. */
export async function GET(req: Request, ctx: { params: Promise<{ provider: string }> }) {
  return startSocial(req, (await ctx.params).provider);
}
