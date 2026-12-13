import "server-only";
import { NextResponse } from "next/server";
import { providerById } from "./registry.ts";
import { GatewayError, MAX_WEBHOOK_BYTES } from "./gateways/common.ts";
import { processProviderEvent } from "../checkout.ts";
import { securityEvent } from "../security.ts";

/**
 * Manejo común de notificaciones de pasarelas reales:
 *  1. tamaño acotado y cuerpo crudo (la firma se calcula sobre los bytes recibidos);
 *  2. firma verificada por el adaptador, que además CONSULTA el pago en la pasarela;
 *  3. cada evento se aplica de forma idempotente (dedupe por id, importe y moneda comparados, orden).
 * Respuestas: 401 firma inválida · 500 si la consulta a la pasarela falla (la pasarela reintenta) · 200 si se procesó.
 */
export async function handleGatewayWebhook(gatewayId: string, req: Request, extraHeaders: Record<string, string> = {}) {
  const provider = providerById(gatewayId);
  if (!provider || !provider.configured()) return NextResponse.json({ error: "not_configured" }, { status: 404 });
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > MAX_WEBHOOK_BYTES) return new NextResponse(null, { status: 413 });
  const raw = await req.text();
  const headers = new Headers(req.headers);
  // Cabeceras internas: nunca se aceptan del exterior, solo las que pone la ruta.
  for (const k of [...headers.keys()]) if (k.startsWith("x-ds-")) headers.delete(k);
  for (const [k, v] of Object.entries(extraHeaders)) headers.set(k, v);
  let events;
  try {
    events = await provider.handleWebhook(raw, headers);
  } catch (e) {
    console.error("[webhook]", { gateway: gatewayId, code: e instanceof GatewayError ? e.code : "error" });
    return NextResponse.json({ error: "upstream" }, { status: 500 });
  }
  if (events === null) {
    await securityEvent("webhook_bad_signature", gatewayId);
    return NextResponse.json({ error: "invalid_signature" }, { status: 401 });
  }
  const results = [];
  for (const ev of events) results.push(await processProviderEvent(ev, gatewayId));
  console.log("[webhook]", { gateway: gatewayId, events: events.length, outcomes: results.map((r) => r.outcome) });
  return NextResponse.json({ received: true });
}
