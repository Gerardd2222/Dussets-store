import { NextResponse } from "next/server";
import { requireUser } from "@/server/auth";
import { exportMyData } from "@/server/privacy";
import { errorResponse, rateLimit, tooMany } from "@/server/security";

export const dynamic = "force-dynamic";

// Descarga de "mis datos" (derecho a conocer, Ley 1581). Solo los de la cuenta que lo pide.
export async function GET() {
  if (!(await rateLimit("me-export", 5, 60 * 60_000))) return tooMany();
  try {
    const u = await requireUser();
    const data = await exportMyData(u);
    return new NextResponse(JSON.stringify(data, null, 2), {
      headers: {
        "content-type": "application/json; charset=utf-8",
        "content-disposition": `attachment; filename="mis-datos-dussets-${new Date().toISOString().slice(0, 10)}.json"`,
        "cache-control": "no-store",
      },
    });
  } catch (err) {
    return errorResponse(err);
  }
}
