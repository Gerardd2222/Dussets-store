import { roblox } from "@/server/roblox/gateway";
import { rateLimit } from "@/server/security";
import { proxyRobloxImage, svgPlaceholder } from "@/server/roblox/imageProxy";

export const dynamic = "force-dynamic";

// Ícono de un Gamepass servido desde nuestro dominio.
export async function GET(_req: Request, ctx: { params: Promise<{ passId: string }> }) {
  const { passId: raw } = await ctx.params;
  const passId = Number(raw);
  if (!Number.isSafeInteger(passId) || passId <= 0) return new Response(null, { status: 400 });
  if (!(await rateLimit("roblox-pass-icon", 240, 60_000))) return new Response(null, { status: 429 });
  const gw = roblox();
  // En simulación no se lee el pase (leerlo avanza el cambio de precio simulado): ícono genérico.
  if (gw.mode === "mock") return svgPlaceholder(passId, "GP", "pass");
  return proxyRobloxImage(await gw.passIconUrl(passId).catch(() => null));
}
