import { pageUser } from "@/server/auth";
import { transactionsFor } from "@/server/account";
import { TransactionsView } from "@/components/account/TransactionsView";

export const dynamic = "force-dynamic";

export default async function TransactionsPage() {
  const user = await pageUser("/cuenta/transacciones");
  const { items, totals } = await transactionsFor(user.id);
  return (
    <>
      <header className="page__head">
        <h1>Transacciones</h1>
        <p className="muted">Cada pago, reembolso y movimiento de saldo, con sus productos, método, referencias y línea de tiempo. Toca una fila para ver el detalle.</p>
      </header>
      <TransactionsView items={items} totals={totals} />
    </>
  );
}
