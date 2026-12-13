import { api } from "@/server/security";
import { requireUser } from "@/server/auth";
import { createCodeSchema, createReferralCode } from "@/server/referrals";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  return api({ write: true, limit: ["referral-code", 10, 10 * 60_000] }, async () => {
    const u = await requireUser();
    const { code } = createCodeSchema.parse(await req.json());
    return { code: await createReferralCode(u.id, code) };
  });
}
