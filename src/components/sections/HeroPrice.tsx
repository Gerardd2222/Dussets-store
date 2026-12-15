"use client";

import { useStore } from "@/features/store/StoreProvider";

/** "Desde X por 200 Robux por Grupo" en la moneda elegida (precios calculados en el servidor). */
export function HeroPrice({ prices, minRobux }: { prices: Record<string, string>; minRobux: number }) {
  const { currency } = useStore();
  const price = prices[currency] ?? prices.COP;
  if (!price) return null;
  return (
    <p className="hero__price" data-hero-fade>
      Desde <strong>{price}</strong> por {minRobux.toLocaleString("es-CO")} Robux por Grupo.
    </p>
  );
}
