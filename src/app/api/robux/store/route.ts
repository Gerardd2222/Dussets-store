import { api } from "@/server/security";
import { currentUser } from "@/server/auth";
import { robuxStorefront } from "@/server/robuxStore";
import { parseCurrency } from "@/server/catalog";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return api({ limit: ["robux-store", 120, 60_000] }, async () => {
    const u = await currentUser();
    return robuxStorefront(parseCurrency(new URL(req.url).searchParams.get("currency")), u?.id ?? null);
  });
}
