import { api } from "@/server/security";
import { signOut } from "@/server/auth";

export async function POST() {
  return api({ write: true }, async () => {
    await signOut();
    return { ok: true };
  });
}
