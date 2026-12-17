import { NextResponse, type NextRequest } from "next/server";

// Corre antes de cada página (ver node_modules/next/dist/docs/app/guides/content-security-policy.md):
//  - En producción, fuerza HTTPS (redirección 308) y envía HSTS.
//  - Genera un nonce por petición: solo los scripts de Next.js con ese nonce pueden ejecutarse
//    ('strict-dynamic'), así un script inyectado por XSS no corre aunque llegue a la página.

const isProd = process.env.NODE_ENV === "production";

export function proxy(request: NextRequest) {
  // Detrás de la plataforma (Vercel, nginx), el protocolo original llega en x-forwarded-proto.
  // Excepciones: localhost (pruebas locales en modo producción) y FORCE_HTTPS=false (si el proxy delante ya
  // redirige). Next.js marca "http" cuando la conexión le llega sin TLS.
  const host = (request.headers.get("host") ?? "").replace(/:\d+$/, "").replace(/^\[|\]$/g, "");
  const local = host === "localhost" || host === "127.0.0.1" || host === "::1";
  if (isProd && !local && process.env.FORCE_HTTPS !== "false" && request.headers.get("x-forwarded-proto") === "http") {
    // Se usa el dominio que pidió el visitante (validado: solo letras, números, puntos, guiones y puerto).
    const rawHost = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? "";
    if (!/^[a-z0-9.-]+(:\d{1,5})?$/i.test(rawHost)) return new NextResponse("Bad Request", { status: 400 });
    return NextResponse.redirect(`https://${rawHost}${request.nextUrl.pathname}${request.nextUrl.search}`, 308);
  }

  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isProd ? "" : " 'unsafe-eval'"}`,
    // Las animaciones escriben estilos en línea (style="..."): se permiten estilos, nunca scripts.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self'",
    // Cloudflare Turnstile (verificación anti-robots) se muestra en un marco de su dominio, solo si está configurado.
    ...(process.env.TURNSTILE_SITE_KEY ? ["frame-src https://challenges.cloudflare.com"] : []),
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(isProd ? ["upgrade-insecure-requests"] : []),
  ].join("; ");

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  if (isProd) response.headers.set("Strict-Transport-Security", "max-age=63072000; includeSubDomains; preload");
  return response;
}

export const config = {
  matcher: [
    // Todo menos archivos estáticos y prefetch de enlaces (no necesitan CSP propia).
    {
      source: "/((?!_next/static|_next/image|favicon.svg|img/|catalog/|icons/).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
