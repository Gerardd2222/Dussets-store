import { z } from "zod";
import { api } from "@/server/security";
import { signTestEvent, testProvider } from "@/server/payments/testProvider";
import { commerceEnabled, DomainError } from "@/server/errors";

export const dynamic = "force-dynamic";

const schema = z.object({
  outcome: z.enum(["succeeded", "failed", "expired"]),
  // Escenarios de prueba: reenviar el mismo webhook, o enviar uno con importe alterado.
  scenario: z.enum(["normal", "duplicate", "wrong_amount", "bad_signature"]).default("normal"),
});

/** "Checkout" del proveedor de prueba: decide el resultado y envía el webhook firmado al endpoint real. */
export async function POST(req: Request, ctx: RouteContext<"/api/test-provider/[ref]">) {
  return api({ write: true, limit: ["test-provider", 30, 60_000] }, async () => {
    if (commerceEnabled()) throw new DomainError("disabled", "El proveedor de prueba no existe con comercio real.", 404);
    const { ref } = await ctx.params;
    const input = schema.parse(await req.json());
    let ev = await testProvider.settle(ref, input.outcome);
    if (!ev) ev = await testProvider.eventFor(ref, input.outcome === "succeeded" ? "payment.succeeded" : input.outcome === "failed" ? "payment.failed" : "payment.expired");
    if (!ev) throw new DomainError("not_found", "Pago de prueba no encontrado.", 404);
    if (input.scenario === "wrong_amount") ev = { ...ev, id: `ev_${crypto.randomUUID()}`, amountMinor: ev.amountMinor - 1 };
    const body = JSON.stringify(ev);
    const sig = input.scenario === "bad_signature" ? "t=0,v1=" + "0".repeat(64) : signTestEvent(body);
    const url = new URL("/api/webhooks/test", req.url);
    const send = () => fetch(url, { method: "POST", body, headers: { "content-type": "application/json", "x-ds-signature": sig } }).then(async (r) => ({ status: r.status, body: await r.json() }));
    const first = await send();
    const second = input.scenario === "duplicate" ? await send() : null;
    return { webhook: first, duplicate: second };
  });
}
