import { api } from "@/server/security";
import { requireUser } from "@/server/auth";
import { applyCodeSchema, applyReferralCode } from "@/server/referrals";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  return api({ write: true, limit: ["referral-apply", 10, 10 * 60_000] }, async () => {
    const u = await requireUser();
    const { code } = applyCodeSchema.parse(await req.json());
    return applyReferralCode(u.id, code);
  });
}
