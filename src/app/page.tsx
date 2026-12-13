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
import { requestCurrency } from "@/server/prefs";
import { GamesShowcase } from "@/components/sections/GamesShowcase";
import { PerksBanner } from "@/components/sections/PerksBanner";
import { readDb } from "@/server/store";

export const dynamic = "force-dynamic";

export default async function Home() {
  const currency = await requestCurrency();
  const [catalog, reviews, activity, games, popular, db] = await Promise.all([getCatalog(), getApprovedReviews(), getActivity(8), listGames(currency), popularProducts(currency, 8), readDb()]);
  return (
    <>
      <HeroSection deliveredClaim={catalog.settings.deliveredRobuxClaim} supportHours={catalog.settings.supportHours} />
      <ActivityTicker initial={activity} />
      <GamesShowcase games={games} currency={currency} popular={popular} />
      <DeliveryMethods />
      <Catalog />
      <PaymentMethods />
      <PerksBanner referral={db.settings.referral} membership={db.settings.membership} />
      <HowItWorks />
      <ReviewsMarquee reviews={reviews} />
      <FaqSection faqs={catalog.faqs} supportHours={catalog.settings.supportHours} />
      <RecentTransactions initial={activity} />
    </>
  );
}
