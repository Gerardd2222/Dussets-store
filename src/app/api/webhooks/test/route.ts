import { NextResponse } from "next/server";
import { testProvider } from "@/server/payments/testProvider";
import { processProviderEvent } from "@/server/checkout";

export const dynamic = "force-dynamic";

// Webhook del adaptador de PRUEBA. Sin comprobación de origen (lo llama el proveedor), pero con firma
// HMAC y tolerancia de tiempo. Duplicados y eventos fuera de orden se registran y no cambian nada.
export async function POST(req: Request) {
  const raw = await req.text();
  const ev = await testProvider.verifyWebhook(raw, req.headers);
  if (!ev) return NextResponse.json({ error: "invalid_signature" }, { status: 400 });
  const r = await processProviderEvent(ev);
  return NextResponse.json(r, { status: r.outcome === "rejected" ? 422 : 200 });
}
