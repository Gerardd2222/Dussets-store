import { roblox } from "@/server/roblox/gateway";
import { rateLimit } from "@/server/security";

export const dynamic = "force-dynamic";

// Foto de perfil de Roblox servida desde nuestro dominio: el navegador no se conecta a Roblox
// (la política de seguridad solo permite imágenes propias) y la respuesta queda en caché.
const MAX_BYTES = 512 * 1024;
const PALETTE = ["#1d4ed8", "#2563eb", "#0ea5e9", "#4f46e5", "#0891b2", "#3b82f6"];

function placeholder(userId: number, initials: string) {
  const bg = PALETTE[userId % PALETTE.length];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="150" height="150" viewBox="0 0 150 150"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${bg}"/><stop offset="1" stop-color="#0b1220"/></linearGradient></defs><rect width="150" height="150" fill="url(#g)"/><circle cx="75" cy="58" r="26" fill="#ffffff" fill-opacity=".9"/><rect x="33" y="92" width="84" height="46" rx="22" fill="#ffffff" fill-opacity=".9"/><text x="75" y="66" text-anchor="middle" font-family="system-ui,sans-serif" font-size="22" font-weight="700" fill="${bg}">${initials}</text></svg>`;
  return new Response(svg, { headers: { "content-type": "image/svg+xml", "cache-control": "public, max-age=600", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'" } });
}

export async function GET(_req: Request, ctx: { params: Promise<{ userId: string }> }) {
  const { userId: raw } = await ctx.params;
  const userId = Number(raw);
  if (!Number.isSafeInteger(userId) || userId <= 0) return new Response(null, { status: 400 });
  if (!(await rateLimit("roblox-avatar", 240, 60_000))) return new Response(null, { status: 429 });

  const gw = roblox();
  if (gw.mode === "mock") {
    const u = await gw.getUser(userId);
    return u ? placeholder(userId, u.username.slice(0, 2).toUpperCase()) : new Response(null, { status: 404 });
  }
  try {
    const url = await gw.avatarUrl(userId);
    if (!url) return new Response(null, { status: 404 });
    const u = new URL(url);
    // Solo el CDN de imágenes de Roblox.
    if (u.protocol !== "https:" || !(u.hostname === "rbxcdn.com" || u.hostname.endsWith(".rbxcdn.com"))) return new Response(null, { status: 502 });
    const res = await fetch(u, { signal: AbortSignal.timeout(8000) });
    const type = res.headers.get("content-type") ?? "";
    if (!res.ok || !/^image\/(png|jpeg|webp)$/.test(type)) return new Response(null, { status: 502 });
    const buf = await res.arrayBuffer();
    if (buf.byteLength > MAX_BYTES) return new Response(null, { status: 502 });
    return new Response(buf, { headers: { "content-type": type, "cache-control": "public, max-age=3600, stale-while-revalidate=86400" } });
  } catch {
    return new Response(null, { status: 502 });
  }
}
