// Precios de Robux por moneda (cada 1.000 Robux, en unidades mínimas). Módulo puro: lo usan la base
// de datos (valores iniciales) y las pruebas.
import type { CurrencyCode } from "./money.ts";
import type { RobuxPricing } from "./robux.ts";

export const ROBUX_PRICES: Partial<Record<CurrencyCode, RobuxPricing>> = {
    // Precios entregados por Dussets (por cada 1.000 Robux). Gamepass baja desde 2.000 Robux.
    // Grupo fuera de Colombia: proporcional al de Colombia (25.000 frente a 27.000); Dussets puede cambiarlo.
    COP: { minorPerRobux: { group: 25, gamepass: 27 }, min: 200, max: 100_000, volumeDiscounts: [], tiers: { gamepass: [{ fromRobux: 2_000, minorPerRobux: 26 }] } },
    MXN: { minorPerRobux: { group: 0, gamepass: 0 }, minorPer1000: { group: 14_167, gamepass: 15_300 }, min: 200, max: 100_000, volumeDiscounts: [], tiers: { gamepass: [{ fromRobux: 2_000, minorPer1000: 14_800 }] } },
    // USDT (Binance) vale lo mismo que el dólar: mismos precios que USD.
    USDT: { minorPerRobux: { group: 0, gamepass: 0 }, minorPer1000: { group: 722, gamepass: 780 }, min: 200, max: 100_000, volumeDiscounts: [], tiers: { gamepass: [{ fromRobux: 2_000, minorPer1000: 750 }] } },
    USD: { minorPerRobux: { group: 0, gamepass: 0 }, minorPer1000: { group: 722, gamepass: 780 }, min: 200, max: 100_000, volumeDiscounts: [], tiers: { gamepass: [{ fromRobux: 2_000, minorPer1000: 750 }] } },
    ARS: { minorPerRobux: { group: 0, gamepass: 0 }, minorPer1000: { group: 1_168_704, gamepass: 1_262_200 }, min: 200, max: 100_000, volumeDiscounts: [], tiers: { gamepass: [{ fromRobux: 2_000, minorPer1000: 1_215_500 }] } },
    PEN: { minorPerRobux: { group: 0, gamepass: 0 }, minorPer1000: { group: 2_482, gamepass: 2_681 }, min: 200, max: 100_000, volumeDiscounts: [], tiers: { gamepass: [{ fromRobux: 2_000, minorPer1000: 2_582 }] } },
    // Brasil (decisión de Dussets, 2026-12-18): precios de Colombia con el dólar a 3.500 COP y 5,68 BRL por dólar.
    // 27.000 → 43,90 (Gamepass), 26.000 desde 2.000 → 42,20, 25.000 → 40,60 (Grupo).
    BRL: { minorPerRobux: { group: 0, gamepass: 0 }, minorPer1000: { group: 4_060, gamepass: 4_390 }, min: 200, max: 100_000, volumeDiscounts: [], tiers: { gamepass: [{ fromRobux: 2_000, minorPer1000: 4_220 }] } },
    CLP: { minorPerRobux: { group: 0, gamepass: 0 }, minorPer1000: { group: 7_328, gamepass: 7_914 }, min: 200, max: 100_000, volumeDiscounts: [], tiers: { gamepass: [{ fromRobux: 2_000, minorPer1000: 7_620 }] } },
};
