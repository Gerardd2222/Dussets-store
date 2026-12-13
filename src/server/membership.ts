import "server-only";
import { readDb } from "./store.ts";
import { annualSavingPct, isMember, membershipPrice } from "./domain/perks.ts";

/** Planes y estado de la membresía para la página y la cuenta. */
export async function membershipInfo(userId: string | null) {
  const db = await readDb();
  const r = db.settings.membership;
  const u = userId ? db.users.find((x) => x.id === userId) : undefined;
  const ever = !!u?.everMember;
  return {
    rules: r,
    prices: {
      monthly: membershipPrice("monthly", ever, r),
      monthlyRegular: r.monthlyMinor,
      annual: r.annualMinor,
      annualPerMonth: Math.round(r.annualMinor / 12),
      annualSavingPct: annualSavingPct(r),
      firstMonthApplies: !ever,
    },
    state: u?.membership ? { ...u.membership, active: isMember(u.membership) } : null,
    baseCashbackBps: db.settings.rewards.cashbackBps,
  };
}
