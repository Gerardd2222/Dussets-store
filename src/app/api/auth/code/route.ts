import { api } from "@/server/security";
import { assertHuman } from "@/server/botCheck";
import { requestCodeSchema, requestLoginCode } from "@/server/auth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  return api({ write: true, limit: ["login-code", 5, 10 * 60_000] }, async () => {
    const body = await req.json();
    await assertHuman(body);
    const { email } = requestCodeSchema.parse(body);
    const { demoCode } = await requestLoginCode(email, new URL(req.url).origin);
    return { sent: true, demoCode };
  });
}
