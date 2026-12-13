import { handleGatewayWebhook } from "@/server/payments/webhookRoute";

export const dynamic = "force-dynamic";

// notification_url de dLocal Go (pagos y reembolsos).
export async function POST(req: Request) {
  return handleGatewayWebhook("dlocalgo", req);
}
