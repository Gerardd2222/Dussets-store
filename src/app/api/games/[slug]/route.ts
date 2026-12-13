import { api } from "@/server/security";
import { getGame, parseCurrency } from "@/server/catalog";
import { DomainError } from "@/server/errors";

export const dynamic = "force-dynamic";

export async function GET(req: Request, ctx: RouteContext<"/api/games/[slug]">) {
  return api({}, async () => {
    const { slug } = await ctx.params;
    const g = await getGame(slug, parseCurrency(new URL(req.url).searchParams.get("currency")));
    if (!g) throw new DomainError("not_found", "Juego no encontrado", 404);
    return g;
  });
}
