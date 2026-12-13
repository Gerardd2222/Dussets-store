// Referidos y membresía: reglas puras (sin "server-only") para probarlas con node --test.
// Todo el dinero en unidades mínimas enteras; los porcentajes en puntos básicos (100 = 1 %).

export interface ReferralRules {
  enabled: boolean;
  /** Lo que gana quien invita, sobre lo que paga su amigo (500 = 5 %). */
  commissionBps: number;
  /** Descuento del amigo en su primera compra (500 = 5 %). */
  friendDiscountBps: number;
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
}

export interface MembershipState {
  plan: MembershipPlan;
  since: string;
  until: string;
  welcomeUsed: boolean;
}

export const DEFAULT_REFERRAL: ReferralRules = { enabled: true, commissionBps: 500, friendDiscountBps: 500 };
export const DEFAULT_MEMBERSHIP: MembershipRules = {
  enabled: true,
  name: "Dussets Plus",
  monthlyMinor: 14_900,
  firstMonthMinor: 8_000,
  annualMinor: 119_000,
  cashbackBonusBps: 100,
  welcomeDiscountBps: 500,
  wholesaleFromRobux: 1_000,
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
export function membershipPrice(plan: MembershipPlan, everMember: boolean, r: MembershipRules): number {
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
export function annualSavingPct(r: MembershipRules): number {
  const full = r.monthlyMinor * 12;
  return full > 0 ? Math.round(((full - r.annualMinor) / full) * 100) : 0;
}

/**
 * Descuento de una compra: el mayor entre el de primera compra por referido y el cupón de bienvenida
 * de la membresía (no se suman). La membresía misma nunca lleva descuento.
 */
export function purchaseDiscount(baseMinor: number, opts: { referralFirstPurchase: boolean; memberWelcome: boolean }, ref: ReferralRules, mem: MembershipRules): { discountMinor: number; reason: "referral" | "member_welcome" | null } {
  const a = opts.referralFirstPurchase && ref.enabled ? bpsOf(baseMinor, ref.friendDiscountBps) : 0;
  const b = opts.memberWelcome && mem.enabled ? bpsOf(baseMinor, mem.welcomeDiscountBps) : 0;
  if (a === 0 && b === 0) return { discountMinor: 0, reason: null };
  return a >= b ? { discountMinor: a, reason: "referral" } : { discountMinor: b, reason: "member_welcome" };
}
