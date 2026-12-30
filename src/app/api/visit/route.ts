import { z } from "zod";
import { VISIT_STEPS } from "@/server/domain/geo";
import { api, isAdmin } from "@/server/security";
import { countVisit } from "@/server/visits";

export const dynamic = "force-dynamic";

const schema = z.object({ step: z.enum(VISIT_STEPS), tz: z.string().max(64) });

/** Suma una visita por país. No guarda quién fue; el equipo con el panel abierto no cuenta. */
export async function POST(req: Request) {
  return api({ write: true, limit: ["visit", 60, 60_000] }, async () => {
    const { step, tz } = schema.parse(await req.json());
    if (!(await isAdmin())) await countVisit(step, tz);
    return { ok: true };
  });
}
