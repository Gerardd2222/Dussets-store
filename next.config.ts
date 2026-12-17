import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  // La Content-Security-Policy (con nonce por petición) y HSTS los pone src/proxy.ts.
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
  { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Sin mapas de código fuente en producción (no se expone el código del servidor ni comentarios).
  productionBrowserSourceMaps: false,
  images: {
    // Solo WebP: AVIF pesa un poco menos pero tarda mucho más en generarse, y la primera visita
    // a cada imagen se quedaba "cargando" mientras se convertía.
    formats: ["image/webp"],
    // Las imágenes optimizadas se guardan 30 días (si cambia una imagen, cambia su nombre).
    minimumCacheTTL: 60 * 60 * 24 * 30,
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // Imágenes de los correos: las cargan clientes de correo de otros dominios.
      { source: "/email/:path*", headers: [{ key: "Cross-Origin-Resource-Policy", value: "cross-origin" }] },
    ];
  },
};

export default nextConfig;
