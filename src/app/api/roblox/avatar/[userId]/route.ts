import { roblox } from "@/server/roblox/gateway";
import { rateLimit } from "@/server/security";
import { proxyRobloxImage, svgPlaceholder } from "@/server/roblox/imageProxy";

export const dynamic = "force-dynamic";

// Foto de perfil de Roblox servida desde nuestro dominio.
export async function GET(_req: Request, ctx: { params: Promise<{ userId: string }> }) {
  const { userId: raw } = await ctx.params;
  const userId = Number(raw);
  if (!Number.isSafeInteger(userId) || userId <= 0) return new Response(null, { status: 400 });
  if (!(await rateLimit("roblox-avatar", 240, 60_000))) return new Response(null, { status: 429 });
  const gw = roblox();
  if (gw.mode === "mock") {
    const u = await gw.getUser(userId);
    return u ? svgPlaceholder(userId, u.username, "user") : new Response(null, { status: 404 });
  }
  return proxyRobloxImage(await gw.avatarUrl(userId).catch(() => null));
}
