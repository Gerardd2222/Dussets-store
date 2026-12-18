import type { Metadata, Viewport } from "next";
import { Sora, Figtree } from "next/font/google";
import Script from "next/script";
import { headers } from "next/headers";
import "@/styles/globals.css";
import "@/styles/motion.css";
import "@/styles/shop.css";
import "@/styles/theme.css";
import { MotionProvider } from "@/components/motion/MotionProvider";
import { MOTION_HEAD_SCRIPT } from "@/lib/motion/headScript";
import { getCatalog } from "@/server/services";
import { requestCurrency } from "@/server/prefs";
import { StoreProvider } from "@/features/store/StoreProvider";
import { Header } from "@/components/layout/Header";
import { CartDrawer } from "@/components/shop/CartDrawer";
import { Toasts } from "@/components/ui/Toasts";
import { AssistantWidget } from "@/components/assistant/AssistantWidget";
import { PendingPayNudge } from "@/components/account/PendingPayNudge";
import { Suspense } from "react";
import { Footer } from "@/components/layout/Footer";
import { DemoBanner } from "@/components/layout/DemoBanner";

const sora = Sora({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-sora", display: "swap" });
const figtree = Figtree({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-figtree", display: "swap" });

export const metadata: Metadata = {
  // Dirección pública para las vistas previas (Discord, WhatsApp…) y los buscadores: la misma que usa el resto de la tienda.
  metadataBase: new URL(process.env.PUBLIC_URL || process.env.SITE_URL || "http://localhost:3000"),
  title: { default: "Dussets Store · La mejor tienda de Robux global", template: "%s · Dussets Store" },
  description:
    "Robux por Grupo o Gamepass desde 200 Robux. Mira el precio en tu moneda antes de pedir y sigue tu pedido paso a paso.",
  openGraph: {
    title: "Dussets Store · La mejor tienda de Robux global",
    description: "Robux por Grupo o Gamepass desde 200 Robux. Paga en tu moneda (COP, MXN, USD, USDT y más) con Nequi, Bancolombia, Binance Pay o tarjeta.",
    type: "website",
    locale: "es_CO",
    images: [{ url: "/img/share.jpg", width: 1200, height: 630, alt: "Dussets Store, la mejor tienda de Robux global: personaje de bloques con monedas cromadas" }],
  },
  twitter: { card: "summary_large_image" },
  icons: { icon: "/favicon.svg" },
};

export const viewport: Viewport = {
  themeColor: "#080808",
  colorScheme: "dark",
  viewportFit: "cover",
};

export const dynamic = "force-dynamic";

export default async function RootLayout({ children, modal }: { children: React.ReactNode; modal: React.ReactNode }) {
  const catalog = await getCatalog();
  // Nonce de la política de seguridad (lo genera src/proxy.ts en cada petición).
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html lang="es-CO" className={`${sora.variable} ${figtree.variable}`} suppressHydrationWarning>
      <body>
        {/* Decide el modo de movimiento antes de pintar (sistema o preferencia guardada) */}
        <Script id="motion-mode" strategy="beforeInteractive" nonce={nonce}>{MOTION_HEAD_SCRIPT}</Script>
        <MotionProvider>
          <StoreProvider catalog={catalog} initialCurrency={await requestCurrency()}>
            <Suspense><Header /></Suspense>
            <main id="contenido">{children}</main>
            {modal}
            <CartDrawer />
            <Toasts />
            <AssistantWidget />
            <PendingPayNudge />
            {!catalog.commerceEnabled && <DemoBanner />}
            <Footer supportHours={catalog.settings.supportHours} discordUrl={catalog.settings.community?.discordUrl} />
          </StoreProvider>
        </MotionProvider>
      </body>
    </html>
  );
}
