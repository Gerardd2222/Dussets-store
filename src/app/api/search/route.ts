import { api } from "@/server/security";
import { parseCurrency, search } from "@/server/catalog";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return api({ limit: ["search", 120, 60_000] }, async () => {
    const u = new URL(req.url);
    const q = (u.searchParams.get("q") ?? "").slice(0, 80);
    return { q, items: await search(q, parseCurrency(u.searchParams.get("currency"))) };
  });
}
