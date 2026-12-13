import { handleGatewayWebhook } from "@/server/payments/webhookRoute";

export const dynamic = "force-dynamic";

// URL de eventos de Wompi (panel → Desarrolladores → Eventos).
export async function POST(req: Request) {
  return handleGatewayWebhook("wompi", req);
}
