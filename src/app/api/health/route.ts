import { NextResponse } from "next/server";
import { readDb } from "@/server/store";

export const dynamic = "force-dynamic";

// Para el monitoreo externo (p. ej. UptimeRobot): responde 200 si la tienda y su base funcionan.
// No revela versiones, rutas ni datos.
export async function GET() {
  try {
    const db = await readDb();
    const ok = Array.isArray(db.products) && db.products.length > 0;
    return NextResponse.json({ ok, paymentsPaused: !!db.settings.payments?.paused }, { status: ok ? 200 : 503, headers: { "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ ok: false }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}
