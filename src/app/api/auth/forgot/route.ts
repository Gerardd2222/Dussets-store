import { api } from "@/server/security";
import { forgotSchema, requestPasswordReset } from "@/server/auth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  return api({ write: true, limit: ["password-forgot", 5, 30 * 60_000] }, async () => {
    const { email } = forgotSchema.parse(await req.json());
    const { demoLink } = await requestPasswordReset(email, new URL(req.url).origin);
    // Misma respuesta exista o no la cuenta.
    return { sent: true, demoLink };
  });
}
