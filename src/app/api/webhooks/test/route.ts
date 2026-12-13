import { NextResponse } from "next/server";
import { testProvider } from "@/server/payments/testProvider";
import { processProviderEvent } from "@/server/checkout";
import { commerceEnabled } from "@/server/errors";
import { securityEvent } from "@/server/security";
import { MAX_WEBHOOK_BYTES } from "@/server/payments/gateways/common";

export const dynamic = "force-dynamic";

// Webhook del adaptador de PRUEBA. No existe con comercio real. Sin comprobación de origen (lo llama el
// proveedor), pero con firma HMAC y tolerancia de tiempo; solo afecta pagos creados con el proveedor de
// prueba. Duplicados y eventos fuera de orden se registran y no cambian nada.
export async function POST(req: Request) {
  if (commerceEnabled()) return new NextResponse(null, { status: 404 });
  if (Number(req.headers.get("content-length") ?? 0) > MAX_WEBHOOK_BYTES) return new NextResponse(null, { status: 413 });
  const raw = await req.text();
  const ev = await testProvider.verifyWebhook(raw, req.headers);
  if (!ev) {
    await securityEvent("webhook_bad_signature", "test");
    return NextResponse.json({ error: "invalid_signature" }, { status: 400 });
  }
  const r = await processProviderEvent(ev, "test");
  return NextResponse.json(r, { status: r.outcome === "rejected" ? 422 : 200 });
}
