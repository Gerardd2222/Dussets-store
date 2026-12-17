import { api } from "@/server/security";
import { requireUser, signOutOtherDevices } from "@/server/auth";

export const dynamic = "force-dynamic";

// Cerrar la cuenta en los demás dispositivos.
export async function POST() {
  return api({ write: true, limit: ["me-sessions", 10, 60_000] }, async () => signOutOtherDevices((await requireUser()).id));
}
