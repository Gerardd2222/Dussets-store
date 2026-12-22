import { readPhoto } from "@/server/evidence";
import { isAdmin, sessionUser } from "@/server/security";

export const dynamic = "force-dynamic";

// Foto de la entrega: solo para el dueño del pedido (ya entregado) y para el equipo.
export async function GET(_req: Request, ctx: { params: Promise<{ code: string; id: string }> }) {
  const { code, id } = await ctx.params;
  const photo = await readPhoto({ admin: await isAdmin(), userId: (await sessionUser())?.id ?? null }, code, id);
  if (!photo) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  return new Response(new Uint8Array(photo), { headers: { "Content-Type": "image/webp", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}
