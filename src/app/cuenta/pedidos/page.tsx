import Link from "next/link";
import { pageUser } from "@/server/auth";
import { listOrdersForUser } from "@/server/checkout";
import { OrderRow } from "@/components/account/OrderBits";

export const dynamic = "force-dynamic";

export default async function OrdersPage() {
  const orders = await listOrdersForUser((await pageUser()).id);
  return (
    <>
      <header className="page__head"><h1>Pedidos</h1><p className="muted">Cada pedido muestra el pago y la entrega por separado.</p></header>
      {orders.length ? <div className="orows">{orders.map((o) => <OrderRow key={o.code} o={o} />)}</div> : (
        <div className="empty-state empty-state--left"><strong>Aún no tienes pedidos.</strong><Link href="/juegos" className="btn btn--secondary">Ver juegos</Link></div>
      )}
    </>
  );
}
