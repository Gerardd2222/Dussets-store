import { followOrder } from "@/server/auth";

export const dynamic = "force-dynamic";

/** Enlace del correo de un pedido hecho sin cuenta. */
export async function GET(req: Request, ctx: { params: Promise<{ code: string }> }) {
  const url = new URL(req.url);
  return followOrder((await ctx.params).code, url.searchParams.get("t") ?? "", url.origin);
}
