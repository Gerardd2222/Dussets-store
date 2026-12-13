import { api } from "@/server/security";
import { requireUser } from "@/server/auth";
import { getApprovedReviews, reviewSchema, submitReview } from "@/server/services";

export const dynamic = "force-dynamic";

export async function GET() {
  return api({}, async () => ({ items: await getApprovedReviews() }));
}

export async function POST(req: Request) {
  return api({ write: true, limit: ["review", 5, 60_000] }, async () => {
    const u = await requireUser();
    const r = await submitReview(u.id, reviewSchema.parse(await req.json()));
    return { ok: true, ...r };
  });
}
