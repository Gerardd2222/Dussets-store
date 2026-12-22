import { NextResponse } from "next/server";
import { z } from "zod";
import { getAdminData } from "@/server/admin";
import { DomainError } from "@/server/errors";
import { addPhoto, MAX_PHOTO_BYTES, removePhoto } from "@/server/evidence";
import { currentAdmin, errorResponse, forbidden, rateLimit, sameOrigin, tooMany } from "@/server/security";

export const dynamic = "force-dynamic";

const target = z.object({ code: z.string().min(3).max(40), lineId: z.string().min(1).max(80) });

async function admin() {
  return (await sameOrigin()) ? currentAdmin() : null;
}

export async function POST(req: Request) {
  const adm = await admin();
  if (!adm) return forbidden();
  if (!(await rateLimit("admin-evidence", 60, 60_000))) return tooMany();
  try {
    const len = Number(req.headers.get("content-length") ?? NaN);
    // Sin tamaño declarado no se lee el cuerpo.
    if (!(len <= MAX_PHOTO_BYTES + 64 * 1024)) throw new DomainError("too_large", "La foto pesa demasiado (máximo 10 MB).", 413);
    const form = await req.formData();
    const { code, lineId } = target.parse({ code: form.get("code"), lineId: form.get("lineId") });
    const photo = form.get("photo");
    if (!(photo instanceof File) || photo.size === 0) throw new DomainError("photo", "Elige una imagen.", 422);
    if (photo.size > MAX_PHOTO_BYTES) throw new DomainError("too_large", "La foto pesa demasiado (máximo 10 MB).", 413);
    await addPhoto(adm.actor, code, lineId, Buffer.from(await photo.arrayBuffer()));
    return NextResponse.json({ data: await getAdminData() });
  } catch (err) {
    return errorResponse(err);
  }
}

export async function DELETE(req: Request) {
  const adm = await admin();
  if (!adm) return forbidden();
  try {
    const b = target.extend({ id: z.string().max(60) }).parse(await req.json());
    await removePhoto(adm.actor, b.code, b.lineId, b.id);
    return NextResponse.json({ data: await getAdminData() });
  } catch (err) {
    return errorResponse(err);
  }
}
