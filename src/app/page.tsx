import { referralNow } from "@/server/domain/perks";
import { HeroSection } from "@/components/sections/HeroSection";
import { DeliveryMethods } from "@/components/sections/DeliveryMethods";
import { Catalog } from "@/components/commerce/Catalog";
import { PaymentMethods } from "@/components/sections/PaymentMethods";
import { HowItWorks } from "@/components/sections/HowItWorks";
import { ReviewsMarquee } from "@/components/sections/ReviewsMarquee";
import { FaqSection } from "@/components/sections/FaqSection";
import { RecentTransactions } from "@/components/sections/RecentTransactions";
import { ActivityTicker } from "@/components/sections/ActivityTicker";
import { getActivity, getApprovedReviews, getCatalog } from "@/server/services";
import { listGames, popularProducts } from "@/server/catalog";
import { VISIBLE_CURRENCIES } from "@/server/domain/catalogSeed";
import { requestCurrency } from "@/server/prefs";
import { GamesShowcase } from "@/components/sections/GamesShowcase";
import { PerksBanner } from "@/components/sections/PerksBanner";
import { readDb } from "@/server/store";
import { quoteRobux } from "@/server/domain/robux";
import { formatMoney, type CurrencyCode } from "@/server/domain/money";

const withCode = (s: string, c: string) => (s.includes(c) ? s : `${s} ${c}`);

export const dynamic = "force-dynamic";

export default async function Home() {
  const currency = await requestCurrency();
  const [catalog, reviews, activity, games, popular, db] = await Promise.all([getCatalog(), getApprovedReviews(), getActivity(8), listGames(currency), popularProducts(currency, 8), readDb()]);
  // Precio de entrada por moneda: la misma regla que el pago (Grupo, cantidad mínima).
  const priced = Object.entries(db.settings.robuxPricing).filter((e): e is [CurrencyCode, NonNullable<(typeof e)[1]>] => !!e[1] && VISIBLE_CURRENCIES.includes(e[0] as CurrencyCode));
  const minRobux = db.settings.robuxPricing.COP?.min ?? 200;
  const fromPrices = Object.fromEntries(priced.map(([c, p]) => [c, withCode(formatMoney(quoteRobux(Math.max(minRobux, p.min), "group", p).totalMinor, c), c)]));
  return (
    <>
      <HeroSection deliveredClaim={catalog.settings.deliveredRobuxClaim} supportHours={catalog.settings.supportHours} fromPrices={fromPrices} minRobux={minRobux} currencies={priced.map(([c]) => c)} demo={!catalog.commerceEnabled} />
      <ActivityTicker initial={activity} />
      <GamesShowcase games={games} currency={currency} popular={popular} />
      <DeliveryMethods />
      <Catalog />
      <PaymentMethods />
      <PerksBanner referral={referralNow(db.settings.referral)} membership={db.settings.membership} currency={currency} />
      <HowItWorks />
      <ReviewsMarquee reviews={reviews} />
      <FaqSection faqs={catalog.faqs} supportHours={catalog.settings.supportHours} />
      <RecentTransactions initial={activity} />
    </>
  );
}
