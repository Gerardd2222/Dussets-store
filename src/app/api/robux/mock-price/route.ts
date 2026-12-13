import { z } from "zod";
import { api } from "@/server/security";
import { requireUser } from "@/server/auth";
import { mockSetPassPrice, roblox } from "@/server/roblox/gateway";
import { DomainError } from "@/server/errors";

export const dynamic = "force-dynamic";

// SOLO en simulación (ROBLOX_GATEWAY=mock): representa al cliente cambiando el precio en Roblox.
export async function POST(req: Request) {
  return api({ write: true }, async () => {
    await requireUser();
    if (roblox().mode !== "mock") throw new DomainError("not_mock", "Solo disponible en simulación.", 404);
    const { passId, price } = z.object({ passId: z.number().int().positive(), price: z.number().int().positive() }).parse(await req.json());
    if (!mockSetPassPrice(passId, price)) throw new DomainError("not_found", "Pase de simulación no encontrado.", 404);
    return { ok: true, note: "Roblox reflejará el cambio tras una lectura (propagación simulada)." };
  });
}
