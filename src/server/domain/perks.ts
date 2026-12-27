// Referidos y membresía: reglas puras (sin "server-only") para probarlas con node --test.
// Todo el dinero en unidades mínimas enteras; los porcentajes en puntos básicos (100 = 1 %).

import type { CurrencyCode } from "./money.ts";

export interface ReferralRules {
  enabled: boolean;
  /** Lo que gana quien invita, sobre lo que paga su amigo (500 = 5 %). */
  commissionBps: number;
  /** Descuento del amigo en su primera compra (500 = 5 %). */
  friendDiscountBps: number;
  /** Fin de la promoción (ISO) si el descuento del amigo está subido ahora mismo. */
  friendBoostUntil?: string | null;
}

export type MembershipPlan = "monthly" | "annual";
export interface MembershipRules {
  enabled: boolean;
  name: string;
  monthlyMinor: number;
  /** Precio del primer mes para quien nunca ha sido miembro. */
  firstMonthMinor: number;
  annualMinor: number;
  /** Cashback adicional para miembros (200 = +2 %). */
  cashbackBonusBps: number;
  /** Cupón de bienvenida: descuento único en la siguiente compra (500 = 5 %). */
  welcomeDiscountBps: number;
  /** Precio por volumen de Robux desde esta cantidad para miembros (los demás, desde el tramo normal). */
  wholesaleFromRobux: number;
  /** Precios en otras monedas (COP usa los campos de arriba). Una moneda sin precio no ofrece la membresía. */
  prices?: Partial<Record<CurrencyCode, MembershipPrices>>;
}

export interface MembershipPrices {
  firstMonthMinor: number;
  monthlyMinor: number;
  annualMinor: number;
}

/**
 * Precios fuera de Colombia (decisión de Dussets, 2026-12-18): proporcionales a los de COP según el precio de
 * 1.000 Robux por Gamepass en cada moneda, redondeados.
 */
export const DEFAULT_MEMBERSHIP_PRICES: Partial<Record<CurrencyCode, MembershipPrices>> = {
  MXN: { firstMonthMinor: 4_500, monthlyMinor: 8_500, annualMinor: 67_500 },
  USD: { firstMonthMinor: 230, monthlyMinor: 430, annualMinor: 3_440 },
  USDT: { firstMonthMinor: 230, monthlyMinor: 430, annualMinor: 3_440 },
  PEN: { firstMonthMinor: 790, monthlyMinor: 1_480, annualMinor: 11_800 },
  CLP: { firstMonthMinor: 2_350, monthlyMinor: 4_370, annualMinor: 34_900 },
  ARS: { firstMonthMinor: 374_000, monthlyMinor: 696_500, annualMinor: 5_563_000 },
  BRL: { firstMonthMinor: 1_300, monthlyMinor: 2_450, annualMinor: 19_500 },
};

/** Precios del plan en una moneda, o null si no se vende en esa moneda. */
export function membershipPricesIn(r: MembershipRules, currency: CurrencyCode): MembershipPrices | null {
  if (currency === "COP") return { firstMonthMinor: r.firstMonthMinor, monthlyMinor: r.monthlyMinor, annualMinor: r.annualMinor };
  const p = r.prices?.[currency];
  return p && p.firstMonthMinor > 0 && p.monthlyMinor > 0 && p.annualMinor > 0 ? p : null;
}

export interface MembershipState {
  plan: MembershipPlan;
  since: string;
  until: string;
  welcomeUsed: boolean;
}

export const DEFAULT_REFERRAL: ReferralRules = { enabled: true, commissionBps: 500, friendDiscountBps: 500 };

/** Promoción (decisión de Dussets, 27/12/2026): 10 % para el amigo hasta el 6 de enero, 11:59 p. m. de Colombia. Vuelve sola a lo configurado. */
export const FRIEND_BOOST = { bps: 1_000, endsAt: "2027-01-07T05:00:00.000Z" } as const;
/** Reglas de referidos que valen en este momento. Usar siempre esta función, no `settings.referral` directo. */
export function referralNow(r: ReferralRules, at = Date.now()): ReferralRules {
  const on = r.enabled && at < Date.parse(FRIEND_BOOST.endsAt) && r.friendDiscountBps < FRIEND_BOOST.bps;
  return on ? { ...r, friendDiscountBps: FRIEND_BOOST.bps, friendBoostUntil: FRIEND_BOOST.endsAt } : { ...r, friendBoostUntil: null };
}
export const DEFAULT_MEMBERSHIP: MembershipRules = {
  enabled: true,
  name: "Dussets Plus",
  monthlyMinor: 14_900,
  firstMonthMinor: 8_000,
  annualMinor: 119_000,
  cashbackBonusBps: 100,
  welcomeDiscountBps: 500,
  wholesaleFromRobux: 1_000,
  prices: DEFAULT_MEMBERSHIP_PRICES,
};

export const bpsOf = (amountMinor: number, bps: number) => (amountMinor > 0 && bps > 0 ? Math.floor((amountMinor * bps) / 10_000) : 0);

/** Código de referido: 4 a 16 letras o números, sin distinguir mayúsculas. */
export const REFERRAL_CODE = /^[A-Z0-9]{4,16}$/;
export function normalizeCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}
export function suggestCode(base: string, taken: (c: string) => boolean): string {
  const root = normalizeCode(base).slice(0, 10) || "DUSSETS";
  const padded = root.length >= 4 ? root : (root + "PLAY").slice(0, 4);
  if (!taken(padded)) return padded;
  for (let i = 2; i < 10_000; i++) {
    const c = `${padded.slice(0, 12)}${i}`;
    if (!taken(c)) return c;
  }
  return `${padded.slice(0, 8)}${Date.now().toString(36).toUpperCase().slice(-6)}`;
}

export function isMember(m: MembershipState | null | undefined, at = Date.now()): boolean {
  return !!m && Date.parse(m.until) > at;
}

/** Precio del plan: el primer mes rebajado solo si nunca fue miembro. */
export function membershipPrice(plan: MembershipPlan, everMember: boolean, r: MembershipPrices): number {
  if (plan === "annual") return r.annualMinor;
  return everMember ? r.monthlyMinor : r.firstMonthMinor;
}

/** Nueva fecha de vencimiento: suma el periodo desde hoy o desde el vencimiento actual si aún está activa. */
export function extendUntil(currentUntil: string | null | undefined, plan: MembershipPlan, at = new Date()): string {
  const base = currentUntil && Date.parse(currentUntil) > at.getTime() ? new Date(currentUntil) : new Date(at);
  const d = new Date(base);
  d.setUTCMonth(d.getUTCMonth() + (plan === "annual" ? 12 : 1));
  return d.toISOString();
}

/** Ahorro del plan anual frente a 12 meses al precio normal, en %. */
export function annualSavingPct(r: MembershipPrices): number {
  const full = r.monthlyMinor * 12;
  return full > 0 ? Math.round(((full - r.annualMinor) / full) * 100) : 0;
}

/**
 * Descuento de una compra: el mayor entre el de primera compra por referido y el cupón de bienvenida
 * de la membresía (no se suman). La membresía misma nunca lleva descuento.
 */
export type DiscountReason = "referral" | "member_welcome" | "promo";

export function purchaseDiscount(
  baseMinor: number,
  opts: { referralFirstPurchase: boolean; memberWelcome: boolean; promoBps?: number },
  ref: ReferralRules,
  mem: MembershipRules,
): { discountMinor: number; reason: DiscountReason | null } {
  const a = opts.referralFirstPurchase && ref.enabled ? bpsOf(baseMinor, ref.friendDiscountBps) : 0;
  const b = opts.memberWelcome && mem.enabled ? bpsOf(baseMinor, mem.welcomeDiscountBps) : 0;
  const c = opts.promoBps ? bpsOf(baseMinor, opts.promoBps) : 0;
  if (a === 0 && b === 0 && c === 0) return { discountMinor: 0, reason: null };
  // El mayor; a igualdad, el código promocional se guarda para otra compra (no se gasta).
  if (c > a && c > b) return { discountMinor: c, reason: "promo" };
  return a >= b ? { discountMinor: a, reason: "referral" } : { discountMinor: b, reason: "member_welcome" };
}

// ---------- Códigos promocionales ----------

export interface PromoCode {
  /** En mayúsculas, sin espacios. */
  code: string;
  /** Descuento en puntos básicos (500 = 5 %). */
  bps: number;
  startsAt: string | null;
  /** Vence en este instante (exclusivo). */
  endsAt: string;
  active: boolean;
  /** Cada cliente lo usa una sola vez (en una compra pagada). */
  onePerCustomer: boolean;
  note: string;
}

/** Navidad 2026 (decisión de Dussets, 2026-12-20): 5 % en una compra, hasta el 1 de enero inclusive en Colombia. */
export const DEFAULT_PROMOS: PromoCode[] = [
  { code: "DUSSETSCHRISTMAS", bps: 500, startsAt: null, endsAt: "2027-01-02T05:00:00.000Z", active: true, onePerCustomer: true, note: "Navidad: 5 % en una compra, hasta el 1 de enero" },
];

export const normalizePromo = (code: string) => code.trim().toUpperCase().replace(/\s+/g, "");

/** Valida un código para un cliente. Devuelve el descuento o el motivo en español. */
export function checkPromo(promos: PromoCode[], code: string, used: readonly string[], at = Date.now()): { ok: true; promo: PromoCode } | { ok: false; message: string } {
  const p = promos.find((x) => x.code === normalizePromo(code));
  if (!p || !p.active) return { ok: false, message: "Ese código no existe." };
  if (p.startsAt && Date.parse(p.startsAt) > at) return { ok: false, message: "Ese código todavía no está activo." };
  if (Date.parse(p.endsAt) <= at) return { ok: false, message: "Ese código ya venció." };
  if (p.onePerCustomer && used.includes(p.code)) return { ok: false, message: "Ya usaste este código en una compra anterior." };
  return { ok: true, promo: p };
}
