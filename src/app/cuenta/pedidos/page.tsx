import { pageUser } from "@/server/auth";
import { listOrdersForUser } from "@/server/checkout";
import { OrdersView } from "@/components/account/OrdersView";

export const dynamic = "force-dynamic";

export default async function OrdersPage() {
  const orders = await listOrdersForUser((await pageUser("/cuenta/pedidos")).id);
  return (
    <>
      <header className="page__head"><h1>Pedidos</h1><p className="muted">Paga lo pendiente, sigue cada entrega y busca cualquier pedido. El pago y la entrega van por separado.</p></header>
      <OrdersView initial={orders} />
    </>
  );
}
