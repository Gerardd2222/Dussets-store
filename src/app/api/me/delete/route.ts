import { cookies } from "next/headers";
import { api } from "@/server/security";
import { requireUser } from "@/server/auth";
import { deleteAccountSchema, deleteMyAccount } from "@/server/privacy";
import { cookieName } from "@/server/sessions";

export const dynamic = "force-dynamic";

// Eliminar la cuenta (derecho de supresión). Pide escribir ELIMINAR y la contraseña si la cuenta tiene.
export async function POST(req: Request) {
  return api({ write: true, limit: ["me-delete", 5, 60 * 60_000] }, async () => {
    const u = await requireUser();
    const r = await deleteMyAccount(u.id, deleteAccountSchema.parse(await req.json()));
    const jar = await cookies();
    jar.delete(cookieName("user"));
    jar.delete(cookieName("admin"));
    return r;
  });
}
