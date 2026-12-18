import { api } from "@/server/security";
import { currentUser } from "@/server/auth";
import { membershipInfo } from "@/server/membership";
import { isCurrencyCode } from "@/server/domain/money";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const c = new URL(req.url).searchParams.get("currency");
  return api({ limit: ["membership", 60, 60_000] }, async () => membershipInfo((await currentUser())?.id ?? null, isCurrencyCode(c) ? c : "COP"));
}
