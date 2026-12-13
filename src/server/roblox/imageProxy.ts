import "server-only";

// Imágenes de Roblox (fotos de perfil, íconos de pases) servidas desde nuestro dominio:
// el navegador no se conecta a Roblox y la política de seguridad (img-src 'self') sigue estricta.
const MAX_BYTES = 512 * 1024;

export async function proxyRobloxImage(url: string | null): Promise<Response> {
  if (!url) return new Response(null, { status: 404 });
  try {
    const u = new URL(url);
    // Solo el CDN de imágenes de Roblox.
    if (u.protocol !== "https:" || !(u.hostname === "rbxcdn.com" || u.hostname.endsWith(".rbxcdn.com"))) return new Response(null, { status: 502 });
    const res = await fetch(u, { signal: AbortSignal.timeout(8000) });
    // Roblox responde "image/Png" (con mayúscula): se compara sin distinguir mayúsculas y se normaliza.
    const type = (res.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
    if (!res.ok || !/^image\/(png|jpeg|webp)$/.test(type)) return new Response(null, { status: 502 });
    const buf = await res.arrayBuffer();
    if (buf.byteLength > MAX_BYTES) return new Response(null, { status: 502 });
    return new Response(buf, { headers: { "content-type": type, "cache-control": "public, max-age=3600, stale-while-revalidate=86400" } });
  } catch {
    return new Response(null, { status: 502 });
  }
}

/** Imagen generada (SVG) para la simulación de Roblox. */
export function svgPlaceholder(seed: number, label: string, kind: "user" | "pass"): Response {
  const palette = ["#3f3f46", "#52525b", "#27272a", "#71717a", "#44403c", "#57534e"];
  const bg = palette[seed % palette.length];
  const safe = label.replace(/[^A-Za-z0-9]/g, "").slice(0, 2).toUpperCase();
  const body =
    kind === "user"
      ? `<circle cx="75" cy="58" r="26" fill="#fff" fill-opacity=".9"/><rect x="33" y="92" width="84" height="46" rx="22" fill="#fff" fill-opacity=".9"/><text x="75" y="66" text-anchor="middle" font-family="system-ui,sans-serif" font-size="22" font-weight="700" fill="${bg}">${safe}</text>`
      : `<rect x="30" y="45" width="90" height="60" rx="12" fill="#fff" fill-opacity=".92"/><circle cx="30" cy="75" r="10" fill="${bg}"/><circle cx="120" cy="75" r="10" fill="${bg}"/><text x="75" y="83" text-anchor="middle" font-family="system-ui,sans-serif" font-size="22" font-weight="700" fill="${bg}">${safe}</text>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="150" height="150" viewBox="0 0 150 150"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${bg}"/><stop offset="1" stop-color="#0b1220"/></linearGradient></defs><rect width="150" height="150" fill="url(#g)"/>${body}</svg>`;
  return new Response(svg, { headers: { "content-type": "image/svg+xml", "cache-control": "public, max-age=600", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'" } });
}
