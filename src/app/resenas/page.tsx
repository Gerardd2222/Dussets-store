import type { Metadata } from "next";
import { getApprovedReviews } from "@/server/services";
import { ReviewsPage } from "@/components/reviews/ReviewsPage";

export const metadata: Metadata = { title: "Reseñas", description: "Lo que dicen quienes compraron en Dussets Store, y deja la tuya." };
export const dynamic = "force-dynamic";

export default async function Page() {
  const reviews = await getApprovedReviews();
  return (
    <div className="page">
      <div className="wrap">
        <ReviewsPage reviews={reviews} />
      </div>
    </div>
  );
}
