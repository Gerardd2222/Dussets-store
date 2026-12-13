import { api } from "@/server/security";
import { currentUser } from "@/server/auth";
import { membershipInfo } from "@/server/membership";

export const dynamic = "force-dynamic";

export async function GET() {
  return api({ limit: ["membership", 60, 60_000] }, async () => membershipInfo((await currentUser())?.id ?? null));
}
