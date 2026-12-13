import Link from "next/link";
import { pageUser } from "@/server/auth";
import { accountSummary } from "@/server/account";
import { OrderRow } from "@/components/account/OrderBits";
import { Money } from "@/components/ui/Money";

export const dynamic = "force-dynamic";

export default async function AccountHome() {
  const s = await accountSummary(await pageUser());
  const cop = s.wallet.money.find((m) => m.unit === "COP");
  return (
    <>
      <header className="page__head"><h1>Resumen</h1></header>
      <div className="kpis">
        <div className="kpi"><small>Pedidos</small><strong>{s.totals.orders}</strong></div>
        <div className="kpi"><small>Pagados</small><strong>{s.totals.paid}</strong></div>
        <div className={`kpi ${s.totals.awaitingPayment ? "kpi--warn" : ""}`}><small>Pago pendiente</small><strong>{s.totals.awaitingPayment}</strong></div>
        <div className={`kpi ${s.totals.requiresAction ? "kpi--warn" : ""}`}><small>Requieren acción</small><strong>{s.totals.requiresAction}</strong></div>
        <div className="kpi"><small>Saldo disponible</small><strong><Money minor={cop?.available ?? 0} currency="COP" /></strong><small className="muted">Pendiente: <Money minor={cop?.pending ?? 0} currency="COP" /></small></div>
        <div className="kpi"><small>Nivel</small><strong>{s.wallet.level.name}</strong><small className="muted">{s.wallet.xp.available} XP</small></div>
      </div>
      <section className="acsec">
        <div className="acsec__head"><h2>Pedidos recientes</h2><Link href="/cuenta/pedidos" className="link">Ver todos</Link></div>
        {s.recent.length ? <div className="orows">{s.recent.map((o) => <OrderRow key={o.code} o={o} />)}</div> : (
          <div className="empty-state empty-state--left"><strong>Aún no tienes pedidos.</strong><div className="btn-row"><Link href="/juegos" className="btn btn--secondary">Ver juegos</Link><Link href="/robux" className="btn btn--primary">Comprar Robux</Link></div></div>
        )}
      </section>
    </>
  );
}
