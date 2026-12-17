import { api } from "@/server/security";
import { assertHuman } from "@/server/botCheck";
import { forgotSchema, requestPasswordReset } from "@/server/auth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  return api({ write: true, limit: ["password-forgot", 5, 30 * 60_000] }, async () => {
    const body = await req.json();
    await assertHuman(body);
    const { email } = forgotSchema.parse(body);
    const { demoLink } = await requestPasswordReset(email, new URL(req.url).origin);
    // Misma respuesta exista o no la cuenta.
    return { sent: true, demoLink };
  });
}
