import { api } from "@/server/security";
import { requestCodeSchema, requestLoginCode } from "@/server/auth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  return api({ write: true, limit: ["login-code", 5, 10 * 60_000] }, async () => {
    const { email } = requestCodeSchema.parse(await req.json());
    const { demoCode } = await requestLoginCode(email, new URL(req.url).origin);
    return { sent: true, demoCode };
  });
}
