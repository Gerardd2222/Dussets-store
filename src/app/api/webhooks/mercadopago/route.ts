import { handleGatewayWebhook } from "@/server/payments/webhookRoute";

export const dynamic = "force-dynamic";

// URL de notificaciones de Mercado Pago (evento "Pagos"). La firma cubre el data.id de la consulta.
export async function POST(req: Request) {
  const dataId = new URL(req.url).searchParams.get("data.id");
  return handleGatewayWebhook("mercadopago", req, dataId ? { "x-ds-query-data-id": dataId } : {});
}
