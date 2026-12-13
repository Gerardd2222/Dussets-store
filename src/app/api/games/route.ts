import { api } from "@/server/security";
import { listGames, parseCurrency } from "@/server/catalog";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return api({}, async () => ({ items: await listGames(parseCurrency(new URL(req.url).searchParams.get("currency"))) }));
}
