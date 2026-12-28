import { pageUser } from "@/server/auth";
import { listOrdersForUser } from "@/server/checkout";
import { listOutsidePurchases } from "@/server/account";
import { OrdersView } from "@/components/account/OrdersView";
import { OutsidePurchases } from "@/components/account/OutsidePurchases";

export const dynamic = "force-dynamic";

export default async function OrdersPage() {
  const { id } = await pageUser("/cuenta/pedidos");
  const [orders, outside] = await Promise.all([listOrdersForUser(id), listOutsidePurchases(id)]);
  return (
    <>
      <header className="page__head"><h1>Pedidos</h1><p className="muted">Paga lo pendiente, sigue cada entrega y busca cualquier pedido. El pago y la entrega van por separado.</p></header>
      {(orders.length > 0 || !outside.length) && <OrdersView initial={orders} />}
      <OutsidePurchases items={outside} />
    </>
  );
}
