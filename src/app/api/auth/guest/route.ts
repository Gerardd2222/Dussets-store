import { api } from "@/server/security";
import { assertHuman } from "@/server/botCheck";
import { guestSchema, startGuest } from "@/server/auth";

export const dynamic = "force-dynamic";

/** Comprar solo con el correo. Responde igual exista o no una cuenta con ese correo. */
export async function POST(req: Request) {
  return api({ write: true, limit: ["guest", 10, 60 * 60_000] }, async () => {
    const body = await req.json();
    await assertHuman(body);
    const { email } = guestSchema.parse(body);
    await startGuest(email);
    return { user: { email, guest: true } };
  });
}
