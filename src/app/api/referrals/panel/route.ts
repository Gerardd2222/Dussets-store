import { api } from "@/server/security";
import { requireUser } from "@/server/auth";
import { referralPanel } from "@/server/referrals";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return api({ limit: ["referral-panel", 60, 60_000] }, async () => referralPanel((await requireUser()).id, new URL(req.url).origin));
}
