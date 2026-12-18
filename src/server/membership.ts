import "server-only";
import { readDb } from "./store.ts";
import { basePer1000, tiersOf } from "./domain/robux.ts";
import { annualSavingPct, isMember, membershipPrice, membershipPricesIn } from "./domain/perks.ts";
import type { CurrencyCode } from "./domain/money.ts";

/** Planes y estado de la membresía para la página y la cuenta, con los precios en la moneda pedida (o en COP si no hay). */
export async function membershipInfo(userId: string | null, wanted: CurrencyCode = "COP") {
  const db = await readDb();
  const r = db.settings.membership;
  const u = userId ? db.users.find((x) => x.id === userId) : undefined;
  const ever = !!u?.everMember;
  const own = membershipPricesIn(r, wanted);
  const currency: CurrencyCode = own ? wanted : "COP";
  const p = own ?? membershipPricesIn(r, "COP")!;
  const { prices: _byCurrency, ...rules } = r;
  return {
    currency,
    rules: { ...rules, firstMonthMinor: p.firstMonthMinor, monthlyMinor: p.monthlyMinor, annualMinor: p.annualMinor },
    prices: {
      monthly: membershipPrice("monthly", ever, p),
      monthlyRegular: p.monthlyMinor,
      annual: p.annualMinor,
      annualPerMonth: Math.round(p.annualMinor / 12),
      annualSavingPct: annualSavingPct(p),
      firstMonthApplies: !ever,
    },
    state: u?.membership ? { ...u.membership, active: isMember(u.membership) } : null,
    baseCashbackBps: db.settings.rewards.cashbackBps,
    // Precios de Robux por Gamepass para la comparación de la página.
    robux: (() => {
      const rp = db.settings.robuxPricing[currency];
      const t = rp ? tiersOf("gamepass", rp)[0] : undefined;
      return rp && t ? { normal1000: basePer1000("gamepass", rp), tierFrom: t.fromRobux, tier1000: t.per1000 } : null;
    })(),
  };
}
